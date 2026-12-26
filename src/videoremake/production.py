"""Audio-derived caption timing for the separate post-production stage."""

from __future__ import annotations

import math
import re
from pathlib import Path

from .media import protect_source, run_media


def narration_speed(
    raw_duration_s: float, scene_duration_s: float, lead_s: float = 0.35, tail_s: float = 0.30
) -> float:
    if (
        not all(math.isfinite(x) for x in [raw_duration_s, scene_duration_s, lead_s, tail_s])
        or raw_duration_s <= 0
        or lead_s < 0
        or tail_s < 0
        or scene_duration_s <= lead_s + tail_s
    ):
        raise ValueError("无效的配音节奏参数")
    speed = max(0.8, raw_duration_s / (scene_duration_s - lead_s - tail_s))
    if speed > 1.25 or scene_duration_s - lead_s - raw_duration_s / speed > 1.5:
        raise ValueError("配音节奏不自然，请调整讲稿或分镜时长")
    return speed


def prepare_narration_audio(
    source: Path, output: Path, speed: float, duration_s: float, lead_s: float = 0.35
):
    if (
        not all(math.isfinite(x) for x in [speed, duration_s, lead_s])
        or not 0.8 <= speed <= 1.25
        or duration_s <= lead_s
        or lead_s < 0
    ):
        raise ValueError("无效的旁白时长或语速")
    protect_source(source, output)
    samples = round(duration_s * 48000)
    # loudnorm may change the sample rate and timestamp origin. Set both before
    # padding, and trim by sample count rather than inherited packet timestamps.
    filters = (
        f"atempo={speed:.9f},loudnorm=I=-16:TP=-1.5:LRA=7,aresample=48000,"
        # FFmpeg 4.4 needs the mono layout before asetpts, even with output -ac 1.
        "aformat=channel_layouts=mono,asetpts=N/SR/TB,"
        f"adelay={round(lead_s * 1000)}:all=1,apad,atrim=end_sample={samples},asetpts=N/SR/TB"
    )
    run_media(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-y",
            "-i",
            str(source),
            "-af",
            filters,
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(output),
        ]
    )


def timed_captions(
    words: list[dict],
    narration: str,
    fps: int,
    speed: float,
    lead_s: float,
    scene_frames: int,
    capacity: int = 22,
) -> list[dict]:
    """Convert Edge TTS 100-ns boundaries through the exact FFmpeg tempo map.

    Punctuation is recovered from the actual narration, not synthesized from
    recognition. Missing words or speech past the scene boundary are errors.
    """
    # 【自主实现核对 A3】把变速后的词时间映射到字幕帧
    # 输入与输出  词级时间戳、原稿、帧率、变速倍率、前导时长和幕长 → 分组字幕及帧区间。
    # 原理  从游标处顺序匹配原稿，恢复词间标点并按标点和容量分组。时间戳 t 的单位为
    #       100 纳秒，帧位置为 (t / 10⁷ / speed + lead_s) × fps，起点取最近整数，语音终点向上取整。
    # 设计  结尾最多延长 3 帧，受本幕终点和下条字幕起点限制。词文不符、语音越界或
    #       字幕不足一帧时报告错误，避免悄悄丢词或造成字幕重叠。
    # 边界  Edge TTS 提供词时间，FFmpeg 负责音频变速。这里将同一时间变换应用到字幕。
    # 复杂度  w 个词、原稿长 n。逐词重复转换整篇大小写并搜索，最坏耗时 O(wn)，
    #         分组时重复统计组长的开销受单条字幕容量限制。
    if not words or speed <= 0 or fps <= 0 or lead_s < 0 or scene_frames <= 0 or capacity < 1:
        raise ValueError("无效的字幕输入")

    def meaningful(value):
        return re.sub(r"[\s，。！？；：、,.!?;:—–\-‘’“”\"'（）()]", "", value).casefold()

    located, cursor, previous_end = [], 0, 0
    for word in words:
        token = word["text"]
        start = narration.casefold().find(token.casefold(), cursor)
        if start < cursor or meaningful(narration[cursor:start]):
            raise ValueError(f"TTS 时间戳文本不匹配: {token!r}")
        offset, duration = word["offset"], word["duration"]
        if (
            not math.isfinite(offset)
            or not math.isfinite(duration)
            or offset < previous_end - 1
            or duration <= 0
        ):
            raise ValueError("TTS 字幕时间倒置")
        previous_end = offset + duration
        cursor = start + len(token)
        located.append({**word, "text_start": start, "text_end": cursor})
    if meaningful(narration[cursor:]):
        raise ValueError("TTS 时间戳文本未覆盖完整旁白")
    groups, group = [], []
    for index, word in enumerate(located):
        end = located[index + 1]["text_start"] if index + 1 < len(located) else len(narration)
        item = {**word, "caption_text": narration[word["text_start"] : end]}
        if len(item["caption_text"].strip()) > capacity:
            raise ValueError("单个 TTS 词超过字幕容量")
        if (
            group
            and sum(len(w["caption_text"]) for w in group) + len(item["caption_text"]) > capacity
        ):
            groups.append(group)
            group = []
        group.append(item)
        if re.search(r"[，。！？；,.!?;]\s*$", item["caption_text"]):
            groups.append(group)
            group = []
    if group:
        groups.append(group)
    captions = []
    for group in groups:
        first, last = group[0], group[-1]
        start_frame = round((first["offset"] / 1e7 / speed + lead_s) * fps)
        speech_end = math.ceil(
            ((last["offset"] + last["duration"]) / 1e7 / speed + lead_s) * fps - 1e-7
        )
        if speech_end > scene_frames:
            raise ValueError("旁白超出分镜，不能截断")
        captions.append(
            {
                "start_frame": start_frame,
                "end_frame": min(scene_frames, speech_end + 3),
                "text": "".join(w["caption_text"] for w in group).strip(),
            }
        )
    for a, b in zip(captions, captions[1:]):
        a["end_frame"] = min(a["end_frame"], b["start_frame"])
    if any(c["end_frame"] <= c["start_frame"] for c in captions):
        raise ValueError("字幕时间不足一帧")
    return captions
