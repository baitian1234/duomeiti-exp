import math
import re

from .models import Clip, SelectionItem, Sentence, Transcript


def normalize_asr_result(raw: dict, offset_s: float = 0, id_offset: int = 0) -> list[Sentence]:
    entries = raw.get("sentences") or raw.get("sentence_info") or []
    if not entries and raw.get("text"):
        entries = [raw]
    sentences = []
    for entry in entries:
        text = entry.get("text", "")
        if isinstance(text, list):
            rebuilt = ""
            for token in map(str, text):
                if (
                    rebuilt
                    and token
                    and re.match(r"[A-Za-z0-9]", token)
                    and re.search(r"[A-Za-z0-9,;:!?]$", rebuilt)
                ):
                    rebuilt += " "
                rebuilt += token
            text = rebuilt
        text = str(text).strip()
        if not text:
            continue
        times = entry.get("timestamp") or entry.get("timestamps")
        if not times:
            raise ValueError("ASR 未提供句子 timestamp 时间戳，无法可靠定位原视频")
        try:
            start, end = float(times[0][0]), float(times[-1][1])
        except (TypeError, IndexError, ValueError) as exc:
            raise ValueError("ASR timestamp 格式应为毫秒 [start,end] 列表") from exc
        sentences.append(
            Sentence(
                id=f"s{id_offset + len(sentences) + 1:06d}",
                start_s=round(offset_s + start / 1000, 3),
                end_s=round(offset_s + end / 1000, 3),
                text=text,
            )
        )
    if not sentences:
        raise ValueError("没有识别到带时间戳的语音，请检查音轨和识别语言")
    return sentences


def select_clips(
    transcript: Transcript,
    selections: list[SelectionItem],
    budget_s: float,
    max_clip_s: float = 45,
    padding_s: float = 0.15,
) -> list[Clip]:
    if budget_s <= 0 or max_clip_s <= 0 or padding_s < 0:
        raise ValueError("片段预算、长度和缓冲无效")
    sentences = {s.id: s for s in transcript.sentences}
    chosen: dict[str, tuple[float, str]] = {}
    for choice in selections:
        for sid in choice.sentence_ids:
            if sid not in sentences:
                raise ValueError(f"未知 unknown sentence id: {sid}")
            if sid not in chosen or choice.importance > chosen[sid][0]:
                chosen[sid] = (choice.importance, choice.reason)
    candidates = []
    for sid, (score, reason) in chosen.items():
        sentence = sentences[sid]
        if sentence.end_s - sentence.start_s > max_clip_s:
            raise ValueError(
                f"句子 {sid} 超过单片段上限；请按真实时间戳重新分句，避免将完整转写附到截断片段"
            )
        start = max(0, sentence.start_s - padding_s)
        end = min(transcript.duration_s, sentence.end_s + padding_s)
        if end - start > max_clip_s:
            start, end = sentence.start_s, sentence.end_s
        candidates.append((score, start, end, sid, reason))
    selected = []
    remaining = budget_s
    for score, start, end, sid, reason in sorted(candidates, key=lambda x: (-x[0], x[1])):
        if remaining < 0.1:
            break
        if end - start > remaining + 0.000001:
            sentence = sentences[sid]
            if sentence.end_s - sentence.start_s > remaining + 0.000001:
                continue
            start, end = sentence.start_s, sentence.end_s
        selected.append([start, end, [sid], score, [reason]])
        remaining -= end - start
    selected.sort(key=lambda x: x[0])
    merged = []
    total_duration = sum(row[1] - row[0] for row in selected)
    for row in selected:
        if merged and row[0] <= merged[-1][1] + 0.25 and row[1] - merged[-1][0] <= max_clip_s:
            previous = merged[-1]
            delta = (
                max(previous[1], row[1])
                - previous[0]
                - (previous[1] - previous[0])
                - (row[1] - row[0])
            )
            if total_duration + delta > budget_s + 0.001:
                merged.append(row)
                continue
            total_duration += delta
            previous[1] = max(previous[1], row[1])
            previous[2] = list(dict.fromkeys(previous[2] + row[2]))
            previous[3] = max(previous[3], row[3])
            previous[4] = list(dict.fromkeys(previous[4] + row[4]))
        else:
            merged.append(row)
    if not merged:
        raise ValueError("筛选预算不足以保留一条完整语句；请增加目标时长或 selection_multiplier")
    return [
        Clip(
            id=f"clip_{i:04d}",
            source_id=transcript.source_id,
            start_s=round(start, 3),
            end_s=round(end, 3),
            sentence_ids=ids,
            transcript="".join(sentences[s].text for s in ids),
            reason="；".join(reasons),
            importance=score,
            video_path=f"clips/clip_{i:04d}.mp4",
        )
        for i, (start, end, ids, score, reasons) in enumerate(merged, 1)
    ]


def allocate_frames(weights: list[float], target_duration_s: float, fps: int) -> list[int]:
    total = round(target_duration_s * fps)
    if not weights or total < len(weights) or any(not math.isfinite(w) or w <= 0 for w in weights):
        raise ValueError("分镜数量、时长权重或目标帧数无效")
    rest = total - len(weights)
    raw = [rest * w / sum(weights) for w in weights]
    frames = [1 + math.floor(x) for x in raw]
    order = sorted(range(len(raw)), key=lambda i: (-(raw[i] - math.floor(raw[i])), i))
    for i in order[: total - sum(frames)]:
        frames[i] += 1
    return frames


MAX_SPEECH_UNITS_PER_SECOND = 4.8


def speech_units(text: str) -> float:
    cjk = len(re.findall(r"[\u3400-\u9fff]", text))
    words = len(re.findall(r"[A-Za-z0-9]+(?:'[A-Za-z]+)?", text))
    return cjk + 1.6 * words


def validate_speech_budget(
    text: str, duration_s: float, max_units_per_second: float = MAX_SPEECH_UNITS_PER_SECOND
):
    if speech_units(text) > duration_s * max_units_per_second:
        raise ValueError(f"旁白 narration 过长：{duration_s:.2f} 秒无法容纳当前文本，请精简讲稿")
