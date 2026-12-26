"""Build review sheets from signal measurements, independently of ASR and clip selection."""

import csv
import math
import struct
import tempfile
from collections import Counter
from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator

from .media import probe_video, run_media
from .models import Span

WINDOW_S = 5
FPS = 4
WIDTH, HEIGHT = 96, 54
FRAME_BYTES = WIDTH * HEIGHT * 3
RATE = 16_000
BLOCK = RATE // 50
ACTIVE_DBFS = -40
MAD_THRESHOLD = 24
HIST_THRESHOLD = 0.45


class ReviewRow(Span):
    source_id: str = Field(min_length=1)
    active_ratio: float | None = Field(ge=0, le=1)
    peak_mad: float | None = Field(ge=0, le=255)
    peak_hist: float | None = Field(ge=0, le=1)
    cuts_s: str
    review_status: Literal["pending", "reviewed"] = "pending"
    decision: Literal["", "keep", "shorten", "remove"] = ""
    reviewer: str = ""
    note: str = ""

    @model_validator(mode="after")
    def validate_review(self):
        times = [float(t) for t in self.cuts_s.split()]
        if times != sorted(set(times)) or any(not self.start_s <= t < self.end_s for t in times):
            raise ValueError("候选切点必须在本窗口内、递增且不重复")
        if (self.peak_mad is None) != (self.peak_hist is None):
            raise ValueError("两种画面差异应同时存在或缺失")
        if times and (
            self.peak_mad is None
            or self.peak_mad < MAD_THRESHOLD
            or self.peak_hist < HIST_THRESHOLD
        ):
            raise ValueError("切点与画面差异得分不符")
        if self.review_status == "pending":
            if self.decision or self.reviewer.strip():
                raise ValueError("待复核数据不能含有人工决定或署名")
        elif not (self.decision and self.reviewer.strip() and self.note.strip()):
            raise ValueError("已复核数据必须包含决定、复核人和理由")
        return self


def activity_ratio(pcm: bytes) -> float | None:
    """Share of samples in active 20 ms blocks of mono 16-bit little-endian PCM."""
    if not pcm:
        return None
    # 项目实现 D1：将 dBFS 换算为均方阈值，按实际采样数加权，保留最后一个短块。
    threshold = 32768**2 * 10 ** (ACTIVE_DBFS / 10)
    active = 0
    for pos in range(0, len(pcm), 2 * BLOCK):
        chunk = pcm[pos : pos + 2 * BLOCK]
        energy = sum(v * v for (v,) in struct.iter_unpack("<h", chunk))
        if energy >= threshold * (len(chunk) // 2):
            active += len(chunk)
    return round(active / len(pcm), 4)


def frame_change(a: bytes, b: bytes) -> tuple[float, float]:
    """Mean absolute channel difference and total variation of 64-bin RGB histograms."""
    if not a or len(a) != len(b) or len(a) % 3:
        raise ValueError("RGB 帧尺寸不一致或数据不完整")
    # 项目实现 D2：逐通道平均绝对差保留空间信息，联合直方图忽略同色像素的位置变化。
    mad = sum(abs(x - y) for x, y in zip(a, b, strict=True)) / len(a)

    def bins(frame):
        return Counter((r >> 6, g >> 6, b >> 6) for r, g, b in struct.iter_unpack("BBB", frame))

    left, right = bins(a), bins(b)
    hist = sum(abs(left[k] - right[k]) for k in left.keys() | right.keys())
    return mad, hist / (2 * (len(a) // 3))


def annotate(video: Path) -> list[ReviewRow]:
    """Decode each stream once. Keep the previous frame across window boundaries."""
    source = probe_video(video)
    rows = []
    with tempfile.TemporaryDirectory(prefix="videoremake-review-") as folder:
        rgb, pcm = Path(folder) / "frames.rgb", Path(folder) / "mono.pcm"
        args = [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-threads",
            "2",
            "-i",
            str(video.resolve()),
            "-map",
            "0:v:0",
            "-vf",
            f"fps={FPS}:start_time=0,scale={WIDTH}:{HEIGHT}",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            str(rgb),
        ]
        if source.has_audio:
            args += [
                "-map",
                "0:a:0",
                "-af",
                f"aresample={RATE}:async=1:first_pts=0",
                "-ac",
                "1",
                "-f",
                "s16le",
                str(pcm),
            ]
        else:
            pcm.touch()
        run_media(args)
        previous = None
        with rgb.open("rb") as frames, pcm.open("rb") as audio:
            for start in range(0, math.ceil(source.duration_s), WINDOW_S):
                end = min(start + WINDOW_S, source.duration_s)
                changes, cuts = [], []
                for i in range(FPS * WINDOW_S):
                    time_s = start + i / FPS
                    if time_s >= end:
                        break
                    current = frames.read(FRAME_BYTES)
                    if not current:
                        break
                    if len(current) != FRAME_BYTES:
                        raise ValueError("解码得到不完整的 RGB 帧")
                    if previous is not None:
                        mad, hist = frame_change(previous, current)
                        changes.append((mad, hist))
                        # 两个条件须由同一对帧满足，不能把窗口内两个独立峰值拼成一次切换。
                        if mad >= MAD_THRESHOLD and hist >= HIST_THRESHOLD:
                            cuts.append(f"{time_s:.2f}")
                    previous = current
                samples = audio.read(2 * (round(end * RATE) - start * RATE))
                rows.append(
                    ReviewRow(
                        source_id=source.id,
                        start_s=start,
                        end_s=end,
                        active_ratio=activity_ratio(samples),
                        peak_mad=round(max(m for m, _ in changes), 3) if changes else None,
                        peak_hist=round(max(h for _, h in changes), 4) if changes else None,
                        cuts_s=" ".join(cuts),
                    )
                )
    return rows


def write_rows(path: Path, rows: list[ReviewRow]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(
            stream, fieldnames=list(ReviewRow.model_fields), lineterminator="\n"
        )
        writer.writeheader()
        writer.writerows(row.model_dump() for row in rows)


def read_rows(path: Path, source_id: str, duration_s: float) -> list[ReviewRow]:
    rows = []
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames != list(ReviewRow.model_fields):
            raise ValueError("标注字段与模板不一致")
        for row in reader:
            for key in ("active_ratio", "peak_mad", "peak_hist"):
                if row[key] == "":
                    row[key] = None
            item = ReviewRow.model_validate(row)
            if item.source_id != source_id:
                raise ValueError("视频来源不符")
            if item.start_s != (rows[-1].end_s if rows else 0):
                raise ValueError("区间必须从零开始且连续、无重叠")
            rows.append(item)
    if not rows or not math.isclose(rows[-1].end_s, duration_s, rel_tol=0, abs_tol=0.001):
        raise ValueError("标注总时长与来源不符")
    return rows
