import math
import re
from collections.abc import Sequence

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
    # 项目实现 T1：模型给出句子 ID 和分数。按原片时间戳取完整句，预算不足时跳过整句。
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
    # 项目实现 T2：每幕预留一帧，剩余帧按最大余数法分配，舍入不会改变总帧数。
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


def find_silent_gaps(
    clips: list[Clip],
    total_duration_s: float,
    min_gap_s: float = 6.0,
    *,
    sentences: Sequence[Sentence] = (),
) -> list[tuple[float, float]]:
    """Return gaps outside selected clips and known ASR spans, not acoustic silence."""
    if total_duration_s <= 0 or min_gap_s <= 0:
        return []
    # 项目实现 T3：先合并入选片段与全部转写，再对补集执行最短时长过滤。
    # 被语义筛选淘汰的句子仍占用原片时间。没有转写时只能得到选段空档。
    covered = sorted((s.start_s, s.end_s) for s in (*clips, *sentences))
    gaps: list[tuple[float, float]] = []
    cursor = 0.0
    for start, end in covered:
        if start >= total_duration_s:
            break
        if start - cursor >= min_gap_s:
            gaps.append((round(cursor, 3), round(start, 3)))
        cursor = max(cursor, end)
    if total_duration_s - cursor >= min_gap_s:
        gaps.append((round(cursor, 3), round(total_duration_s, 3)))
    return gaps


def merge_visual_gap_clips(
    clips: list[Clip],
    scored_gaps: list[tuple[float, float, float]],
    source_id: str,
    *,
    max_clip_s: float = 45.0,
    max_added: int = 6,
) -> list[Clip]:
    """Insert top-changing silent visual-action gaps chronologically and renumber clip IDs."""
    if not scored_gaps or max_added <= 0:
        return clips
    chosen = sorted(scored_gaps, key=lambda item: (-item[2], item[0]))[:max_added]
    combined: list[tuple[float, float, dict]] = [
        (
            clip.start_s,
            clip.end_s,
            {
                "sentence_ids": clip.sentence_ids,
                "transcript": clip.transcript,
                "reason": clip.reason,
                "importance": clip.importance,
            },
        )
        for clip in clips
    ]
    for start_s, end_s, score in chosen:
        clipped_end = min(end_s, start_s + max_clip_s)
        if clipped_end <= start_s:
            continue
        combined.append(
            (
                round(start_s, 3),
                round(clipped_end, 3),
                {
                    "sentence_ids": [],
                    "transcript": "（无旁白画面操作）",
                    "reason": f"无旁白画面动作补充（视觉变化度 {score:.1f}）",
                    "importance": round(min(0.85, 0.55 + score / 100.0), 2),
                },
            )
        )
    combined.sort(key=lambda item: (item[0], item[1]))
    return [
        Clip(
            id=f"clip_{index:04d}",
            source_id=source_id,
            start_s=start_s,
            end_s=end_s,
            sentence_ids=meta["sentence_ids"],
            transcript=meta["transcript"],
            reason=meta["reason"],
            importance=meta["importance"],
            video_path=f"clips/clip_{index:04d}.mp4",
        )
        for index, (start_s, end_s, meta) in enumerate(combined, 1)
    ]


def scene_time_span(scene, clips_by_id: dict, assets_by_id: dict) -> tuple[float, float]:
    """Resolve a scene's primary (start_s, end_s) interval in the original source video."""
    primary_id = (
        scene.primary_asset_id if hasattr(scene, "primary_asset_id") else scene["primary_asset_id"]
    )
    primary = assets_by_id.get(primary_id)
    if primary is not None:
        start_s = float(
            primary.source_start_s
            if hasattr(primary, "source_start_s")
            else primary["source_start_s"]
        )
        raw_end = (
            primary.source_end_s
            if hasattr(primary, "source_end_s")
            else primary.get("source_end_s")
        )
        end_s = float(raw_end) if raw_end is not None else start_s
        return start_s, max(start_s, end_s)
    clip_ids = (
        scene.source_clip_ids if hasattr(scene, "source_clip_ids") else scene["source_clip_ids"]
    )
    spans = [
        (
            float(
                clips_by_id[cid].start_s
                if hasattr(clips_by_id[cid], "start_s")
                else clips_by_id[cid]["start_s"]
            ),
            float(
                clips_by_id[cid].end_s
                if hasattr(clips_by_id[cid], "end_s")
                else clips_by_id[cid]["end_s"]
            ),
        )
        for cid in clip_ids
        if cid in clips_by_id
    ]
    if not spans:
        return 0.0, 0.0
    return min(s for s, _ in spans), max(e for _, e in spans)


def scene_anchor_time(scene, clips_by_id: dict, assets_by_id: dict) -> float:
    """Resolve a scene's primary anchor timestamp (seconds) in the original source video."""
    return scene_time_span(scene, clips_by_id, assets_by_id)[0]


def validate_scene_chronology(
    scenes: list, clips: list, assets: list, tolerance_s: float = 1.0
) -> None:
    """Reject storyboards that reverse dependent procedural steps relative to source timestamps."""
    clips_by_id = {(c.id if hasattr(c, "id") else c["id"]): c for c in clips}
    assets_by_id = {(a.id if hasattr(a, "id") else a["id"]): a for a in assets}
    # 项目实现 T4：比较区间边界，允许同一操作的关键帧和全段镜头重叠。
    prev_id: str | None = None
    prev_start: float | None = None
    for scene in scenes:
        sid = scene.id if hasattr(scene, "id") else scene["id"]
        start_s, end_s = scene_time_span(scene, clips_by_id, assets_by_id)
        if prev_start is not None and end_s + tolerance_s < prev_start:
            raise ValueError(
                f"分镜步骤顺序倒置：{sid}（原视频 {end_s:.2f}s）排在 {prev_id}（原视频 {prev_start:.2f}s）之后；"
                "具有前后依赖的操作必须按原视频时间先后排列"
            )
        if prev_start is None or start_s > prev_start:
            prev_id, prev_start = sid, start_s


def reorder_scenes_chronologically(scenes: list, clips: list, assets: list, fps: int) -> list:
    """Return scenes sorted monotonically by source video timestamp with recomputed start_frame."""
    clips_by_id = {(c.id if hasattr(c, "id") else c["id"]): c for c in clips}
    assets_by_id = {(a.id if hasattr(a, "id") else a["id"]): a for a in assets}
    ordered = sorted(
        enumerate(scenes),
        key=lambda item: (scene_anchor_time(item[1], clips_by_id, assets_by_id), item[0]),
    )
    rebuilt = []
    cursor = 0
    for _, scene in ordered:
        if hasattr(scene, "model_copy"):
            rebuilt.append(scene.model_copy(update={"start_frame": cursor}))
            cursor += scene.duration_frames
        else:
            copied = dict(scene)
            copied["start_frame"] = cursor
            rebuilt.append(copied)
            cursor += int(copied["duration_frames"])
    return rebuilt
