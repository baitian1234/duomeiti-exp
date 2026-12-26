import json
import subprocess
from pathlib import Path

import pytest

from tests.helpers import Answers
from videoremake.config import PipelineConfig
from videoremake.io import atomic_json
from videoremake.media import measure_span_visual_change, probe_video
from videoremake.models import Asset, Clip, Scene, Sentence, Transcript
from videoremake.narration import normalize_spoken_text
from videoremake.pipeline import run_pipeline
from videoremake.prompts import needs_detail_verification
from videoremake.providers import JSONModelClient
from videoremake.timeline import (
    find_silent_gaps,
    merge_visual_gap_clips,
    reorder_scenes_chronologically,
    validate_scene_chronology,
)


def test_newton_gap_with_two_unselected_sentences_is_not_silent():
    pilot = Path(__file__).parents[1] / "examples/nycu-newton/pilot-2026-11-30/visual"
    transcript = Transcript.model_validate_json((pilot / "transcript.json").read_bytes())
    clips = [Clip.model_validate(c) for c in json.loads((pilot / "clips.json").read_bytes())]
    assert (134.805, 140.83) in find_silent_gaps(clips, transcript.duration_s)
    assert find_silent_gaps(clips, transcript.duration_s, sentences=transcript.sentences) == [
        (79.315, 89.32),
        (268.3, 279.01),
    ]


def test_unselected_speech_splits_gap_before_minimum_length_filter():
    speech = [
        Sentence(id="b", start_s=12, end_s=14, text="补充"),
        Sentence(id="a", start_s=6, end_s=13, text="讲解"),
    ]
    assert find_silent_gaps([], 20, sentences=speech) == [(0, 6), (14, 20)]
    assert find_silent_gaps([], 19.9, sentences=speech) == [(0, 6)]


def test_silent_gap_detection_distinguishes_active_operation_from_static_screen(tmp_path):
    active_video = tmp_path / "active.mp4"
    static_video = tmp_path / "static.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=320x180:rate=10",
            "-t",
            "8",
            "-c:v",
            "libx264",
            str(active_video),
        ],
        check=True,
    )
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=320x180:r=10",
            "-t",
            "8",
            "-c:v",
            "libx264",
            str(static_video),
        ],
        check=True,
    )
    assert measure_span_visual_change(active_video, 0.5, 7.5) >= 8.0
    assert measure_span_visual_change(static_video, 0.5, 7.5) < 1.0


def test_pipeline_recovers_silent_visual_gap_between_spoken_clips(tmp_path):
    video = tmp_path / "silent_gap_source.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=320x180:rate=10",
            "-t",
            "10",
            "-c:v",
            "libx264",
            str(video),
        ],
        check=True,
    )
    source = probe_video(video)
    transcript = tmp_path / "transcript.json"
    atomic_json(
        transcript,
        Transcript(
            source_id=source.id,
            duration_s=10.0,
            backend="fixture",
            sentences=[
                Sentence(id="s000001", start_s=0.0, end_s=1.5, text="第一步准备器材。"),
                Sentence(id="s000002", start_s=8.5, end_s=10.0, text="最后记录结论。"),
            ],
        ),
    )

    class GapAwareAnswers(JSONModelClient):
        def generate(self, prompt, images=()):
            if '"SelectionResponse"' in prompt:
                return json.dumps(
                    {
                        "selections": [
                            {
                                "sentence_ids": ["s000001"],
                                "importance": 0.9,
                                "reason": "准备",
                            },
                            {
                                "sentence_ids": ["s000002"],
                                "importance": 0.9,
                                "reason": "结论",
                            },
                        ]
                    }
                )
            if '"AnalysisResponse"' in prompt:
                for cid in ("clip_0001", "clip_0002", "clip_0003"):
                    if f'"{cid}"' in prompt:
                        return json.dumps(
                            {
                                "summary": f"分析 {cid}",
                                "visual_description": "实验装置操作",
                                "topics": ["操作"],
                                "key_frame_ids": [f"{cid}_frame_002"],
                            }
                        )
            return json.dumps(
                {
                    "title": "含无旁白操作的成片",
                    "scenes": [
                        {
                            "id": "scene_001",
                            "narration": "准备器材。",
                            "visual_description": "准备",
                            "animation_description": "淡入",
                            "asset_ids": ["clip_0001_frame_002"],
                            "primary_asset_id": "clip_0001_frame_002",
                            "source_clip_ids": ["clip_0001"],
                            "duration_s": 2,
                            "layout": "split",
                            "animation": "fade",
                            "narration_audio_id": None,
                        },
                        {
                            "id": "scene_002",
                            "narration": "无旁白组装滑车。",
                            "visual_description": "实操",
                            "animation_description": "淡入",
                            "asset_ids": ["clip_0002_frame_002"],
                            "primary_asset_id": "clip_0002_frame_002",
                            "source_clip_ids": ["clip_0002"],
                            "duration_s": 2,
                            "layout": "split",
                            "animation": "fade",
                            "narration_audio_id": None,
                        },
                        {
                            "id": "scene_003",
                            "narration": "记录实验结论。",
                            "visual_description": "结论",
                            "animation_description": "淡入",
                            "asset_ids": ["clip_0003_frame_002"],
                            "primary_asset_id": "clip_0003_frame_002",
                            "source_clip_ids": ["clip_0003"],
                            "duration_s": 2,
                            "layout": "split",
                            "animation": "fade",
                            "narration_audio_id": None,
                        },
                    ],
                }
            )

    config = PipelineConfig(
        frames_per_clip=3,
        clip_padding_seconds=0.0,
        detect_silent_gaps=True,
        min_silent_gap_seconds=6.0,
        silent_gap_change_threshold=5.0,
    )
    board = run_pipeline(
        video,
        tmp_path / "out",
        6,
        config,
        transcript_path=transcript,
        client_factory=GapAwareAnswers,
        provenance="fixture",
    )
    assert len(board.clips) == 3
    middle = board.clips[1]
    assert middle.sentence_ids == []
    assert middle.transcript == "（无旁白画面操作）"
    assert 1.5 <= middle.start_s and middle.end_s <= 8.5


def test_find_and_merge_silent_gaps_preserve_chronological_order():
    clips = [
        Clip(
            id="clip_0001",
            source_id="src",
            start_s=0.0,
            end_s=20.0,
            sentence_ids=["s1"],
            transcript="前半段",
            reason="关键",
            importance=0.9,
            video_path="clips/clip_0001.mp4",
        ),
        Clip(
            id="clip_0002",
            source_id="src",
            start_s=32.0,
            end_s=50.0,
            sentence_ids=["s2"],
            transcript="后半段",
            reason="关键",
            importance=0.9,
            video_path="clips/clip_0002.mp4",
        ),
    ]
    gaps = find_silent_gaps(clips, total_duration_s=55.0, min_gap_s=6.0)
    assert gaps == [(20.0, 32.0)]
    merged = merge_visual_gap_clips(clips, [(20.0, 32.0, 18.5)], "src")
    assert [c.id for c in merged] == ["clip_0001", "clip_0002", "clip_0003"]
    assert merged[1].start_s == 20.0 and merged[1].end_s == 32.0
    assert merged[1].sentence_ids == []


def test_chronology_validation_rejects_inverted_steps_and_reorders_cleanly():
    clips = [
        Clip(
            id="clip_0004",
            source_id="src",
            start_s=34.0,
            end_s=45.0,
            sentence_ids=["s4"],
            transcript="校正轨道水平",
            reason="准备",
            importance=0.9,
            video_path="clips/clip_0004.mp4",
        ),
        Clip(
            id="clip_0006",
            source_id="src",
            start_s=56.0,
            end_s=70.0,
            sentence_ids=["s6"],
            transcript="细线跨过滑轮",
            reason="组装",
            importance=0.9,
            video_path="clips/clip_0006.mp4",
        ),
    ]
    assets = [
        Asset(
            id="f4",
            type="image",
            path="frames/clip_0004/frame_001.jpg",
            source_id="src",
            source_clip_id="clip_0004",
            source_start_s=38.0,
        ),
        Asset(
            id="f6",
            type="image",
            path="frames/clip_0006/frame_001.jpg",
            source_id="src",
            source_clip_id="clip_0006",
            source_start_s=60.0,
        ),
    ]
    inverted = [
        Scene(
            id="scene_0001",
            narration="组装滑轮。",
            visual_description="组装",
            animation_description="淡入",
            asset_ids=["f6"],
            primary_asset_id="f6",
            source_clip_ids=["clip_0006"],
            duration_s=5.0,
            start_frame=0,
            duration_frames=150,
        ),
        Scene(
            id="scene_0002",
            narration="校正轨道水平。",
            visual_description="调平",
            animation_description="淡入",
            asset_ids=["f4"],
            primary_asset_id="f4",
            source_clip_ids=["clip_0004"],
            duration_s=5.0,
            start_frame=150,
            duration_frames=150,
        ),
    ]
    with pytest.raises(ValueError, match="分镜步骤顺序倒置"):
        validate_scene_chronology(inverted, clips, assets)
    fixed = reorder_scenes_chronologically(inverted, clips, assets, fps=30)
    validate_scene_chronology(fixed, clips, assets)
    assert [s.primary_asset_id for s in fixed] == ["f4", "f6"]
    assert [s.start_frame for s in fixed] == [0, 150]


def test_detail_verification_triggers_and_corrects_numeric_and_axis_errors(inputs, tmp_path):
    video, transcript, config = inputs
    calls = []

    class VerifyingAnswers(Answers):
        def generate(self, prompt, images=()):
            if '"AnalysisResponse"' in prompt:
                calls.append("analysis")
                return json.dumps(
                    {
                        "summary": "电子秤显示 39.38 克，图表纵轴为力（N）。",
                        "visual_description": "电子秤称量画面与关系图。",
                        "topics": ["称量", "关系图"],
                        "key_frame_ids": ["clip_0001_frame_002"],
                    }
                )
            if '"DetailVerificationResponse"' in prompt:
                calls.append("verify")
                return json.dumps(
                    {
                        "readings": ["393.8 g"],
                        "axes": ["横轴：时间(秒)", "纵轴：速度(m/s)"],
                        "variables": ["控制变量：外力 F 固定"],
                        "corrections": [
                            "电子秤小数点修正：39.38 克 → 393.8 g",
                            "纵轴修正：力（N） → 速度(m/s)",
                        ],
                        "corrected_summary": "电子秤读数为 393.8 g，软件显示速度(m/s)-时间(秒)关系图。",
                        "corrected_visual_description": "电子秤屏幕显示 393.8 g，图表纵轴为速度(m/s)。",
                    }
                )
            return super().generate(prompt, images)

    assert needs_detail_verification(None, "电子秤读数 39.38 克", "画面") is True
    assert needs_detail_verification(None, "介绍课程目标", "老师讲话") is False

    out = tmp_path / "verified_run"
    run_pipeline(
        video,
        out,
        2,
        config,
        transcript_path=transcript,
        client_factory=VerifyingAnswers,
        provenance="fixture",
    )
    assert calls == ["analysis", "verify"]
    saved = json.loads((out / "analyses.json").read_text(encoding="utf-8"))
    assert "393.8 g" in saved[0]["summary"]
    assert saved[0]["verified_details"]["readings"] == ["393.8 g"]
    assert "纵轴：速度(m/s)" in saved[0]["verified_details"]["axes"]


def test_normalize_spoken_text_converts_formulas_and_units():
    assert (
        normalize_spoken_text("系统总质量公式：M = m1 + m2 + 4.5g")
        == "系统总质量公式：M等于m一加m二加4.5克"
    )
    assert (
        normalize_spoken_text("记录 v-t 曲线，称得 393.8g，速度 1.2 m/s")
        == "记录 速度与时间 曲线，称得 393.8克，速度 1.2米每秒"
    )


def test_chronology_allows_same_clip_keyframe_followed_by_full_clip_video():
    clips = [
        Clip(
            id="clip_0001",
            source_id="src",
            start_s=0.0,
            end_s=24.0,
            sentence_ids=["s1"],
            transcript="演示",
            reason="关键",
            importance=0.9,
            video_path="clips/clip_0001.mp4",
        )
    ]
    assets = [
        Asset(
            id="clip_0001_frame_002",
            type="image",
            path="frames/clip_0001/frame_002.jpg",
            source_id="src",
            source_clip_id="clip_0001",
            source_start_s=7.2,
        ),
        Asset(
            id="clip_0001_video",
            type="video",
            path="clips/clip_0001.mp4",
            source_id="src",
            source_clip_id="clip_0001",
            source_start_s=0.0,
            source_end_s=24.0,
            duration_s=24.0,
        ),
    ]
    scenes = [
        Scene(
            id="scene_001",
            narration="第一步。",
            visual_description="图",
            animation_description="淡入",
            asset_ids=["clip_0001_frame_002"],
            primary_asset_id="clip_0001_frame_002",
            source_clip_ids=["clip_0001"],
            duration_s=6.0,
            start_frame=0,
            duration_frames=180,
        ),
        Scene(
            id="scene_002",
            narration="第二步。",
            visual_description="片",
            animation_description="淡入",
            asset_ids=["clip_0001_video"],
            primary_asset_id="clip_0001_video",
            source_clip_ids=["clip_0001"],
            duration_s=6.0,
            start_frame=180,
            duration_frames=180,
        ),
    ]
    validate_scene_chronology(scenes, clips, assets)
