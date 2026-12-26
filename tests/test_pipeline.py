import json

import pytest

from tests.helpers import Answers
from videoremake.media import probe_video
from videoremake.models import Storyboard
from videoremake.pipeline import run_pipeline


def test_unselected_sentence_does_not_trigger_visual_recovery(inputs, tmp_path, monkeypatch):
    video, transcript, config = inputs
    data = json.loads(transcript.read_text())
    data["sentences"].append(
        {"id": "s000003", "start_s": 3, "end_s": 4, "text": "未被选中的讲解。"}
    )
    transcript.write_text(json.dumps(data))
    config.min_silent_gap_seconds = 1
    monkeypatch.setattr(
        "videoremake.pipeline.measure_span_visual_change",
        lambda *_: pytest.fail("不应扫描有讲解的空档"),
    )
    board = run_pipeline(
        video,
        tmp_path / "run",
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    assert len(board.clips) == 1


def test_pipeline_produces_real_media_grounded_storyboard_and_resume(inputs, tmp_path):
    video, transcript, config = inputs
    root = tmp_path / "run"
    board = run_pipeline(
        video,
        root,
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    assert board.provenance == "fixture" and board.actual_duration_s == 2
    assert sum(s.duration_frames for s in board.scenes) == 60
    assert board.assets[1].source_start_s == 1.5
    for name in [
        "transcript.json",
        "transcript.srt",
        "clips.json",
        "analyses.json",
        "storyboard.json",
        "script.md",
    ]:
        assert (root / name).is_file()
    before = (root / "storyboard.json").stat().st_mtime_ns

    def fail_if_model_called(config):
        raise AssertionError("completed stages should resume without inference")

    resumed = run_pipeline(
        video,
        root,
        2,
        config,
        transcript_path=transcript,
        resume=True,
        client_factory=fail_if_model_called,
        provenance="fixture",
    )
    assert resumed == board
    assert (root / "storyboard.json").stat().st_mtime_ns == before


def test_changed_inputs_or_config_cannot_reuse_prior_run(inputs, tmp_path):
    video, transcript, config = inputs
    root = tmp_path / "run"
    run_pipeline(
        video,
        root,
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    with pytest.raises(ValueError, match="指纹|fingerprint"):
        run_pipeline(
            video,
            root,
            3,
            config,
            transcript_path=transcript,
            resume=True,
            client_factory=Answers,
            provenance="fixture",
        )


def test_unknown_storyboard_reference_is_rejected(inputs, tmp_path):
    video, transcript, config = inputs
    board = run_pipeline(
        video,
        tmp_path / "run",
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    data = board.model_dump()
    data["scenes"][0]["primary_asset_id"] = "imaginary"
    with pytest.raises(ValueError):
        Storyboard.model_validate(data)


def test_missing_cached_clip_is_recreated_on_resume(inputs, tmp_path):
    video, transcript, config = inputs
    root = tmp_path / "run"
    run_pipeline(
        video,
        root,
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    clip = root / "clips/clip_0001.mp4"
    clip.unlink()
    run_pipeline(
        video,
        root,
        2,
        config,
        transcript_path=transcript,
        resume=True,
        client_factory=Answers,
        provenance="fixture",
    )
    assert clip.is_file() and probe_video(clip).duration_s == pytest.approx(3, abs=0.1)


def test_resume_rejects_symlinked_output_before_overwriting_outside_file(inputs, tmp_path):
    import shutil

    video, transcript, config = inputs
    root = tmp_path / "run"
    run_pipeline(
        video,
        root,
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    outside = tmp_path / "outside"
    outside.mkdir()
    victim = outside / "clip_0001.mp4"
    victim.write_bytes(b"do not overwrite")
    shutil.rmtree(root / "clips")
    (root / "clips").symlink_to(outside, target_is_directory=True)
    with pytest.raises(ValueError):
        run_pipeline(
            video,
            root,
            2,
            config,
            transcript_path=transcript,
            resume=True,
            client_factory=Answers,
            provenance="fixture",
        )
    assert victim.read_bytes() == b"do not overwrite"


def test_state_file_reports_active_stage_while_model_is_generating(inputs, tmp_path):
    video, transcript, config = inputs
    root = tmp_path / "run"

    class StageAwareAnswers(Answers):
        def generate(self, prompt, images=()):
            state = json.loads((root / "state.json").read_text())
            expected = (
                "selection"
                if '"SelectionResponse"' in prompt
                else "analysis:clip_0001"
                if '"AnalysisResponse"' in prompt
                else "storyboard"
            )
            assert state["active_stage"] == expected
            return super().generate(prompt, images)

    run_pipeline(
        video,
        root,
        2,
        config,
        transcript_path=transcript,
        client_factory=StageAwareAnswers,
        provenance="fixture",
    )


def test_storyboard_repair_identifies_the_scene_and_missing_primary_reference(inputs, tmp_path):
    video, transcript, config = inputs

    class RepairAnswers(Answers):
        def __init__(self, config):
            super().__init__(config)
            self.story_attempt = 0

        def generate(self, prompt, images=()):
            answer = super().generate(prompt, images)
            if '"StoryboardDraft"' in prompt:
                self.story_attempt += 1
                if self.story_attempt == 1:
                    data = json.loads(answer)
                    data["scenes"][0]["asset_ids"] = ["clip_0001_video"]
                    return json.dumps(data)
                assert (
                    "scene_001 的 primary_asset_id=clip_0001_frame_002 未包含在 asset_ids" in prompt
                )
            return answer

    board = run_pipeline(
        video,
        tmp_path / "run",
        2,
        config,
        transcript_path=transcript,
        client_factory=RepairAnswers,
        provenance="fixture",
    )
    assert board.scenes[0].primary_asset_id in board.scenes[0].asset_ids
