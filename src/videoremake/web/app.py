from __future__ import annotations

from contextlib import asynccontextmanager
import mimetypes
import re
import shutil
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Literal

from anyio import to_thread
from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from ..io import atomic_json, contained_path, read_json
from ..media import (
    MediaError,
    cut_clip,
    extract_frames,
    measure_span_visual_change,
    probe_video,
    run_media,
)
from ..models import Asset, Clip, Scene, Storyboard, Transcript
from ..narration import normalize_spoken_text
from ..timeline import (
    MAX_SPEECH_UNITS_PER_SECOND,
    allocate_frames,
    find_silent_gaps,
    reorder_scenes_chronologically,
    scene_time_span,
    speech_units,
    validate_scene_chronology,
)
from .catalog import (
    VIDEO_EXTS,
    WebContext,
    build_run_summary,
    cached_run_detail,
    discover_runs,
    get_run_descriptor,
    list_uploads,
    resolve_run_asset,
    system_capabilities,
)
from .jobs import JobManager, python_cli_cmd

MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024  # 2 GB
_FRAME_LOCKS_GUARD = threading.Lock()
_FRAME_LOCKS: dict[str, threading.Lock] = {}


class ChronologyRequest(BaseModel):
    run_id: str = "nycu-newton-v2"
    scene_order: list[str] = Field(min_length=1)
    auto_fix: bool = False


class SpokenRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class SilentGapRequest(BaseModel):
    run_id: str | None = "nycu-newton-v2"
    upload_id: str | None = None
    min_gap_s: float = Field(default=6.0, ge=1.0, le=60.0)
    threshold: float = Field(default=8.0, ge=1.0, le=100.0)


class JobCreateRequest(BaseModel):
    kind: Literal["demo", "demo_render", "quick_condense", "pipeline"]
    upload_id: str | None = None
    target_seconds: float = Field(default=60.0, ge=5.0, le=600.0)
    config_path: str | None = None


def _range_response(
    path: Path,
    request: Request,
    *,
    media_type: str | None = None,
    download: bool = False,
) -> StreamingResponse | FileResponse:
    if not path.is_file():
        raise HTTPException(status_code=404, detail="文件不存在")
    content_type = media_type or mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    if download:
        return FileResponse(path, media_type=content_type, filename=path.name)

    file_size = path.stat().st_size
    range_header = request.headers.get("range")
    if not range_header:
        return FileResponse(path, media_type=content_type, headers={"Accept-Ranges": "bytes"})

    match = re.match(r"bytes=(\d*)-(\d*)", range_header.strip())
    if not match:
        raise HTTPException(status_code=416, detail="无效的 Range 请求头")
    start_str, end_str = match.groups()
    if start_str == "" and end_str == "":
        raise HTTPException(status_code=416, detail="无效的 Range 区间")
    if start_str == "":
        suffix = int(end_str)
        start = max(0, file_size - suffix)
        end = file_size - 1
    else:
        start = int(start_str)
        end = int(end_str) if end_str else file_size - 1
    if start >= file_size or end < start:
        raise HTTPException(status_code=416, detail="Range 越界")
    end = min(end, file_size - 1)
    length = end - start + 1

    def iterator():
        with path.open("rb") as stream:
            stream.seek(start)
            remaining = length
            while remaining > 0:
                chunk = stream.read(min(256 * 1024, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    headers = {
        "Content-Range": f"bytes {start}-{end}/{file_size}",
        "Accept-Ranges": "bytes",
        "Content-Length": str(length),
    }
    return StreamingResponse(iterator(), status_code=206, media_type=content_type, headers=headers)


def _frame_lock(key: str) -> threading.Lock:
    with _FRAME_LOCKS_GUARD:
        lock = _FRAME_LOCKS.get(key)
        if lock is None:
            if len(_FRAME_LOCKS) > 512:
                _FRAME_LOCKS.clear()
            lock = threading.Lock()
            _FRAME_LOCKS[key] = lock
        return lock


def _extract_cached_frame(ctx: WebContext, cache_key: str, video: Path, timestamp_s: float) -> Path:
    frame_dir = ctx.cache_dir / "frames"
    frame_dir.mkdir(parents=True, exist_ok=True)
    safe_key = re.sub(r"[^a-zA-Z0-9_.-]+", "_", f"{cache_key}_{timestamp_s:.2f}")
    target = frame_dir / f"{safe_key}.jpg"
    if target.is_file() and target.stat().st_size > 0:
        return target
    with _frame_lock(safe_key):
        if target.is_file() and target.stat().st_size > 0:
            return target
        tmp = frame_dir / f".{safe_key}.{uuid.uuid4().hex[:6]}.jpg"
        try:
            run_media(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-nostdin",
                    "-y",
                    "-ss",
                    f"{max(0.0, timestamp_s):.3f}",
                    "-i",
                    str(video.resolve()),
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale=960:-2",
                    "-q:v",
                    "3",
                    "-update",
                    "1",
                    str(tmp.resolve()),
                ],
                timeout=30,
            )
            if not tmp.is_file() or tmp.stat().st_size == 0:
                raise HTTPException(status_code=500, detail="关键帧抽取失败")
            tmp.replace(target)
        finally:
            tmp.unlink(missing_ok=True)
    return target


def _run_quick_condense(
    ctx: WebContext,
    video_path: Path,
    original_name: str,
    target_seconds: float,
    out_dir: Path,
    run_id: str,
    set_stage,
    log,
    is_cancelled,
) -> dict[str, Any]:
    set_stage("解析视频参数")
    log(f"开始分析上传视频：{original_name}")
    source = probe_video(video_path)
    out_dir.mkdir(parents=True, exist_ok=True)
    atomic_json(out_dir / "source.json", source)
    actual_target = round(min(max(2.0, target_seconds), source.duration_s), 2)
    log(f"原片 {source.duration_s:.1f} 秒，目标浓缩至 {actual_target:.1f} 秒")

    set_stage("视觉变化扫描")
    seg_count = max(2, min(8, int(round(source.duration_s / max(4.0, actual_target / 4.0)))))
    win_len = source.duration_s / seg_count
    scored: list[tuple[float, float, float]] = []
    for idx in range(seg_count):
        if is_cancelled():
            return {}
        start_s = round(idx * win_len, 3)
        end_s = round(min(source.duration_s, (idx + 1) * win_len), 3)
        if end_s - start_s < 0.5:
            continue
        score = measure_span_visual_change(video_path, start_s, end_s, sample_count=3)
        scored.append((start_s, end_s, score))
        log(f"窗口 {idx + 1}/{seg_count}（{start_s:.1f}–{end_s:.1f}s）视觉变化度 {score:.2f}")

    # Pick highest-change windows up to target duration, then restore chronological order
    pick_count = max(1, min(len(scored), max(2, int(round(actual_target / max(3.0, win_len))))))
    chosen = sorted(
        sorted(scored, key=lambda x: (-x[2], x[0]))[:pick_count],
        key=lambda x: x[0],
    )
    per_dur = actual_target / len(chosen)

    set_stage("裁剪高变化片段")
    clips: list[Clip] = []
    assets: list[Asset] = []
    concat_inputs: list[Path] = []
    for idx, (raw_s, raw_e, score) in enumerate(chosen, 1):
        if is_cancelled():
            return {}
        span = min(raw_e - raw_s, per_dur)
        mid = (raw_s + raw_e) / 2.0
        c_start = round(max(0.0, mid - span / 2.0), 3)
        c_end = round(min(source.duration_s, c_start + span), 3)
        if c_end <= c_start + 0.2:
            c_start, c_end = raw_s, raw_e
        cid = f"clip_{idx:04d}"
        rel_video = f"clips/{cid}.mp4"
        clip_file = out_dir / rel_video
        cut_clip(video_path, clip_file, c_start, c_end)
        concat_inputs.append(clip_file)
        clips.append(
            Clip(
                id=cid,
                source_id=source.id,
                start_s=c_start,
                end_s=c_end,
                sentence_ids=[],
                transcript=f"高变化画面段 {idx}",
                reason=f"视觉变化度 {score:.1f}",
                importance=round(min(0.95, 0.55 + score / 100.0), 2),
                video_path=rel_video,
            )
        )
        frames = extract_frames(clip_file, out_dir, cid, c_start, 1)
        assets.append(
            Asset(
                id=f"{cid}_video",
                type="video",
                path=rel_video,
                source_id=source.id,
                source_clip_id=cid,
                source_start_s=c_start,
                source_end_s=c_end,
                duration_s=round(c_end - c_start, 3),
            )
        )
        for kf in frames:
            assets.append(
                Asset(
                    id=kf.id,
                    type="image",
                    path=kf.path,
                    source_id=source.id,
                    source_clip_id=cid,
                    source_start_s=kf.source_time_s,
                )
            )
    atomic_json(out_dir / "clips.json", [c.model_dump() for c in clips])

    set_stage("合成浓缩成片")
    concat_list = out_dir / ".concat.txt"
    concat_lines = [
        "file '" + str(p.resolve()).replace("\\", "/").replace("'", "'\\''") + "'"
        for p in concat_inputs
    ]
    concat_list.write_text("\n".join(concat_lines) + "\n", encoding="utf-8")
    final_mp4 = out_dir / "final.mp4"
    concat_cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-nostdin",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        str(concat_list.resolve()),
        "-vf",
        "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
    ]
    if source.has_audio:
        concat_cmd.extend(["-c:a", "aac"])
    else:
        concat_cmd.append("-an")
    concat_cmd.extend(["-movflags", "+faststart", str(final_mp4.resolve())])
    run_media(concat_cmd, timeout=180)
    concat_list.unlink(missing_ok=True)

    set_stage("生成可追溯分镜")
    fps = 30
    frame_counts = allocate_frames(
        [max(0.5, c.end_s - c.start_s) for c in clips], actual_target, fps
    )
    scenes: list[Scene] = []
    cursor = 0
    for idx, (clip, count) in enumerate(zip(clips, frame_counts), 1):
        dur_s = count / fps
        scenes.append(
            Scene(
                id=f"scene_{idx:04d}",
                narration=f"第 {idx} 段（原片 {clip.start_s:.1f} 至 {clip.end_s:.1f} 秒）",
                visual_description=clip.reason,
                animation_description="按原片顺序顺叙衔接",
                asset_ids=[f"{clip.id}_frame_001", f"{clip.id}_video"],
                primary_asset_id=f"{clip.id}_frame_001",
                source_clip_ids=[clip.id],
                duration_s=dur_s,
                start_frame=cursor,
                duration_frames=count,
                layout="video",
                animation="fade",
            )
        )
        cursor += count

    board = Storyboard(
        title=Path(original_name).stem or "上传视频快速浓缩",
        target_duration_s=actual_target,
        actual_duration_s=cursor / fps,
        fps=fps,
        width=source.width,
        height=source.height,
        provenance="fixture",
        sources=[source],
        clips=clips,
        assets=assets,
        scenes=scenes,
    )
    validate_scene_chronology(board.scenes, board.clips, board.assets)
    atomic_json(out_dir / "storyboard.json", board)
    log(f"浓缩成片已生成：{len(scenes)} 幕，{board.actual_duration_s:.1f} 秒")
    return {
        "output_run_id": run_id,
        "preview_video_url": f"/api/runs/{run_id}/media/remade",
        "source_duration_s": round(source.duration_s, 2),
        "actual_duration_s": round(board.actual_duration_s, 2),
        "scene_count": len(scenes),
    }


def create_app(ctx: WebContext | None = None) -> FastAPI:
    context = ctx or WebContext.from_defaults()
    jobs = JobManager(context)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        limiter = to_thread.current_default_thread_limiter()
        if limiter.total_tokens < 120:
            limiter.total_tokens = 120
        yield

    app = FastAPI(
        title="VideoRemake",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )
    app.state.context = context
    app.state.jobs = jobs

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        info = system_capabilities(context)
        info["queue"] = jobs.stats()
        return info

    @app.get("/api/runs")
    def runs_list() -> dict[str, Any]:
        items = [build_run_summary(desc) for desc in discover_runs(context)]
        return {"runs": items}

    @app.get("/api/runs/{run_id}")
    def run_detail(run_id: str) -> dict[str, Any]:
        desc = get_run_descriptor(context, run_id)
        if desc is None:
            raise HTTPException(status_code=404, detail="未找到运行记录")
        return cached_run_detail(desc)

    @app.get("/api/runs/{run_id}/media/{kind}")
    def run_media_stream(
        run_id: str,
        kind: Literal["source", "remade", "cartoon"],
        request: Request,
        download: bool = Query(default=False),
    ):
        desc = get_run_descriptor(context, run_id)
        if desc is None:
            raise HTTPException(status_code=404, detail="未找到运行记录")
        mapping = {
            "source": desc.source_video,
            "remade": desc.remade_video,
            "cartoon": desc.cartoon_video,
        }
        target = mapping.get(kind)
        if target is None or not target.is_file():
            raise HTTPException(status_code=404, detail="当前案例未附带该视频文件")
        return _range_response(target, request, media_type="video/mp4", download=download)

    @app.get("/api/runs/{run_id}/asset/{asset_path:path}")
    def run_asset(
        run_id: str,
        asset_path: str,
        request: Request,
        download: bool = Query(default=False),
    ):
        desc = get_run_descriptor(context, run_id)
        if desc is None:
            raise HTTPException(status_code=404, detail="未找到运行记录")
        resolved = resolve_run_asset(desc, asset_path)
        if resolved is None:
            raise HTTPException(status_code=404, detail="未找到素材文件")
        return _range_response(resolved, request, download=download)

    @app.get("/api/runs/{run_id}/frame-at")
    def run_frame_at(
        run_id: str,
        kind: Literal["source", "remade", "cartoon"] = Query(default="source"),
        t: float = Query(default=0.0, ge=0.0, le=36000.0),
    ):
        desc = get_run_descriptor(context, run_id)
        if desc is None:
            raise HTTPException(status_code=404, detail="未找到运行记录")
        mapping = {
            "source": desc.source_video,
            "remade": desc.remade_video,
            "cartoon": desc.cartoon_video,
        }
        video = mapping.get(kind)
        if video is None or not video.is_file():
            raise HTTPException(status_code=404, detail="视频不可用")
        try:
            frame = _extract_cached_frame(context, f"{run_id}_{kind}", video, t)
        except MediaError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        return FileResponse(frame, media_type="image/jpeg")

    @app.get("/api/benchmarks")
    def benchmarks() -> dict[str, Any]:
        return {
            "duration_bars": {
                "before_s": 227.36,
                "after_s": 248.08,
                "source_s": 279.01,
            },
            "retest": [
                {"item": "候选片段数量", "before": "23 段", "after": "25 段"},
                {"item": "候选累计时长", "before": "227.36 秒", "after": "248.08 秒"},
                {"item": "累计时长占比", "before": "81.49%", "after": "88.91%"},
                {
                    "item": "分镜时间顺序",
                    "before": "42.34 秒落于 89.63 秒后",
                    "after": "重排通过（10 幕 2700 帧）",
                },
                {"item": "细节复核通道", "before": "未设置专项规则", "after": "23 段中 16 段触发"},
                {"item": "历史误读覆盖", "before": "4 个已记录错例", "after": "4 个均命中复核通道"},
                {
                    "item": "公式朗读规范",
                    "before": "M = m1 + m2 + 4.5g",
                    "after": "M 等于 m 一加 m 二加 4.5 克",
                },
            ],
            "snapshots": [
                {
                    "id": "v010",
                    "name": "0.1.0 原始快照",
                    "sentences": "53 句",
                    "clips": "21 段",
                    "frames": "62 张",
                    "scenes": "12 幕（2700 帧）",
                    "audio": "无配音分镜",
                    "note": "首轮模型规划快照",
                },
                {
                    "id": "v020",
                    "name": "0.2.0 实测快照",
                    "sentences": "53 句",
                    "clips": "23 段",
                    "frames": "68 张",
                    "scenes": "10 幕（2700 帧）",
                    "audio": "24 kHz 克隆配音",
                    "note": "归档全链路图文快照",
                },
                {
                    "id": "v030",
                    "name": "0.3.0 重排成片",
                    "sentences": "53 句",
                    "clips": "补选复测 25 段",
                    "frames": "68 张",
                    "scenes": "10 幕（90.0 秒）",
                    "audio": "24 kHz 原声克隆对齐",
                    "note": "时序重排并重新渲染",
                },
                {
                    "id": "cartoon",
                    "name": "早期卡通教学样例",
                    "sentences": "核对讲稿",
                    "clips": "6 章节",
                    "frames": "二维矢量绘制",
                    "scenes": "36 条同步字幕",
                    "audio": "24 kHz 原声克隆",
                    "note": "牛顿案例专用教学制作",
                },
            ],
            "tests": [
                {
                    "scope": "核心流水线与质量门禁",
                    "count": 64,
                    "note": "含报告 0.3.0 基线 63 项及 demo 时序回归 1 项",
                },
                {
                    "scope": "Web 后端、流媒体与百人并发",
                    "count": 6,
                    "note": "目录、Range 播放、快速浓缩与 100 并发压测",
                },
                {
                    "scope": "Remotion 渲染与契约",
                    "count": 15,
                    "note": "整数帧舍入、时间轴连续性与输出保护",
                },
            ],
            "team": [
                {"member": "穆宣言", "role": "片段筛选、处理数据复核与指标整理"},
                {"member": "陈祖彬", "role": "多模态细节与来源核查"},
                {"member": "丘柯", "role": "流程适配、接口联调与回归检查"},
                {"member": "惠泽鹏", "role": "配音与画面调整、视频制作和现场展示"},
            ],
            "boundaries": [
                {
                    "component": "FunClip / FunASR",
                    "category": "语音识别",
                    "boundary": "生成转写与识别时间，组内完成分块偏移统一与契约校验",
                },
                {
                    "component": "Qwen3-VL-8B-Instruct",
                    "category": "多模态推理",
                    "boundary": "提供语义理解，组内编写多帧输入组织、集合校验与高分复核分支",
                },
                {
                    "component": "Fun-CosyVoice3-0.5B-2512",
                    "category": "语音合成",
                    "boundary": "生成声音，组内编写公式口语化、缓存指纹与采样级时间对齐",
                },
                {
                    "component": "Remotion / FFmpeg",
                    "category": "渲染与编解码",
                    "boundary": "基础合成与编码，组内编写素材打包、整数帧编排与字幕分页",
                },
            ],
        }

    # --- Interactive Quality Gate Lab ---
    @app.post("/api/lab/chronology")
    def lab_chronology(payload: ChronologyRequest) -> dict[str, Any]:
        desc = get_run_descriptor(context, payload.run_id)
        if desc is None:
            raise HTTPException(status_code=404, detail="未找到运行记录")
        board = Storyboard.model_validate(read_json(desc.storyboard_path))
        by_id = {s.id: s for s in board.scenes}
        unknown = [sid for sid in payload.scene_order if sid not in by_id]
        if unknown:
            raise HTTPException(status_code=400, detail=f"包含未知分镜：{', '.join(unknown)}")
        proposed = [by_id[sid] for sid in payload.scene_order]
        clips_by_id = {c.id: c for c in board.clips}
        assets_by_id = {a.id: a for a in board.assets}

        def serialize_order(scene_list):
            cursor = 0
            rows = []
            for idx, sc in enumerate(scene_list, 1):
                src_start, src_end = scene_time_span(sc, clips_by_id, assets_by_id)
                rows.append(
                    {
                        "id": sc.id,
                        "order": idx,
                        "start_s": round(cursor / board.fps, 2),
                        "duration_s": round(sc.duration_s, 2),
                        "source_start_s": round(src_start, 2),
                        "source_end_s": round(src_end, 2),
                        "narration": sc.narration,
                    }
                )
                cursor += sc.duration_frames
            return rows

        try:
            validate_scene_chronology(proposed, board.clips, board.assets)
            valid = True
            message = "所有分镜按原视频时间单调递进，时序校验通过"
        except ValueError as exc:
            valid = False
            raw_msg = str(exc)
            raw_msg = re.sub(r"scene_0*(\d+)", r"第 \1 幕", raw_msg)
            raw_msg = re.sub(r"clip_0*(\d+)", r"片段 \1", raw_msg)
            message = raw_msg

        fixed = reorder_scenes_chronologically(proposed, board.clips, board.assets, board.fps)
        auto_fixed = payload.auto_fix and not valid
        if auto_fixed:
            valid = True
            message = "已按原片时间自动重排，时序校验通过"
        return {
            "valid": valid,
            "message": message,
            "proposed": serialize_order(proposed),
            "reordered": serialize_order(fixed),
            "auto_fixed": auto_fixed,
        }

    @app.post("/api/lab/spoken")
    def lab_spoken(payload: SpokenRequest) -> dict[str, Any]:
        spoken = normalize_spoken_text(payload.text)
        units = round(speech_units(payload.text), 2)
        min_s = round(units / MAX_SPEECH_UNITS_PER_SECOND, 2)
        return {
            "original": payload.text.strip(),
            "spoken": spoken,
            "changed": spoken != payload.text.strip(),
            "speech_units": units,
            "recommended_min_s": min_s,
        }

    @app.post("/api/lab/silent-gaps")
    def lab_silent_gaps(payload: SilentGapRequest) -> dict[str, Any]:
        if payload.upload_id:
            uploads = {u["id"]: u for u in list_uploads(context)}
            item = uploads.get(payload.upload_id)
            if item is None:
                raise HTTPException(status_code=404, detail="未找到上传视频")
            video_path = contained_path(
                context.uploads_dir / payload.upload_id, item["filename"], must_exist=True
            )
            duration = float(item.get("duration_s") or 0)
            if duration <= 0:
                info = probe_video(video_path)
                duration = info.duration_s
            # Divide uploaded video into inspection windows and measure real luminance change
            step = max(payload.min_gap_s, min(15.0, duration / 5.0))
            windows = []
            cursor = 0.0
            while cursor + 2.0 < duration and len(windows) < 6:
                end_s = min(duration, cursor + step)
                change = measure_span_visual_change(video_path, cursor, end_s)
                windows.append(
                    {
                        "start_s": round(cursor, 2),
                        "end_s": round(end_s, 2),
                        "duration_s": round(end_s - cursor, 2),
                        "visual_change": change,
                        "recovered": change >= payload.threshold,
                    }
                )
                cursor = end_s
            return {
                "source": item["original_name"],
                "duration_s": round(duration, 2),
                "threshold": payload.threshold,
                "live_computed": True,
                "gaps": windows,
            }

        desc = get_run_descriptor(context, payload.run_id or "nycu-newton-v2")
        if desc is None:
            raise HTTPException(status_code=404, detail="未找到运行记录")
        board = Storyboard.model_validate(read_json(desc.storyboard_path))
        source = board.sources[0]
        if desc.source_video is not None and desc.source_video.is_file():
            speech_clips = [c for c in board.clips if c.sentence_ids]
            transcript_path = desc.visual_root / "transcript.json" if desc.visual_root else None
            sentences = []
            if transcript_path and transcript_path.is_file():
                try:
                    transcript = Transcript.model_validate(read_json(transcript_path))
                except (ValueError, OSError) as exc:
                    raise HTTPException(status_code=422, detail="无法读取有效的转写文件") from exc
                if (
                    transcript.source_id != source.id
                    or abs(transcript.duration_s - source.duration_s) > 0.1
                ):
                    raise HTTPException(status_code=422, detail="转写与分镜的原片不匹配")
                sentences = transcript.sentences
            raw_gaps = find_silent_gaps(
                speech_clips, source.duration_s, payload.min_gap_s, sentences=sentences
            )
            evaluated = []
            for start_s, end_s in raw_gaps:
                change = measure_span_visual_change(desc.source_video, start_s, end_s)
                evaluated.append(
                    {
                        "start_s": round(start_s, 2),
                        "end_s": round(end_s, 2),
                        "duration_s": round(end_s - start_s, 2),
                        "visual_change": change,
                        "recovered": change >= payload.threshold,
                    }
                )
            return {
                "source": board.title,
                "duration_s": round(source.duration_s, 2),
                "threshold": payload.threshold,
                "live_computed": True,
                "basis": "transcript_and_clips" if sentences else "clips_only",
                "gaps": evaluated,
            }

        # Fallback to recorded verification data when original long video is not mounted
        if desc.verification_path and desc.verification_path.is_file():
            ver = read_json(desc.verification_path)
            gaps = [
                {**g, "recovered": g["visual_change"] >= payload.threshold}
                for g in ver.get("silent_gap_recovery", {}).get("gaps_evaluated", [])
                if g["duration_s"] >= payload.min_gap_s
            ]
            return {
                "source": board.title,
                "duration_s": round(source.duration_s, 2),
                "threshold": payload.threshold,
                "live_computed": False,
                "gaps": gaps,
            }
        return {
            "source": board.title,
            "duration_s": round(source.duration_s, 2),
            "threshold": payload.threshold,
            "live_computed": False,
            "gaps": [],
        }

    # --- Uploads (Desktop & Mobile LAN) ---
    @app.get("/api/uploads")
    def uploads_list() -> dict[str, Any]:
        return {"uploads": list_uploads(context)}

    @app.post("/api/uploads")
    async def upload_video(file: UploadFile = File(...)) -> dict[str, Any]:
        original_name = Path(file.filename or "video.mp4").name
        suffix = Path(original_name).suffix.lower()
        if suffix not in VIDEO_EXTS:
            raise HTTPException(
                status_code=400,
                detail=f"不支持的视频格式，请上传 {', '.join(sorted(VIDEO_EXTS))}",
            )
        upload_id = f"up-{int(time.time())}-{uuid.uuid4().hex[:6]}"
        folder = context.uploads_dir / upload_id
        folder.mkdir(parents=True, exist_ok=True)
        safe_filename = f"source{suffix}"
        target = folder / safe_filename
        total = 0
        try:
            with target.open("wb") as out:
                while True:
                    chunk = await file.read(1024 * 1024)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_UPLOAD_BYTES:
                        raise HTTPException(status_code=413, detail="视频体积超过 2 GB 上限")
                    out.write(chunk)
        except Exception:
            shutil.rmtree(folder, ignore_errors=True)
            raise
        if total == 0:
            shutil.rmtree(folder, ignore_errors=True)
            raise HTTPException(status_code=400, detail="上传文件为空")

        meta: dict[str, Any] = {
            "id": upload_id,
            "original_name": original_name,
            "filename": safe_filename,
            "size_bytes": total,
            "uploaded_at": time.time(),
            "duration_s": None,
            "width": None,
            "height": None,
            "fps": None,
            "has_audio": None,
        }
        try:
            probed = await to_thread.run_sync(probe_video, target)
            meta.update(
                duration_s=round(probed.duration_s, 2),
                width=probed.width,
                height=probed.height,
                fps=round(probed.fps, 2),
                has_audio=probed.has_audio,
            )
        except (MediaError, ValueError):
            pass
        await to_thread.run_sync(atomic_json, folder / "meta.json", meta)
        meta["video_url"] = f"/api/uploads/{upload_id}/video"
        return meta

    @app.get("/api/uploads/{upload_id}/video")
    def upload_video_stream(upload_id: str, request: Request):
        uploads = {u["id"]: u for u in list_uploads(context)}
        item = uploads.get(upload_id)
        if item is None:
            raise HTTPException(status_code=404, detail="未找到上传视频")
        video_path = contained_path(
            context.uploads_dir / upload_id, item["filename"], must_exist=True
        )
        return _range_response(video_path, request)

    @app.delete("/api/uploads/{upload_id}")
    def delete_upload(upload_id: str) -> dict[str, Any]:
        target = (context.uploads_dir / upload_id).resolve()
        if not target.is_relative_to(context.uploads_dir.resolve()) or not target.is_dir():
            raise HTTPException(status_code=404, detail="未找到上传视频")
        shutil.rmtree(target)
        return {"deleted": upload_id}

    # --- Background Jobs & SSE ---
    @app.get("/api/jobs")
    def jobs_list() -> dict[str, Any]:
        return {"jobs": jobs.list_jobs()}

    @app.post("/api/jobs")
    def create_job(payload: JobCreateRequest) -> dict[str, Any]:
        stamp = time.strftime("%H%M%S")
        if payload.kind == "demo":
            run_name = f"demo-{stamp}-{uuid.uuid4().hex[:4]}"
            out_dir = context.runs_dir / run_name
            commands = [
                ("生成示例分镜", python_cli_cmd("demo", "--output", str(out_dir)), None),
                (
                    "校验素材与时序",
                    python_cli_cmd("validate", str(out_dir / "storyboard.json")),
                    None,
                ),
            ]
            try:
                return jobs.start_job(
                    kind="demo",
                    label="离线快速验证",
                    commands=commands,
                    output_run_id=f"local-{run_name}",
                )
            except RuntimeError as exc:
                raise HTTPException(status_code=429, detail=str(exc)) from exc

        if payload.kind == "demo_render":
            run_name = f"demo-render-{stamp}-{uuid.uuid4().hex[:4]}"
            out_dir = context.runs_dir / run_name
            commands: list[tuple[str, list[str], Path | None]] = [
                ("生成示例分镜", python_cli_cmd("demo", "--output", str(out_dir)), None),
                (
                    "校验素材与时序",
                    python_cli_cmd("validate", str(out_dir / "storyboard.json")),
                    None,
                ),
            ]
            remotion_dir = context.repo_root / "remotion"
            if (remotion_dir / "node_modules").is_dir() and shutil.which("node"):
                commands.append(
                    (
                        "打包渲染素材",
                        python_cli_cmd(
                            "prepare-render",
                            str(out_dir / "storyboard.json"),
                            "--remotion-dir",
                            str(remotion_dir),
                        ),
                        None,
                    )
                )
            try:
                return jobs.start_job(
                    kind="demo_render",
                    label="完整校验与渲染准备",
                    commands=commands,
                    output_run_id=f"local-{run_name}",
                )
            except RuntimeError as exc:
                raise HTTPException(status_code=429, detail=str(exc)) from exc

        if payload.kind == "quick_condense":
            if not payload.upload_id:
                raise HTTPException(status_code=400, detail="请先选择已上传的视频")
            uploads = {u["id"]: u for u in list_uploads(context)}
            item = uploads.get(payload.upload_id)
            if item is None:
                raise HTTPException(status_code=404, detail="未找到上传视频")
            video_path = contained_path(
                context.uploads_dir / payload.upload_id, item["filename"], must_exist=True
            )
            run_name = f"quick-{stamp}-{uuid.uuid4().hex[:4]}"
            out_dir = context.runs_dir / run_name
            run_id = f"local-{run_name}"
            try:
                return jobs.start_python_job(
                    kind="quick_condense",
                    label=f"快速浓缩 {item['original_name']}",
                    output_run_id=run_id,
                    fn=lambda set_stage, log, is_cancelled: _run_quick_condense(
                        context,
                        video_path,
                        item["original_name"],
                        payload.target_seconds,
                        out_dir,
                        run_id,
                        set_stage,
                        log,
                        is_cancelled,
                    ),
                )
            except RuntimeError as exc:
                raise HTTPException(status_code=429, detail=str(exc)) from exc

        # Full pipeline on an uploaded video
        if not payload.upload_id:
            raise HTTPException(status_code=400, detail="请先选择已上传的视频")
        uploads = {u["id"]: u for u in list_uploads(context)}
        item = uploads.get(payload.upload_id)
        if item is None:
            raise HTTPException(status_code=404, detail="未找到上传视频")
        video_path = contained_path(
            context.uploads_dir / payload.upload_id, item["filename"], must_exist=True
        )
        run_name = f"run-{stamp}-{uuid.uuid4().hex[:4]}"
        out_dir = context.runs_dir / run_name
        cmd = python_cli_cmd(
            "run",
            str(video_path),
            "--output",
            str(out_dir),
            "--target-seconds",
            str(payload.target_seconds),
        )
        if payload.config_path:
            cfg = (context.repo_root / payload.config_path).resolve()
            if not cfg.is_relative_to(context.repo_root) or not cfg.is_file():
                raise HTTPException(status_code=400, detail="配置文件无效")
            cmd.extend(["--config", str(cfg)])
        try:
            return jobs.start_job(
                kind="pipeline",
                label=f"处理视频 {item['original_name']}",
                commands=[("端到端重制流水线", cmd, None)],
                output_run_id=f"local-{run_name}",
            )
        except RuntimeError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc

    @app.get("/api/jobs/{job_id}")
    def job_detail(job_id: str) -> dict[str, Any]:
        rec = jobs.get_job(job_id)
        if rec is None:
            raise HTTPException(status_code=404, detail="未找到任务")
        return rec

    @app.get("/api/jobs/{job_id}/events")
    async def job_events(job_id: str):
        if jobs.get_job(job_id) is None:
            raise HTTPException(status_code=404, detail="未找到任务")
        return StreamingResponse(
            jobs.stream_events(job_id),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @app.post("/api/jobs/{job_id}/cancel")
    def cancel_job(job_id: str) -> dict[str, Any]:
        rec = jobs.cancel_job(job_id)
        if rec is None:
            raise HTTPException(status_code=404, detail="未找到任务")
        return rec

    # --- Static Frontend Hosting (SPA) ---
    dist_dir = context.web_dist_dir
    assets_dir = dist_dir / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="web-assets")

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "接口不存在"}, status_code=404)
        index_html = dist_dir / "index.html"
        if full_path:
            candidate = (dist_dir / full_path).resolve()
            if candidate.is_relative_to(dist_dir.resolve()) and candidate.is_file():
                return FileResponse(candidate)
        if index_html.is_file():
            return FileResponse(index_html)
        return JSONResponse(
            {
                "status": "frontend_not_built",
                "hint": "请先在 web 目录执行 npm run build",
            },
            status_code=200,
        )

    return app
