from __future__ import annotations

import asyncio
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
from typing import Any, AsyncIterator

from .catalog import WebContext

STAGE_PATTERN = re.compile(r"^\[([a-zA-Z0-9:_-]+)\]")


@dataclass
class JobRecord:
    id: str
    kind: str
    label: str
    status: str = "queued"  # queued | running | completed | failed | cancelled
    stage: str = "准备任务"
    created_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    output_run_id: str | None = None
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
            "created_at": self.created_at,
            "finished_at": self.finished_at,
            "output_run_id": self.output_run_id,
            "error": self.error,
            "logs": self.logs[-200:],
        }


class JobManager:
    def __init__(self, ctx: WebContext):
        self.ctx = ctx
        self._jobs: dict[str, JobRecord] = {}
        self._lock = threading.Lock()

    def list_jobs(self) -> list[dict[str, Any]]:
        with self._lock:
            records = sorted(self._jobs.values(), key=lambda j: j.created_at, reverse=True)
            return [r.to_dict() for r in records[:30]]

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            rec = self._jobs.get(job_id)
            return rec.to_dict() if rec else None

    def start_job(
        self,
        *,
        kind: str,
        label: str,
        commands: list[tuple[str, list[str], Path | None]],
        output_run_id: str | None = None,
    ) -> dict[str, Any]:
        job_id = uuid.uuid4().hex[:10]
        rec = JobRecord(id=job_id, kind=kind, label=label, output_run_id=output_run_id)
        with self._lock:
            self._jobs[job_id] = rec
        thread = threading.Thread(
            target=self._run_sequence,
            args=(rec, commands),
            daemon=True,
            name=f"videoremake-job-{job_id}",
        )
        thread.start()
        return rec.to_dict()

    def cancel_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            rec = self._jobs.get(job_id)
            if rec is None:
                return None
            rec._cancel_requested = True
            proc = rec._process
            if rec.status in {"queued", "running"}:
                rec.status = "cancelled"
                rec.stage = "已中止"
                rec.finished_at = time.time()
                rec.logs.append("任务已由用户中止")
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

        with self._lock:
            if rec._cancel_requested:
                return
            rec.status = "running"

        try:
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
                for raw_line in proc.stdout:
                    self._append_log(rec, raw_line)
                code = proc.wait()
                with self._lock:
                    rec._process = None
                    if rec._cancel_requested:
                        return
                if code != 0:
                    raise RuntimeError(f"阶段「{stage_label}」执行失败（退出码 {code}）")
            with self._lock:
                rec.status = "completed"
                rec.stage = "全部完成"
                rec.finished_at = time.time()
                rec.logs.append("全部步骤执行完成")
        except Exception as exc:
            with self._lock:
                if not rec._cancel_requested:
                    rec.status = "failed"
                    rec.stage = "执行异常"
                    rec.error = str(exc)
                    rec.finished_at = time.time()
                    rec.logs.append(f"错误：{exc}")

    async def stream_events(self, job_id: str) -> AsyncIterator[str]:
        sent_logs = 0
        last_status = None
        last_stage = None
        while True:
            snapshot = self.get_job(job_id)
            if snapshot is None:
                yield f"event: error\ndata: {json.dumps({'error': '未找到任务'}, ensure_ascii=False)}\n\n"
                return
            logs = snapshot["logs"]
            if snapshot["status"] != last_status or snapshot["stage"] != last_stage:
                last_status = snapshot["status"]
                last_stage = snapshot["stage"]
                payload = {
                    "status": snapshot["status"],
                    "stage": snapshot["stage"],
                    "output_run_id": snapshot["output_run_id"],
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
