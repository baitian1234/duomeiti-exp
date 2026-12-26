import json
import math
import shutil
import subprocess
import tempfile
from fractions import Fraction
from pathlib import Path

from PIL import Image

from .io import contained_path, sha256_file
from .models import Keyframe, SourceVideo


class MediaError(RuntimeError):
    pass


def run_media(args: list[str], timeout: float = 3600) -> str:
    if not shutil.which(args[0]):
        raise MediaError(f"缺少 {args[0]}，请先安装 FFmpeg")
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired as exc:
        raise MediaError(f"{args[0]} 处理超时，请检查输入文件和磁盘空间") from exc
    if result.returncode:
        raise MediaError(f"{args[0]} 失败: {result.stderr[-3000:]}")
    return result.stdout


def media_info(path: Path) -> dict:
    return json.loads(
        run_media(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_format",
                "-show_streams",
                "-of",
                "json",
                str(path.resolve()),
            ],
            60,
        )
    )


def probe_video(path: Path) -> SourceVideo:
    if not path.is_file():
        raise MediaError(f"视频文件不存在: {path}")
    data = media_info(path)
    stream = next((s for s in data.get("streams", []) if s["codec_type"] == "video"), None)
    if stream is None:
        raise MediaError("输入文件没有视频流")
    duration = float(data.get("format", {}).get("duration") or stream.get("duration") or 0)
    rate = stream.get("avg_frame_rate", "0/1")
    fps = float(Fraction(rate)) if rate != "0/0" else 0
    if fps <= 0:
        fps = float(Fraction(stream.get("r_frame_rate", "30/1")))
    digest = sha256_file(path)
    return SourceVideo(
        id=f"source_{digest[:12]}",
        path=str(path.resolve()),
        sha256=digest,
        duration_s=duration,
        width=stream["width"],
        height=stream["height"],
        fps=fps,
        has_audio=any(s["codec_type"] == "audio" for s in data["streams"]),
    )


def protect_source(source: Path, output: Path):
    if source.resolve() == output.resolve():
        raise ValueError("输出不能覆写原视频 source")
    output.parent.mkdir(parents=True, exist_ok=True)


def extract_audio(source: Path, output: Path, start_s: float = 0, duration_s: float | None = None):
    protect_source(source, output)
    args = [
        "ffmpeg",
        "-v",
        "error",
        "-nostdin",
        "-y",
        "-i",
        str(source.resolve()),
        "-ss",
        str(start_s),
    ]
    if duration_s is not None:
        args += ["-t", str(duration_s)]
    args += ["-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(output.resolve())]
    run_media(args)


def cut_clip(source: Path, output: Path, start_s: float, end_s: float):
    if not all(math.isfinite(x) for x in [start_s, end_s]) or start_s < 0 or end_s <= start_s:
        raise ValueError("裁剪起止时间无效")
    protect_source(source, output)
    run_media(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-y",
            "-ss",
            f"{start_s:.6f}",
            "-i",
            str(source.resolve()),
            "-t",
            f"{end_s - start_s:.6f}",
            "-map",
            "0:v:0",
            "-map",
            "0:a?",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            str(output.resolve()),
        ]
    )


def extract_frames(
    clip_path: Path, run_dir: Path, clip_id: str, source_start_s: float, count: int
) -> list[Keyframe]:
    if count < 1:
        raise ValueError("关键帧候选数必须为正")
    info = media_info(clip_path)
    duration = float(info["format"]["duration"])
    frames = []
    for index in range(count):
        local_s = (index + 0.5) * duration / count
        relative = f"frames/{clip_id}/frame_{index + 1:03d}.jpg"
        target = contained_path(run_dir, relative, must_exist=False)
        target.parent.mkdir(parents=True, exist_ok=True)
        run_media(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-y",
                "-ss",
                f"{local_s:.6f}",
                "-i",
                str(clip_path.resolve()),
                "-frames:v",
                "1",
                "-q:v",
                "2",
                "-update",
                "1",
                str(target.resolve()),
            ]
        )
        if not target.is_file() or not target.stat().st_size:
            raise MediaError(f"关键帧提取失败: {clip_id} at {local_s:.3f}s")
        frames.append(
            Keyframe(
                id=f"{clip_id}_frame_{index + 1:03d}",
                clip_id=clip_id,
                path=relative,
                clip_time_s=round(local_s, 3),
                source_time_s=round(source_start_s + local_s, 3),
            )
        )
    return frames


def measure_span_visual_change(
    source: Path, start_s: float, end_s: float, sample_count: int = 4
) -> float:
    """Measure max mean L1 luminance change (0..255) across sampled frames in a video span."""
    # 【自主实现核对 V1】用多帧灰度差衡量画面变化
    # 输入与输出  原视频、起止秒数、采样数 k → 0 到 255 的变化分，保留两位小数。
    # 原理  在 k 个等分区间中点各取一帧。对 P 个像素计算 D = Σ|Aᵢ − Bᵢ| / P，
    #       返回相邻帧对与首尾帧对中最大的 D，不足两帧时返回 0。
    # 设计  相邻帧对反映局部动作，首尾对补充缓慢累积的变化。稀疏取样可能漏掉短动作。
    # 边界  FFmpeg 定位并抽帧，Pillow 转为 160 × 90 灰度图。本函数负责比较，
    #       主流程另按阈值决定是否补选。高分也可能来自闪光或转场。
    # 复杂度  不计视频定位和解码，逐像素比较耗时 O(kP)，缓存灰度帧占用 O(kP) 空间。
    if end_s <= start_s or sample_count < 2:
        return 0.0
    duration = end_s - start_s
    vectors: list[bytes] = []
    with tempfile.TemporaryDirectory(prefix="videoremake-gap-") as tmp:
        tmp_dir = Path(tmp)
        for index in range(sample_count):
            t_s = start_s + (index + 0.5) * duration / sample_count
            frame_path = tmp_dir / f"s_{index:02d}.jpg"
            run_media(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-nostdin",
                    "-y",
                    "-ss",
                    f"{t_s:.6f}",
                    "-i",
                    str(source.resolve()),
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale=160:90",
                    "-q:v",
                    "4",
                    "-update",
                    "1",
                    str(frame_path),
                ],
                timeout=60,
            )
            if not frame_path.is_file() or not frame_path.stat().st_size:
                continue
            with Image.open(frame_path) as img:
                vectors.append(img.convert("L").resize((160, 90)).tobytes())
    if len(vectors) < 2:
        return 0.0

    def mean_l1(a: bytes, b: bytes) -> float:
        return sum(abs(x - y) for x, y in zip(a, b, strict=True)) / len(a)

    pairs = list(zip(vectors, vectors[1:])) + [(vectors[0], vectors[-1])]
    return round(max(mean_l1(a, b) for a, b in pairs), 2)
