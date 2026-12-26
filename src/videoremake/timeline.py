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
    # 【自主实现核对 T1】完整句筛选与相邻片段合并
    # 输入与输出  转写、候选句 ID 与分数、秒数预算 → 按原片时间排序的 Clip 列表。
    # 原理  每句只保留最高分，按分数降序、起点升序贪心选取。剩余预算不足时
    #       先撤掉两侧缓冲，仍放不下就跳过整句，避免视频截断而转写保留全文。
    # 合并  相隔至多 0.25 秒且不超过单段上限时，计算 Δ = 合并跨度 − 两段时长之和。
    #       Δ 为正代表补入间隙，为负代表消除重叠。更新总时长前再核对预算。
    # 边界  模型提供候选与评分，本函数决定取舍和边界。贪心策略不保证总分最优。
    # 复杂度  n 条转写、r 次引用、k 个去重候选，建表与排序为 O(n + r + k log k)。
    #         连续合并时反复复制并去重 ID 和理由，最坏另需 O(k²) 时间。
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
    # 【自主实现核对 T2】按最大余数法分配整数帧
    # 输入与输出  n 个正权重、目标秒数和帧率 → 每幕帧数，总和为 F = round(秒数 × fps)。
    # 原理  先给每幕 1 帧，再按 qᵢ = (F − n) × wᵢ / Σw 分剩余帧。先取整数部分，
    #       缺额按小数部分从大到小逐帧补齐，余数相同时优先较早的幕。
    # 设计  对总时长只舍入一次，避免逐幕取整造成片长漂移。F < n 时拒绝分配。
    # 边界  调用方提供权重，本函数分配帧数。渲染器按结果安排各幕起止时间。
    # 复杂度  当前推导式为每个权重重算一次总和，耗时 O(n²)，余数排序耗时 O(n log n)。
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
    # 【自主实现核对 T3】用完整转写排除含讲解的选段空档
    # 输入与输出  入选片段 C、转写区间 S、片长 T 和最短时长 → 原片空档的起止秒数。
    # 原理  求 [0,T) 内 C ∪ S 的补集。按起点排序，游标记录已覆盖的最远终点，
    #       遇到下一段先检查间隙，再推进游标。循环结束后单独检查片尾。
    # 设计  先扣除全部已识别语句，再逐段检查最短时长。牛顿实验 134.805–140.830 秒
    #       有两句未入选讲解，扣除后没有连续 6 秒的空档。
    # 边界  ASR 提供时间戳。缺失转写时仅能找到选段空档，无法据此断言音轨静音。
    # 复杂度  n 为片段与语句总数，排序 O(n log n)，扫描 O(n)，额外空间 O(n)。
    if total_duration_s <= 0 or min_gap_s <= 0:
        return []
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
    # 【自主实现核对 T4】按原片区间校验分镜顺序
    # 输入与输出  分镜、片段、素材和容差 → 顺序可接受时正常返回，倒置时报告两幕及时间。
    # 原理  优先取主素材的原片区间，缺失时用来源片段的包围区间。维护已见的最大起点 M，
    #       当本幕终点 + 容差 < M 时，说明整幕都退到了先前步骤之前。
    # 设计  比较区间而非只比较起点，允许同一操作的局部关键帧后接覆盖它的全段视频。
    # 边界  这里只校验来源顺序。显式调用 reorder_scenes_chronologically 才按起点
    #       稳定重排并累计每幕帧数，重建成片时间轴。时间戳本身不能证明语义依赖。
    # 复杂度  p 个片段和素材、n 幕、r 次备用片段引用，校验平均 O(p + n + r)，
    #         单独重排另有 O(n log n) 的排序开销。
    clips_by_id = {(c.id if hasattr(c, "id") else c["id"]): c for c in clips}
    assets_by_id = {(a.id if hasattr(a, "id") else a["id"]): a for a in assets}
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
