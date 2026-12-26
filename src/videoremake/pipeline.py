from __future__ import annotations

import errno
import os
from pathlib import Path

if os.name == "nt":
    import msvcrt
else:
    import fcntl

from .asr import FunClipASR, transcript_srt
from .config import PipelineConfig
from .io import atomic_json, contained_path, fingerprint, read_json, sha256_file
from .media import cut_clip, extract_frames, measure_span_visual_change, probe_video
from .models import (
    AnalysisResponse,
    Asset,
    Clip,
    ClipAnalysis,
    DetailVerificationResponse,
    Scene,
    SelectionResponse,
    Storyboard,
    StoryboardDraft,
    Transcript,
    VerifiedDetail,
)
from .prompts import (
    analysis_prompt,
    detail_verification_prompt,
    needs_detail_verification,
    selection_prompt,
    storyboard_prompt,
)
from .providers import make_client
from .timeline import (
    allocate_frames,
    find_silent_gaps,
    merge_visual_gap_clips,
    select_clips,
    validate_scene_chronology,
    validate_speech_budget,
)


class RunStore:
    def __init__(self, root: Path, signature: str, resume: bool):
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True)
        self.lock = contained_path(root, ".run.lock", must_exist=False).open("a+b")
        try:
            if os.name == "nt":
                self.lock.seek(0)
                msvcrt.locking(self.lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            self.lock.close()
            if exc.errno in {errno.EACCES, errno.EAGAIN, errno.EDEADLK}:
                raise ValueError("该运行目录已有任务正在执行") from exc
            raise
        self.path = contained_path(root, "state.json", must_exist=False)
        try:
            if self.path.exists():
                self.state = read_json(self.path)
                if self.state.get("fingerprint") != signature:
                    raise ValueError(
                        "运行指纹 fingerprint 不同：输入、转写、配置或目标时长已变化，请使用新输出目录"
                    )
                if not resume:
                    raise ValueError("输出目录已有运行结果；续跑请使用 --resume，或选择新目录")
            else:
                if any(p.name != ".run.lock" for p in root.iterdir()):
                    raise ValueError("输出目录非空且没有运行记录，请使用空目录")
                self.state = {"schema_version": "1.0", "fingerprint": signature, "stages": {}}
            self.state.update(status="running", error=None)
            atomic_json(self.path, self.state)
        except BaseException:
            self.close()
            raise

    def valid(self, name: str, dependency: str) -> bool:
        self.state["active_stage"] = name
        atomic_json(self.path, self.state)
        entry = self.state["stages"].get(name)
        if not entry or entry.get("dependency") != dependency:
            return False
        for relative, digest in entry["files"].items():
            try:
                path = contained_path(self.root, relative)
            except ValueError:
                return False
            if sha256_file(path) != digest:
                return False
        return True

    def commit(self, name: str, dependency: str, files: list[str]):
        hashes = {relative: sha256_file(contained_path(self.root, relative)) for relative in files}
        self.state["stages"][name] = {"dependency": dependency, "files": hashes}
        atomic_json(self.path, self.state)
        print(f"[{name}] 完成", flush=True)

    def close(self):
        if not self.lock.closed:
            try:
                if os.name == "nt":
                    self.lock.seek(0)
                    msvcrt.locking(self.lock.fileno(), msvcrt.LK_UNLCK, 1)
                else:
                    fcntl.flock(self.lock, fcntl.LOCK_UN)
            except OSError:
                pass
            self.lock.close()


def sentence_batches(sentences, max_chars):
    batch, length = [], 0
    for sentence in sentences:
        size = len(sentence.text) + len(sentence.id) + 100
        if size > max_chars:
            raise ValueError("单句转写超过筛选批次长度，请调整 selection_batch_chars 或重新分句")
        if batch and length + size > max_chars:
            yield batch
            batch, length = [], 0
        batch.append(sentence)
        length += size
    if batch:
        yield batch


def build_assets(clips: list[Clip], analyses: list[ClipAnalysis]) -> list[Asset]:
    result = []
    by_clip = {a.clip_id: a for a in analyses}
    for clip in clips:
        result.append(
            Asset(
                id=f"{clip.id}_video",
                type="video",
                path=clip.video_path,
                source_id=clip.source_id,
                source_clip_id=clip.id,
                source_start_s=clip.start_s,
                source_end_s=clip.end_s,
                duration_s=clip.end_s - clip.start_s,
            )
        )
        for frame in by_clip[clip.id].keyframes:
            result.append(
                Asset(
                    id=frame.id,
                    type="image",
                    path=frame.path,
                    source_id=clip.source_id,
                    source_clip_id=clip.id,
                    source_start_s=frame.source_time_s,
                )
            )
    return result


def build_storyboard(draft, source, clips, assets, target, config, provenance):
    by_asset = {asset.id: asset for asset in assets}
    for item in draft.scenes:
        primary = by_asset.get(item.primary_asset_id)
        if primary is None or primary.type == "audio":
            candidates = [
                a.id
                for a in assets
                if a.type == "image" and a.source_clip_id in item.source_clip_ids
            ]
            raise ValueError(
                f"{item.id} 的 primary_asset_id={item.primary_asset_id} 不是已有画面素材。该来源可选图片 ID: {candidates}"
            )
        if item.primary_asset_id not in item.asset_ids:
            raise ValueError(
                f"{item.id} 的 primary_asset_id={item.primary_asset_id} 未包含在 asset_ids={item.asset_ids}；请将完全相同的主画面 ID 加入 asset_ids"
            )
    if config.enforce_chronological_order:
        validate_scene_chronology(
            draft.scenes, clips, assets, tolerance_s=config.chronology_tolerance_seconds
        )
    frames = allocate_frames([s.duration_s for s in draft.scenes], target, config.fps)
    scenes, cursor = [], 0
    for item, count in zip(draft.scenes, frames):
        duration = count / config.fps
        validate_speech_budget(item.narration, duration)
        scene = Scene(
            **{
                **item.model_dump(),
                "duration_s": duration,
                "start_frame": cursor,
                "duration_frames": count,
            }
        )
        scenes.append(scene)
        cursor += count
    return Storyboard(
        title=draft.title,
        target_duration_s=target,
        actual_duration_s=cursor / config.fps,
        fps=config.fps,
        width=config.width,
        height=config.height,
        provenance=provenance,
        sources=[source],
        clips=clips,
        assets=assets,
        scenes=scenes,
    )


def run_pipeline(
    video: Path,
    output_dir: Path,
    target_duration_s: float,
    config: PipelineConfig,
    *,
    transcript_path: Path | None = None,
    resume=False,
    client_factory=make_client,
    asr_factory=FunClipASR,
    provenance="model",
) -> Storyboard:
    if target_duration_s <= 0 or target_duration_s * config.fps < 1:
        raise ValueError("目标时长必须至少容纳一帧")
    source = probe_video(video)
    root = output_dir.resolve()
    if Path(source.path).is_relative_to(root):
        raise ValueError("原视频必须放在输出目录之外，避免覆盖和缓存歧义")
    identity = fingerprint(
        {
            "pipeline": 1,
            "source": source.model_dump(),
            "config": config.model_dump(),
            "target": target_duration_s,
            "provenance": provenance,
            "transcript": sha256_file(transcript_path) if transcript_path else None,
        }
    )
    store = RunStore(root, identity, resume)
    try:
        atomic_json(contained_path(root, "source.json", must_exist=False), source)
        if store.valid("transcript", identity):
            transcript = Transcript.model_validate(read_json(root / "transcript.json"))
        else:
            print("[transcript] 读取/识别语音", flush=True)
            if transcript_path:
                transcript = Transcript.model_validate(read_json(transcript_path))
                if (
                    transcript.source_id != source.id
                    or abs(transcript.duration_s - source.duration_s) > 0.1
                ):
                    raise ValueError("导入转写的 source_id 或 duration_s 与原视频不一致")
            else:
                transcript = asr_factory(config.asr).transcribe(source, root)
            atomic_json(contained_path(root, "transcript.json", must_exist=False), transcript)
            contained_path(root, "transcript.srt", must_exist=False).write_text(
                transcript_srt(transcript), encoding="utf-8"
            )
            store.commit("transcript", identity, ["transcript.json", "transcript.srt"])

        transcript_key = fingerprint(transcript.model_dump())
        if store.valid("selection", transcript_key):
            selections = SelectionResponse.model_validate(
                read_json(root / "selection.json")
            ).selections
        else:
            print("[selection] LLM 语义筛选", flush=True)
            client = client_factory(config.language)
            selections = []
            try:
                for batch in sentence_batches(transcript.sentences, config.selection_batch_chars):
                    allowed = {s.id for s in batch}

                    def check(value):
                        requested = {
                            sid for choice in value.selections for sid in choice.sentence_ids
                        }
                        if not requested <= allowed:
                            raise ValueError(f"引用未知句子: {sorted(requested - allowed)}")

                    result = client.request(
                        SelectionResponse,
                        selection_prompt(batch, target_duration_s),
                        validate=check,
                    )
                    selections.extend(result.selections)
            finally:
                client.close()
            atomic_json(
                contained_path(root, "selection.json", must_exist=False),
                SelectionResponse(selections=selections),
            )
            store.commit("selection", transcript_key, ["selection.json"])

        clips = select_clips(
            transcript,
            selections,
            budget_s=min(source.duration_s, target_duration_s * config.selection_multiplier),
            max_clip_s=config.max_clip_seconds,
            padding_s=config.clip_padding_seconds,
        )
        if config.detect_silent_gaps and config.max_silent_gap_clips > 0:
            candidate_gaps = find_silent_gaps(
                clips,
                source.duration_s,
                config.min_silent_gap_seconds,
                sentences=transcript.sentences,
            )
            scored_gaps: list[tuple[float, float, float]] = []
            for gap_start, gap_end in candidate_gaps:
                change = measure_span_visual_change(video, gap_start, gap_end)
                if change >= config.silent_gap_change_threshold:
                    scored_gaps.append((gap_start, gap_end, change))
            if scored_gaps:
                clips = merge_visual_gap_clips(
                    clips,
                    scored_gaps,
                    source.id,
                    max_clip_s=config.max_clip_seconds,
                    max_added=config.max_silent_gap_clips,
                )
                print(
                    f"[clips] 补充 {min(len(scored_gaps), config.max_silent_gap_clips)} 个无旁白画面操作候选片段",
                    flush=True,
                )
        clip_key = fingerprint([c.model_dump() for c in clips])
        if not store.valid("clips", clip_key):
            for clip in clips:
                cut_clip(
                    video,
                    contained_path(root, clip.video_path, must_exist=False),
                    clip.start_s,
                    clip.end_s,
                )
            atomic_json(
                contained_path(root, "clips.json", must_exist=False),
                [c.model_dump() for c in clips],
            )
            store.commit("clips", clip_key, ["clips.json"] + [c.video_path for c in clips])

        analyses, vision = [], None
        try:
            for clip in clips:
                name = f"analysis:{clip.id}"
                analysis_path = f"analyses/{clip.id}.json"
                dependency = fingerprint(
                    {"clip": clip.model_dump(), "media": sha256_file(root / clip.video_path)}
                )
                if store.valid(name, dependency):
                    analyses.append(ClipAnalysis.model_validate(read_json(root / analysis_path)))
                    continue
                frames = extract_frames(
                    root / clip.video_path, root, clip.id, clip.start_s, config.frames_per_clip
                )
                allowed = {f.id: f for f in frames}
                if vision is None:
                    vision = client_factory(config.vision)

                def check_analysis(value):
                    if not set(value.key_frame_ids) <= allowed.keys():
                        raise ValueError("关键画面 id 不属于提供的候选帧")

                response = vision.request(
                    AnalysisResponse,
                    analysis_prompt(clip, frames),
                    images=[root / f.path for f in frames],
                    validate=check_analysis,
                )
                selected = sorted(
                    {fid: allowed[fid] for fid in response.key_frame_ids}.values(),
                    key=lambda f: f.clip_time_s,
                )
                summary = response.summary
                visual_description = response.visual_description
                verified_details = None
                if config.verify_numeric_and_axes and needs_detail_verification(
                    clip, summary, visual_description
                ):
                    print(f"[verify:{clip.id}] 复核数字、单位、坐标轴与控制变量", flush=True)
                    verification = vision.request(
                        DetailVerificationResponse,
                        detail_verification_prompt(clip, selected, summary, visual_description),
                        images=[root / f.path for f in selected],
                        max_pixels=config.verify_max_pixels,
                    )
                    summary = verification.corrected_summary
                    visual_description = verification.corrected_visual_description
                    verified_details = VerifiedDetail(
                        readings=verification.readings,
                        axes=verification.axes,
                        variables=verification.variables,
                        corrections=verification.corrections,
                    )
                analysis = ClipAnalysis(
                    clip_id=clip.id,
                    summary=summary,
                    visual_description=visual_description,
                    topics=response.topics,
                    keyframes=selected,
                    verified_details=verified_details,
                )
                atomic_json(contained_path(root, analysis_path, must_exist=False), analysis)
                store.commit(name, dependency, [analysis_path] + [f.path for f in frames])
                analyses.append(analysis)
        finally:
            if vision is not None:
                vision.close()
        atomic_json(
            contained_path(root, "analyses.json", must_exist=False),
            [a.model_dump() for a in analyses],
        )
        assets = build_assets(clips, analyses)
        board_key = fingerprint(
            {
                "analyses": [a.model_dump() for a in analyses],
                "assets": [a.model_dump() for a in assets],
            }
        )
        if store.valid("storyboard", board_key):
            board = Storyboard.model_validate(read_json(root / "storyboard.json"))
        else:
            print("[storyboard] 生成讲稿与分镜", flush=True)
            client = client_factory(config.language)
            try:

                def check_story(value):
                    build_storyboard(
                        value, source, clips, assets, target_duration_s, config, provenance
                    )

                draft = client.request(
                    StoryboardDraft,
                    storyboard_prompt(clips, analyses, assets, target_duration_s),
                    validate=check_story,
                )
                board = build_storyboard(
                    draft, source, clips, assets, target_duration_s, config, provenance
                )
            finally:
                client.close()
            atomic_json(contained_path(root, "storyboard.json", must_exist=False), board)
            script = f"# {board.title}\n\n目标 {target_duration_s:g} 秒，实际 {board.actual_duration_s:.3f} 秒。\n\n"
            for scene in board.scenes:
                script += f"## {scene.id} · {scene.start_frame / board.fps:.2f}s · {scene.duration_s:.2f}s\n\n{scene.narration}\n\n来源：{', '.join(scene.source_clip_ids)}\n\n"
            contained_path(root, "script.md", must_exist=False).write_text(script, encoding="utf-8")
            store.commit("storyboard", board_key, ["storyboard.json", "script.md"])
        from .render_package import validate_storyboard_assets

        validate_storyboard_assets(board, root)
        store.state.update(status="complete", active_stage=None, error=None)
        atomic_json(store.path, store.state)
        return board
    except BaseException as exc:
        store.state.update(status="failed", error=f"{type(exc).__name__}: {str(exc)[:2000]}")
        atomic_json(store.path, store.state)
        raise
    finally:
        store.close()
