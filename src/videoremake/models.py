from __future__ import annotations

from pathlib import PurePosixPath
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, validate_assignment=True)


def relative_asset_path(value: str) -> str:
    path = PurePosixPath(value)
    if not value or path.is_absolute() or ".." in path.parts or "\\" in value or ":" in value:
        raise ValueError("素材路径必须是运行目录内的相对路径")
    return value


class SourceVideo(Record):
    id: str
    path: str
    sha256: str
    duration_s: float = Field(gt=0)
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    fps: float = Field(gt=0)
    has_audio: bool = True


class Span(Record):
    start_s: float = Field(ge=0)
    end_s: float = Field(gt=0)

    @model_validator(mode="after")
    def positive_span(self):
        if self.end_s <= self.start_s:
            raise ValueError("end_s 必须大于 start_s")
        return self


class Sentence(Span):
    id: str = Field(min_length=1)
    text: str = Field(min_length=1)


class Transcript(Record):
    schema_version: str = "1.0"
    source_id: str
    duration_s: float = Field(gt=0)
    backend: str
    sentences: list[Sentence] = Field(min_length=1)

    @model_validator(mode="after")
    def timeline(self):
        ids = [s.id for s in self.sentences]
        if len(ids) != len(set(ids)):
            raise ValueError("句子 id 重复")
        if any(s.end_s > self.duration_s + 0.05 for s in self.sentences):
            raise ValueError("转写时间超出原视频")
        if any(a.start_s > b.start_s for a, b in zip(self.sentences, self.sentences[1:])):
            raise ValueError("转写必须按原视频时间排序")
        return self


class SelectionItem(Record):
    sentence_ids: list[str] = Field(min_length=1)
    importance: float = Field(ge=0, le=1)
    reason: str = Field(min_length=1)


class SelectionResponse(Record):
    selections: list[SelectionItem] = Field(min_length=1)


class Clip(Span):
    id: str
    source_id: str
    sentence_ids: list[str] = Field(default_factory=list)
    transcript: str = Field(min_length=1)
    reason: str
    importance: float = Field(ge=0, le=1)
    video_path: str

    _path = field_validator("video_path")(relative_asset_path)


class Keyframe(Record):
    id: str
    clip_id: str
    path: str
    source_time_s: float = Field(ge=0)
    clip_time_s: float = Field(ge=0)

    _path = field_validator("path")(relative_asset_path)


class AnalysisResponse(Record):
    summary: str = Field(min_length=1)
    visual_description: str = Field(min_length=1)
    topics: list[str] = Field(default_factory=list)
    key_frame_ids: list[str] = Field(min_length=1, max_length=3)


class VerifiedDetail(Record):
    readings: list[str] = Field(default_factory=list)
    axes: list[str] = Field(default_factory=list)
    variables: list[str] = Field(default_factory=list)
    corrections: list[str] = Field(default_factory=list)


class DetailVerificationResponse(Record):
    readings: list[str] = Field(default_factory=list)
    axes: list[str] = Field(default_factory=list)
    variables: list[str] = Field(default_factory=list)
    corrections: list[str] = Field(default_factory=list)
    corrected_summary: str = Field(min_length=1)
    corrected_visual_description: str = Field(min_length=1)


class ClipAnalysis(Record):
    clip_id: str
    summary: str
    visual_description: str
    topics: list[str]
    keyframes: list[Keyframe] = Field(min_length=1)
    verified_details: VerifiedDetail | None = None


class Asset(Record):
    id: str
    type: Literal["image", "video", "audio"]
    path: str
    source_id: str
    source_clip_id: str
    source_start_s: float = Field(ge=0)
    source_end_s: float | None = Field(default=None, ge=0)
    duration_s: float | None = Field(default=None, gt=0)

    _path = field_validator("path")(relative_asset_path)

    @model_validator(mode="after")
    def media_bounds(self):
        if self.source_end_s is not None and self.source_end_s < self.source_start_s:
            raise ValueError("素材来源时间倒置")
        if self.type in {"video", "audio"} and self.duration_s is None:
            raise ValueError("音视频素材需要 duration_s")
        return self


class SceneDraft(Record):
    id: str = Field(min_length=1)
    narration: str = Field(min_length=1)
    visual_description: str = Field(min_length=1)
    animation_description: str = Field(min_length=1)
    asset_ids: list[str] = Field(min_length=1)
    primary_asset_id: str
    source_clip_ids: list[str] = Field(min_length=1)
    duration_s: float = Field(gt=0)
    layout: Literal["title", "image", "video", "split", "quote"] = "split"
    animation: Literal["fade", "slide", "zoom", "none"] = "fade"
    narration_audio_id: str | None = None


class StoryboardDraft(Record):
    title: str = Field(min_length=1)
    scenes: list[SceneDraft] = Field(min_length=1, max_length=100)


class Scene(SceneDraft):
    start_frame: int = Field(ge=0)
    duration_frames: int = Field(ge=1)


class Storyboard(Record):
    schema_version: Literal["1.0"] = "1.0"
    title: str
    target_duration_s: float = Field(gt=0)
    actual_duration_s: float = Field(gt=0)
    fps: int = Field(ge=1, le=120)
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    provenance: Literal["model", "fixture"] = "model"
    sources: list[SourceVideo] = Field(min_length=1)
    clips: list[Clip] = Field(min_length=1)
    assets: list[Asset] = Field(min_length=1)
    scenes: list[Scene] = Field(min_length=1)

    @model_validator(mode="after")
    def references_and_frames(self):
        groups = [self.sources, self.clips, self.assets, self.scenes]
        if any(len(group) != len({x.id for x in group}) for group in groups):
            raise ValueError("来源/片段/素材/分镜 id 必须唯一")
        sources = {s.id: s for s in self.sources}
        clips = {c.id: c for c in self.clips}
        assets = {a.id: a for a in self.assets}
        for clip in self.clips:
            if (
                clip.source_id not in sources
                or clip.end_s > sources[clip.source_id].duration_s + 0.05
            ):
                raise ValueError("片段来源或时间无效")
        for asset in self.assets:
            clip = clips.get(asset.source_clip_id)
            if clip is None or asset.source_id != clip.source_id:
                raise ValueError("素材来源片段无效")
            if not clip.start_s - 0.05 <= asset.source_start_s <= clip.end_s + 0.05:
                raise ValueError("素材时间超出来源片段")
            if asset.source_end_s is not None and asset.source_end_s > clip.end_s + 0.05:
                raise ValueError("素材结束时间超出来源片段")
        cursor = 0
        for scene in self.scenes:
            if (
                scene.start_frame != cursor
                or abs(scene.duration_s - scene.duration_frames / self.fps) > 0.001
            ):
                raise ValueError("分镜帧时间不连续或单位不一致")
            if (
                not set(scene.asset_ids) <= assets.keys()
                or not set(scene.source_clip_ids) <= clips.keys()
            ):
                raise ValueError("分镜引用未知素材或片段")
            if (
                scene.primary_asset_id not in scene.asset_ids
                or assets[scene.primary_asset_id].type == "audio"
            ):
                raise ValueError("主要画面素材必须是引用列表中的图片或视频")
            for aid in scene.asset_ids:
                if assets[aid].source_clip_id not in scene.source_clip_ids:
                    raise ValueError("分镜素材和来源片段不对应")
            if scene.narration_audio_id is not None:
                audio = assets.get(scene.narration_audio_id)
                if (
                    audio is None
                    or audio.type != "audio"
                    or scene.narration_audio_id not in scene.asset_ids
                ):
                    raise ValueError("旁白音频引用无效")
                if abs(audio.duration_s - scene.duration_s) > 1 / self.fps:
                    raise ValueError("旁白音频时长须与分镜一致")
            cursor += scene.duration_frames
        if cursor != round(self.target_duration_s * self.fps):
            raise ValueError("分镜总帧数不符合目标时长")
        if abs(self.actual_duration_s - cursor / self.fps) > 0.001:
            raise ValueError("actual_duration_s 与总帧数不一致")
        return self
