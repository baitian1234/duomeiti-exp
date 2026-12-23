from __future__ import annotations

import importlib.util
import ipaddress
import math
import os
import re
import shutil
import socket
import struct
import threading
import time
import wave
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import quote

from ..io import contained_path, read_json
from ..models import Clip, Storyboard
from ..narration import normalize_spoken_text
from ..prompts import needs_detail_verification
from ..timeline import scene_time_span

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".m4v"}


def default_repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "pyproject.toml").is_file() and (parent / "examples").is_dir():
            return parent
    return Path.cwd().resolve()


@dataclass
class RunDescriptor:
    id: str
    label: str
    kind: str  # "showcase" | "snapshot" | "local"
    storyboard_path: Path
    asset_roots: list[Path] = field(default_factory=list)
    visual_root: Path | None = None
    narrated_root: Path | None = None
    verification_path: Path | None = None
    source_video: Path | None = None
    remade_video: Path | None = None
    cartoon_video: Path | None = None
    script_path: Path | None = None
    readme_path: Path | None = None


@dataclass
class WebContext:
    repo_root: Path
    runs_dir: Path
    uploads_dir: Path
    cache_dir: Path
    web_dist_dir: Path
    extra_runs_dirs: list[Path] = field(default_factory=list)
    host: str = "127.0.0.1"
    port: int = 8000

    @classmethod
    def from_defaults(
        cls,
        *,
        repo_root: Path | None = None,
        runs_dir: Path | None = None,
        extra_runs_dirs: list[Path] | None = None,
        host: str = "127.0.0.1",
        port: int = 8000,
    ) -> WebContext:
        root = (repo_root or default_repo_root()).resolve()
        active_runs = (runs_dir or (root / "runs")).resolve()
        extras: list[Path] = []
        env_extra = os.environ.get("VIDEOREMAKE_EXTRA_RUNS_DIR", "").strip()
        if env_extra:
            for item in env_extra.split(os.pathsep):
                candidate = Path(item).expanduser()
                if candidate.is_dir():
                    extras.append(candidate.resolve())
        for item in extra_runs_dirs or []:
            candidate = Path(item).expanduser()
            if candidate.is_dir():
                resolved = candidate.resolve()
                if resolved not in extras:
                    extras.append(resolved)
        return cls(
            repo_root=root,
            runs_dir=active_runs,
            uploads_dir=active_runs / "web-uploads",
            cache_dir=active_runs / ".web-cache",
            web_dist_dir=root / "web" / "dist",
            extra_runs_dirs=extras,
            host=host,
            port=port,
        )


def _first_existing(paths: list[Path | None]) -> Path | None:
    for item in paths:
        if item is not None and item.is_file():
            return item.resolve()
    return None


def _find_in_extra(extra_dirs: list[Path], *relative_parts: str) -> Path | None:
    for base in extra_dirs:
        candidate = base.joinpath(*relative_parts)
        if candidate.exists():
            return candidate.resolve()
    return None


def _find_first_video(directory: Path | None) -> Path | None:
    if directory is None or not directory.is_dir():
        return None
    for path in sorted(directory.iterdir()):
        if path.is_file() and path.suffix.lower() in VIDEO_EXTS:
            return path.resolve()
    return None


def discover_runs(ctx: WebContext) -> list[RunDescriptor]:
    runs: list[RunDescriptor] = []
    search_dirs = [ctx.runs_dir, *ctx.extra_runs_dirs]

    # 1. Primary built-in showcase: pilot-2026-11-30 (optionally enriched with local media)
    pilot_dir = ctx.repo_root / "examples" / "nycu-newton" / "pilot-2026-11-30"
    pilot_board = pilot_dir / "narrated" / "storyboard.json"
    if pilot_board.is_file():
        local_narrated_v2 = _find_in_extra(search_dirs, "nycu-newton-pilot", "narrated-v2")
        local_narrated_v1 = _find_in_extra(search_dirs, "nycu-newton-pilot", "narrated")
        local_visual = _find_in_extra(search_dirs, "nycu-newton-pilot", "visual")
        local_input_dir = _find_in_extra(search_dirs, "nycu-newton-input")
        local_cartoon_dir = _find_in_extra(search_dirs, "nycu-newton-cartoon-cloned-Z26o79")
        remade_video = _first_existing(
            [
                _find_in_extra(search_dirs, "nycu-newton-pilot", "final-v2.mp4"),
                pilot_dir / "final.mp4",
            ]
        )
        source_video = _find_first_video(local_input_dir)
        cartoon_video = _find_first_video(local_cartoon_dir)

        asset_roots = [
            p
            for p in [
                local_narrated_v2,
                local_narrated_v1,
                local_visual,
                pilot_dir / "narrated",
                pilot_dir / "visual",
                pilot_dir,
            ]
            if p is not None and p.is_dir()
        ]
        runs.append(
            RunDescriptor(
                id="nycu-newton-v2",
                label="牛顿第二运动定律实验 闭环版",
                kind="showcase",
                storyboard_path=pilot_board.resolve(),
                asset_roots=asset_roots,
                visual_root=(pilot_dir / "visual").resolve(),
                narrated_root=(pilot_dir / "narrated").resolve(),
                verification_path=(pilot_dir / "verification-v2.json").resolve()
                if (pilot_dir / "verification-v2.json").is_file()
                else None,
                source_video=source_video,
                remade_video=remade_video,
                cartoon_video=cartoon_video,
                script_path=(pilot_dir / "narrated" / "script.md").resolve()
                if (pilot_dir / "narrated" / "script.md").is_file()
                else None,
                readme_path=(pilot_dir / "README.md").resolve()
                if (pilot_dir / "README.md").is_file()
                else None,
            )
        )

    # 2. Early snapshot for direct comparison
    early_dir = ctx.repo_root / "examples" / "nycu-newton" / "model-output"
    early_board = early_dir / "storyboard.json"
    if early_board.is_file():
        runs.append(
            RunDescriptor(
                id="nycu-newton-snapshot",
                label="牛顿第二运动定律实验 早期快照",
                kind="snapshot",
                storyboard_path=early_board.resolve(),
                asset_roots=[early_dir.resolve()],
                visual_root=early_dir.resolve(),
                script_path=(early_dir / "script.md").resolve()
                if (early_dir / "script.md").is_file()
                else None,
            )
        )

    # 3. Local generated runs in ctx.runs_dir
    if ctx.runs_dir.is_dir():
        for child in sorted(ctx.runs_dir.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
            if not child.is_dir() or child.name.startswith(".") or child.name == "web-uploads":
                continue
            board_path = _first_existing(
                [
                    child / "narrated" / "storyboard.json",
                    child / "visual" / "storyboard.json",
                    child / "storyboard.json",
                ]
            )
            if board_path is None:
                continue
            run_id = f"local-{re.sub(r'[^a-zA-Z0-9_-]+', '-', child.name).strip('-') or 'run'}"
            if any(existing.id == run_id for existing in runs):
                continue
            remade_video = _first_existing(
                [
                    child / "final-v2.mp4",
                    child / "final.mp4",
                    child / "preview.mp4",
                ]
            )
            source_video = None
            try:
                raw_board = read_json(board_path)
                src_path = Path(raw_board["sources"][0]["path"])
                if src_path.is_file():
                    source_video = src_path.resolve()
            except (KeyError, IndexError, OSError, ValueError):
                pass
            roots = [
                p.resolve() for p in [child / "narrated", child / "visual", child] if p.is_dir()
            ]
            runs.append(
                RunDescriptor(
                    id=run_id,
                    label=child.name,
                    kind="local",
                    storyboard_path=board_path,
                    asset_roots=roots,
                    visual_root=(child / "visual").resolve()
                    if (child / "visual").is_dir()
                    else child.resolve(),
                    narrated_root=(child / "narrated").resolve()
                    if (child / "narrated").is_dir()
                    else None,
                    source_video=source_video,
                    remade_video=remade_video,
                    script_path=_first_existing(
                        [child / "narrated" / "script.md", child / "script.md"]
                    ),
                )
            )
    return runs


def get_run_descriptor(ctx: WebContext, run_id: str) -> RunDescriptor | None:
    for item in discover_runs(ctx):
        if item.id == run_id:
            return item
    return None


def resolve_run_asset(desc: RunDescriptor, relative: str) -> Path | None:
    cleaned = relative.lstrip("/")
    for root in desc.asset_roots:
        try:
            return contained_path(root, cleaned, must_exist=True)
        except ValueError:
            continue
    return None


def wav_stats(path: Path) -> dict[str, float] | None:
    try:
        with wave.open(str(path), "rb") as stream:
            channels = stream.getnchannels()
            sampwidth = stream.getsampwidth()
            rate = stream.getframerate()
            frames = stream.getnframes()
            if sampwidth != 2 or frames <= 0:
                return None
            raw = stream.readframes(frames)
        samples = struct.unpack(f"<{len(raw) // 2}h", raw)
        peak = max(abs(s) for s in samples) / 32768.0
        mean_sq = sum(s * s for s in samples) / max(1, len(samples))
        rms = math.sqrt(mean_sq) / 32768.0
        rms_db = round(20.0 * math.log10(max(rms, 1e-6)), 1)
        return {
            "sample_rate": float(rate),
            "channels": float(channels),
            "duration_s": round(frames / rate, 3),
            "peak": round(peak, 3),
            "rms_db": rms_db,
        }
    except (OSError, wave.Error, struct.error):
        return None


def _asset_url(run_id: str, relative: str) -> str:
    return f"/api/runs/{quote(run_id, safe='')}/asset/{quote(relative, safe='/')}"


def build_run_summary(desc: RunDescriptor) -> dict[str, Any]:
    board = Storyboard.model_validate(read_json(desc.storyboard_path))
    source = board.sources[0]
    verification = (
        read_json(desc.verification_path)
        if desc.verification_path and desc.verification_path.is_file()
        else None
    )
    compression_pct = round((1.0 - board.actual_duration_s / source.duration_s) * 100.0, 1)
    has_frames = any(
        resolve_run_asset(desc, a.path) is not None for a in board.assets if a.type == "image"
    )
    has_audio = any(
        resolve_run_asset(desc, a.path) is not None for a in board.assets if a.type == "audio"
    )
    return {
        "id": desc.id,
        "label": desc.label,
        "kind": desc.kind,
        "title": board.title,
        "provenance": board.provenance,
        "source_duration_s": round(source.duration_s, 2),
        "actual_duration_s": round(board.actual_duration_s, 2),
        "target_duration_s": round(board.target_duration_s, 2),
        "compression_pct": compression_pct,
        "fps": board.fps,
        "width": board.width,
        "height": board.height,
        "clip_count": len(board.clips),
        "scene_count": len(board.scenes),
        "has_source_video": desc.source_video is not None,
        "has_remade_video": desc.remade_video is not None,
        "has_cartoon_video": desc.cartoon_video is not None,
        "has_frames": has_frames,
        "has_audio": has_audio,
        "coverage_before": (
            verification["silent_gap_recovery"]["coverage_ratio_before"]
            if verification and "silent_gap_recovery" in verification
            else None
        ),
        "coverage_after": (
            verification["silent_gap_recovery"]["coverage_ratio_after"]
            if verification and "silent_gap_recovery" in verification
            else None
        ),
    }


def build_run_detail(desc: RunDescriptor) -> dict[str, Any]:
    board = Storyboard.model_validate(read_json(desc.storyboard_path))
    summary = build_run_summary(desc)
    clips_by_id = {c.id: c for c in board.clips}
    assets_by_id = {a.id: a for a in board.assets}

    transcript = None
    if desc.visual_root and (desc.visual_root / "transcript.json").is_file():
        transcript = read_json(desc.visual_root / "transcript.json")

    analyses_raw: list[dict[str, Any]] = []
    if desc.visual_root and (desc.visual_root / "analyses.json").is_file():
        analyses_raw = read_json(desc.visual_root / "analyses.json")
    analyses_by_clip = {item["clip_id"]: item for item in analyses_raw}

    narration_raw = None
    narration_by_scene: dict[str, dict[str, Any]] = {}
    if desc.narrated_root and (desc.narrated_root / "narration.json").is_file():
        narration_raw = read_json(desc.narrated_root / "narration.json")
        for row in narration_raw.get("scenes", []):
            narration_by_scene[row["scene_id"]] = row

    verification = (
        read_json(desc.verification_path)
        if desc.verification_path and desc.verification_path.is_file()
        else None
    )

    scenes_out = []
    for index, scene in enumerate(board.scenes, 1):
        start_s = round(scene.start_frame / board.fps, 3)
        end_s = round((scene.start_frame + scene.duration_frames) / board.fps, 3)
        src_start, src_end = scene_time_span(scene, clips_by_id, assets_by_id)
        primary = assets_by_id.get(scene.primary_asset_id)
        primary_url = None
        if primary is not None:
            if resolve_run_asset(desc, primary.path) is not None:
                primary_url = _asset_url(desc.id, primary.path)
            elif desc.source_video is not None:
                primary_url = (
                    f"/api/runs/{quote(desc.id, safe='')}/frame-at?kind=source&t={src_start:.2f}"
                )
        remade_frame_url = (
            f"/api/runs/{quote(desc.id, safe='')}/frame-at?kind=remade&t={(start_s + end_s) / 2:.2f}"
            if desc.remade_video is not None
            else None
        )
        cartoon_frame_url = (
            f"/api/runs/{quote(desc.id, safe='')}/frame-at?kind=cartoon&t={(start_s + end_s) / 2:.2f}"
            if desc.cartoon_video is not None
            else None
        )
        audio_url = None
        audio_metrics = None
        if scene.narration_audio_id and scene.narration_audio_id in assets_by_id:
            audio_asset = assets_by_id[scene.narration_audio_id]
            audio_file = resolve_run_asset(desc, audio_asset.path)
            if audio_file is not None:
                audio_url = _asset_url(desc.id, audio_asset.path)
                audio_metrics = wav_stats(audio_file)
        nrow = narration_by_scene.get(scene.id, {})
        spoken = nrow.get("spoken") or normalize_spoken_text(scene.narration)
        scenes_out.append(
            {
                "id": scene.id,
                "index": index,
                "start_frame": scene.start_frame,
                "duration_frames": scene.duration_frames,
                "start_s": start_s,
                "end_s": end_s,
                "duration_s": round(scene.duration_s, 3),
                "source_start_s": round(src_start, 3),
                "source_end_s": round(src_end, 3),
                "narration": scene.narration,
                "spoken": spoken,
                "visual_description": scene.visual_description,
                "animation_description": scene.animation_description,
                "layout": scene.layout,
                "animation": scene.animation,
                "primary_asset_id": scene.primary_asset_id,
                "source_clip_ids": scene.source_clip_ids,
                "primary_image_url": primary_url,
                "remade_frame_url": remade_frame_url,
                "cartoon_frame_url": cartoon_frame_url,
                "audio_url": audio_url,
                "audio_metrics": audio_metrics,
                "generated_audio_end_s": nrow.get("generated_audio_end_s"),
            }
        )

    clips_out = []
    for index, clip in enumerate(board.clips, 1):
        analysis = analyses_by_clip.get(clip.id)
        keyframes = []
        if analysis:
            for kf in analysis.get("keyframes", []):
                kf_url = None
                if resolve_run_asset(desc, kf["path"]) is not None:
                    kf_url = _asset_url(desc.id, kf["path"])
                elif desc.source_video is not None:
                    kf_url = (
                        f"/api/runs/{quote(desc.id, safe='')}/frame-at"
                        f"?kind=source&t={kf['source_time_s']:.2f}"
                    )
                keyframes.append({**kf, "image_url": kf_url})
        needs_verify = False
        if analysis:
            needs_verify = needs_detail_verification(
                Clip.model_validate(clip.model_dump()),
                analysis.get("summary", ""),
                analysis.get("visual_description", ""),
            )
        clips_out.append(
            {
                "id": clip.id,
                "index": index,
                "start_s": clip.start_s,
                "end_s": clip.end_s,
                "duration_s": round(clip.end_s - clip.start_s, 3),
                "sentence_ids": clip.sentence_ids,
                "transcript": clip.transcript,
                "reason": clip.reason,
                "importance": clip.importance,
                "is_silent_gap": len(clip.sentence_ids) == 0,
                "summary": analysis.get("summary") if analysis else "",
                "visual_description": analysis.get("visual_description") if analysis else "",
                "topics": analysis.get("topics", []) if analysis else [],
                "keyframes": keyframes,
                "verified_details": analysis.get("verified_details") if analysis else None,
                "needs_verification": needs_verify,
            }
        )

    deliverables = []
    candidate_files: list[tuple[str, str, Path | None, str | None]] = [
        (
            "成片视频",
            "1080p 90 秒原讲者配音成片",
            desc.remade_video,
            f"/api/runs/{quote(desc.id, safe='')}/media/remade?download=1",
        ),
        (
            "卡通对比视频",
            "90 秒二维动画原讲者配音版",
            desc.cartoon_video,
            f"/api/runs/{quote(desc.id, safe='')}/media/cartoon?download=1",
        ),
        (
            "分镜数据",
            "storyboard.json",
            desc.storyboard_path,
            _asset_url(desc.id, "storyboard.json") + "?download=1",
        ),
        (
            "口播讲稿",
            "script.md",
            desc.script_path,
            _asset_url(desc.id, "script.md") + "?download=1",
        ),
        (
            "闭环验证记录",
            "verification-v2.json",
            desc.verification_path,
            _asset_url(desc.id, "verification-v2.json") + "?download=1",
        ),
    ]
    for title, kind_label, file_path, url in candidate_files:
        if file_path is not None and file_path.is_file() and url is not None:
            deliverables.append(
                {
                    "title": title,
                    "filename": file_path.name,
                    "kind": kind_label,
                    "size_bytes": file_path.stat().st_size,
                    "url": url,
                }
            )

    script_text = (
        desc.script_path.read_text(encoding="utf-8")
        if desc.script_path and desc.script_path.is_file()
        else ""
    )

    return {
        "summary": summary,
        "media": {
            "source_video_url": f"/api/runs/{quote(desc.id, safe='')}/media/source"
            if desc.source_video
            else None,
            "remade_video_url": f"/api/runs/{quote(desc.id, safe='')}/media/remade"
            if desc.remade_video
            else None,
            "cartoon_video_url": f"/api/runs/{quote(desc.id, safe='')}/media/cartoon"
            if desc.cartoon_video
            else None,
        },
        "scenes": scenes_out,
        "clips": clips_out,
        "transcript": transcript,
        "narration": narration_raw,
        "verification": verification,
        "script_markdown": script_text,
        "deliverables": deliverables,
    }


_LAN_CACHE_LOCK = threading.Lock()
_LAN_CACHE: dict[int, tuple[float, list[str]]] = {}
_DETAIL_CACHE_LOCK = threading.Lock()
_DETAIL_CACHE: dict[tuple[str, float], dict[str, Any]] = {}


def cached_run_detail(desc: RunDescriptor) -> dict[str, Any]:
    try:
        mtime = desc.storyboard_path.stat().st_mtime
    except OSError:
        mtime = 0.0
    key = (str(desc.storyboard_path), mtime)
    with _DETAIL_CACHE_LOCK:
        hit = _DETAIL_CACHE.get(key)
        if hit is not None:
            return hit
    built = build_run_detail(desc)
    with _DETAIL_CACHE_LOCK:
        if len(_DETAIL_CACHE) > 32:
            _DETAIL_CACHE.clear()
        _DETAIL_CACHE[key] = built
    return built


def detect_lan_urls(port: int) -> list[str]:
    now = time.monotonic()
    with _LAN_CACHE_LOCK:
        cached = _LAN_CACHE.get(port)
        if cached is not None and now - cached[0] < 30.0:
            return list(cached[1])
    tun_benchmark = ipaddress.ip_network("198.18.0.0/15")
    cgnat = ipaddress.ip_network("100.64.0.0/10")
    ips: list[str] = []
    # 1. Preferred default outbound interface IP (does not send traffic)
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("10.255.255.255", 1))
            primary = sock.getsockname()[0]
            if primary:
                ips.append(primary)
    except OSError:
        pass
    # 2. All host IPv4 addresses
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip not in ips:
                ips.append(ip)
    except OSError:
        pass
    scored: list[tuple[int, str]] = []
    for raw in ips:
        try:
            addr = ipaddress.ip_address(raw)
        except ValueError:
            continue
        if (
            addr.is_loopback
            or addr.is_link_local
            or addr.is_multicast
            or addr in tun_benchmark
            or addr in cgnat
        ):
            continue
        # Prioritize standard private LAN subnets (192.168/16, 10/8, 172.16/12)
        if raw.startswith("192.168."):
            priority = 0
        elif raw.startswith("10."):
            priority = 1
        elif addr.is_private:
            priority = 2
        else:
            priority = 3
        scored.append((priority, f"http://{raw}:{port}"))
    scored.sort(key=lambda item: item[0])
    urls: list[str] = []
    for _, url in scored:
        if url not in urls:
            urls.append(url)
    with _LAN_CACHE_LOCK:
        _LAN_CACHE[port] = (now, list(urls))
    return urls


def list_uploads(ctx: WebContext) -> list[dict[str, Any]]:
    if not ctx.uploads_dir.is_dir():
        return []
    items: list[dict[str, Any]] = []
    for child in sorted(ctx.uploads_dir.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
        if not child.is_dir():
            continue
        meta_file = child / "meta.json"
        if not meta_file.is_file():
            continue
        try:
            meta = read_json(meta_file)
            video_path = contained_path(child, meta["filename"], must_exist=True)
            meta["size_bytes"] = video_path.stat().st_size
            meta["video_url"] = f"/api/uploads/{quote(meta['id'], safe='')}/video"
            items.append(meta)
        except (OSError, ValueError, KeyError):
            continue
    return items


def system_capabilities(ctx: WebContext) -> dict[str, Any]:
    tools = {name: bool(shutil.which(name)) for name in ("ffmpeg", "ffprobe", "node", "npm")}
    has_http_vlm = bool(os.environ.get("VIDEOREMAKE_API_KEY") or os.environ.get("OPENAI_API_KEY"))
    has_cuda = False
    try:
        import torch  # type: ignore

        has_cuda = bool(torch.cuda.is_available())
    except Exception:
        has_cuda = False
    has_funclip = (ctx.repo_root / "third_party" / "FunClip").is_dir()
    has_funasr = importlib.util.find_spec("funasr") is not None
    has_model_stack = has_funclip and has_funasr
    lan_urls = detect_lan_urls(ctx.port)
    mode = "full" if (has_model_stack and (has_cuda or has_http_vlm)) else "cpu"
    return {
        "status": "ok",
        "mode": mode,
        "tools": tools,
        "has_cuda": has_cuda,
        "has_http_vlm": has_http_vlm,
        "has_funclip": has_funclip,
        "has_funasr": has_funasr,
        "host": ctx.host,
        "port": ctx.port,
        "local_url": f"http://127.0.0.1:{ctx.port}",
        "lan_urls": lan_urls,
        "upload_urls": [f"{u}/upload" for u in lan_urls] or [f"http://127.0.0.1:{ctx.port}/upload"],
        "uploads_count": len(list_uploads(ctx)),
    }
