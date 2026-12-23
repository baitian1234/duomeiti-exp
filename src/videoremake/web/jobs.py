from __future__ import annotations

import asyncio
import concurrent.futures
import json
import os
import re
import subprocess
import sys
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, AsyncIterator, Callable

from .catalog import WebContext

STAGE_PATTERN = re.compile(r"^\[([a-zA-Z0-9:_-]+)\]")
DEFAULT_MAX_WORKERS = max(2, min(8, int(os.environ.get("VIDEOREMAKE_MAX_CONCURRENT_JOBS", "4"))))
MAX_PENDING_JOBS = 200
MAX_RETAINED_JOBS = 400
JOB_TIMEOUT_SECONDS = 600


@dataclass
class JobRecord:
    id: str
    kind: str
    label: str
    status: str = "queued"  # queued | running | completed | failed | cancelled
    stage: str = "排队等待"
    queue_position: int = 0
    ahead_count: int = 0
    running_count: int = 0
    created_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    output_run_id: str | None = None
    preview_video_url: str | None = None
    result_summary: dict[str, Any] | None = None
    error: str | None = None
    logs: list[str] = field(default_factory=list)
    _process: subprocess.Popen | None = field(default=None, repr=False)
    _cancel_requested: bool = field(default=False, repr=False)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "label": self.label,
            "status": self.status,
            "stage": self.stage,
            "queue_position": self.queue_position,
            "ahead_count": self.ahead_count,
            "running_count": self.running_count,
            "created_at": self.created_at,
            "finished_at": self.finished_at,
            "output_run_id": self.output_run_id,
            "preview_video_url": self.preview_video_url,
            "result_summary": self.result_summary,
            "error": self.error,
            "logs": self.logs[-200:],
        }


class JobManager:
    def __init__(self, ctx: WebContext, *, max_workers: int = DEFAULT_MAX_WORKERS):
        self.ctx = ctx
        self.max_workers = max(1, max_workers)
        self._executor = concurrent.futures.ThreadPoolExecutor(
            max_workers=self.max_workers,
            thread_name_prefix="videoremake-worker",
        )
        self._jobs: dict[str, JobRecord] = {}
        self._pending_order: list[str] = []
        self._lock = threading.Lock()

    def _refresh_queue_positions_locked(self) -> None:
        running = sum(1 for r in self._jobs.values() if r.status == "running")
        pos = 1
        alive: list[str] = []
        for jid in self._pending_order:
            rec = self._jobs.get(jid)
            if rec is not None and rec.status == "queued" and not rec._cancel_requested:
                rec.queue_position = pos
                rec.running_count = running
                rec.ahead_count = running + (pos - 1)
                if rec.ahead_count > 0:
                    rec.stage = f"前面还有 {rec.ahead_count} 个任务"
                else:
                    rec.stage = "即将开始"
                alive.append(jid)
                pos += 1
        self._pending_order = alive

    def _prune_old_jobs_locked(self) -> None:
        if len(self._jobs) <= MAX_RETAINED_JOBS:
            return
        finished = sorted(
            (r for r in self._jobs.values() if r.status in {"completed", "failed", "cancelled"}),
            key=lambda r: r.finished_at or r.created_at,
        )
        drop_count = len(self._jobs) - MAX_RETAINED_JOBS
        for rec in finished[:drop_count]:
            self._jobs.pop(rec.id, None)

    def stats(self) -> dict[str, int]:
        with self._lock:
            running = sum(1 for r in self._jobs.values() if r.status == "running")
            queued = sum(1 for r in self._jobs.values() if r.status == "queued")
            return {
                "max_workers": self.max_workers,
                "running": running,
                "queued": queued,
                "max_pending": MAX_PENDING_JOBS,
            }

    def list_jobs(self) -> list[dict[str, Any]]:
        with self._lock:
            records = sorted(self._jobs.values(), key=lambda j: j.created_at, reverse=True)
            return [r.to_dict() for r in records[:40]]

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            rec = self._jobs.get(job_id)
            return rec.to_dict() if rec else None

    def _enqueue(
        self,
        *,
        kind: str,
        label: str,
        runner: Callable[[JobRecord], None],
        output_run_id: str | None = None,
    ) -> dict[str, Any]:
        job_id = uuid.uuid4().hex[:10]
        rec = JobRecord(id=job_id, kind=kind, label=label, output_run_id=output_run_id)
        with self._lock:
            active_count = sum(1 for r in self._jobs.values() if r.status in {"queued", "running"})
            if active_count >= MAX_PENDING_JOBS:
                raise RuntimeError("当前排队任务已满，请稍后再试")
            self._jobs[job_id] = rec
            self._pending_order.append(job_id)
            self._refresh_queue_positions_locked()
            self._prune_old_jobs_locked()
            snapshot = rec.to_dict()
        self._executor.submit(self._execute_wrapped, rec, runner)
        return snapshot

    def start_job(
        self,
        *,
        kind: str,
        label: str,
        commands: list[tuple[str, list[str], Path | None]],
        output_run_id: str | None = None,
    ) -> dict[str, Any]:
        return self._enqueue(
            kind=kind,
            label=label,
            runner=lambda rec: self._run_sequence(rec, commands),
            output_run_id=output_run_id,
        )

    def start_python_job(
        self,
        *,
        kind: str,
        label: str,
        fn: Callable[
            [Callable[[str], None], Callable[[str], None], Callable[[], bool]], dict[str, Any]
        ],
        output_run_id: str | None = None,
    ) -> dict[str, Any]:
        def runner(rec: JobRecord) -> None:
            def set_stage(stage: str) -> None:
                with self._lock:
                    if not rec._cancel_requested:
                        rec.stage = stage

            def log(line: str) -> None:
                self._append_log(rec, line)

            def is_cancelled() -> bool:
                with self._lock:
                    return rec._cancel_requested

            result = fn(set_stage, log, is_cancelled)
            with self._lock:
                if rec._cancel_requested:
                    return
                if result.get("output_run_id"):
                    rec.output_run_id = result["output_run_id"]
                if result.get("preview_video_url"):
                    rec.preview_video_url = result["preview_video_url"]
                rec.result_summary = result

        return self._enqueue(
            kind=kind,
            label=label,
            runner=runner,
            output_run_id=output_run_id,
        )

    def _execute_wrapped(self, rec: JobRecord, runner: Callable[[JobRecord], None]) -> None:
        with self._lock:
            if rec._cancel_requested:
                self._refresh_queue_positions_locked()
                return
            rec.status = "running"
            rec.queue_position = 0
            rec.ahead_count = 0
            rec.stage = "开始执行"
            self._refresh_queue_positions_locked()
        try:
            runner(rec)
            with self._lock:
                if not rec._cancel_requested:
                    rec.status = "completed"
                    rec.stage = "全部完成"
                    rec.finished_at = time.time()
                    rec.logs.append("全部步骤执行完成")
                self._refresh_queue_positions_locked()
        except Exception as exc:
            with self._lock:
                if not rec._cancel_requested:
                    rec.status = "failed"
                    rec.stage = "执行异常"
                    rec.error = str(exc)
                    rec.finished_at = time.time()
                    rec.logs.append(f"错误：{exc}")
                self._refresh_queue_positions_locked()

    def cancel_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            rec = self._jobs.get(job_id)
            if rec is None:
                return None
            rec._cancel_requested = True
            proc = rec._process
            if rec.status in {"queued", "running"}:
                rec.status = "cancelled"
                rec.queue_position = 0
                rec.stage = "已中止"
                rec.finished_at = time.time()
                rec.logs.append("任务已由用户中止")
            self._refresh_queue_positions_locked()
        if proc is not None and proc.poll() is None:
            try:
                proc.terminate()
            except OSError:
                pass
        return rec.to_dict()

    def _append_log(self, rec: JobRecord, line: str) -> None:
        text = line.rstrip("\r\n")
        if not text:
            return
        root_str = str(self.ctx.repo_root)
        text = text.replace(root_str + "\\", "").replace(root_str + "/", "").replace(root_str, ".")
        match = STAGE_PATTERN.match(text)
        with self._lock:
            if match:
                rec.stage = _friendly_stage(match.group(1))
            rec.logs.append(text)
            if len(rec.logs) > 500:
                rec.logs = rec.logs[-500:]

    def _run_sequence(
        self,
        rec: JobRecord,
        commands: list[tuple[str, list[str], Path | None]],
    ) -> None:
        env = os.environ.copy()
        env["PYTHONUTF8"] = "1"
        env["PYTHONIOENCODING"] = "utf-8"
        src_path = str(self.ctx.repo_root / "src")
        existing_pp = env.get("PYTHONPATH", "")
        env["PYTHONPATH"] = f"{src_path}{os.pathsep}{existing_pp}" if existing_pp else src_path

        for stage_label, argv, cwd in commands:
            with self._lock:
                if rec._cancel_requested:
                    return
                rec.stage = stage_label
                rec.logs.append(f"开始阶段：{stage_label}")
            proc = subprocess.Popen(
                argv,
                cwd=str(cwd or self.ctx.repo_root),
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            with self._lock:
                rec._process = proc
            assert proc.stdout is not None
            started = time.monotonic()
            for raw_line in proc.stdout:
                self._append_log(rec, raw_line)
                if time.monotonic() - started > JOB_TIMEOUT_SECONDS:
                    proc.terminate()
                    raise RuntimeError(f"阶段「{stage_label}」超过最大执行时长")
            code = proc.wait()
            with self._lock:
                rec._process = None
                if rec._cancel_requested:
                    return
            if code != 0:
                raise RuntimeError(f"阶段「{stage_label}」执行失败（退出码 {code}）")

    async def stream_events(self, job_id: str) -> AsyncIterator[str]:
        sent_logs = 0
        last_status = None
        last_stage = None
        last_pos = None
        while True:
            snapshot = self.get_job(job_id)
            if snapshot is None:
                yield f"event: error\ndata: {json.dumps({'error': '未找到任务'}, ensure_ascii=False)}\n\n"
                return
            logs = snapshot["logs"]
            if (
                snapshot["status"] != last_status
                or snapshot["stage"] != last_stage
                or snapshot["queue_position"] != last_pos
            ):
                last_status = snapshot["status"]
                last_stage = snapshot["stage"]
                last_pos = snapshot["queue_position"]
                payload = {
                    "status": snapshot["status"],
                    "stage": snapshot["stage"],
                    "queue_position": snapshot["queue_position"],
                    "ahead_count": snapshot["ahead_count"],
                    "running_count": snapshot["running_count"],
                    "output_run_id": snapshot["output_run_id"],
                    "preview_video_url": snapshot["preview_video_url"],
                    "result_summary": snapshot["result_summary"],
                    "error": snapshot["error"],
                }
                yield f"event: status\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
            if len(logs) > sent_logs:
                for line in logs[sent_logs:]:
                    yield f"event: log\ndata: {json.dumps({'line': line}, ensure_ascii=False)}\n\n"
                sent_logs = len(logs)
            if snapshot["status"] in {"completed", "failed", "cancelled"}:
                yield f"event: done\ndata: {json.dumps(snapshot, ensure_ascii=False)}\n\n"
                return
            await asyncio.sleep(0.25)


def _friendly_stage(tag: str) -> str:
    mapping = {
        "transcript": "语音转写",
        "selection": "语义筛选",
        "clips": "片段切分与补全",
        "storyboard": "时序分镜生成",
        "narration": "原讲者配音克隆",
    }
    if tag.startswith("analysis:"):
        return "多模态视觉理解"
    if tag.startswith("verify:"):
        return "细节二次复核"
    return mapping.get(tag, tag)


def python_cli_cmd(*args: str) -> list[str]:
    return [sys.executable, "-m", "videoremake.cli", *args]
