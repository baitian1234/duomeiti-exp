import json

import pytest

from tests.helpers import Answers
from videoremake.example import rebuild_example
from videoremake.media import probe_video
from videoremake.pipeline import run_pipeline


def test_cached_example_rebuilds_real_assets_without_claiming_new_model_inference(inputs, tmp_path):
    video, transcript, config = inputs
    original = tmp_path / "cached"
    expected = run_pipeline(
        video,
        original,
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    restored = tmp_path / "restored"
    result = rebuild_example(original, video, restored)
    assert result.scenes == expected.scenes
    assert probe_video(restored / "clips/clip_0001.mp4").duration_s == pytest.approx(3, abs=0.1)
    assert all((restored / asset.path).is_file() for asset in result.assets)
    record = json.loads((restored / "rebuild.json").read_text())
    assert record["model_inference_performed"] is False
    assert not (restored / "state.json").exists()
    with pytest.raises(ValueError, match="存在"):
        rebuild_example(original, video, restored)


def test_wrong_original_video_cannot_be_attached_to_cached_model_results(inputs, tmp_path):
    video, transcript, config = inputs
    original = tmp_path / "cached"
    run_pipeline(
        video,
        original,
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    invalid = tmp_path / "wrong.mp4"
    invalid.write_bytes(b"not the original source")
    output = tmp_path / "bad"
    with pytest.raises(ValueError, match="SHA256"):
        rebuild_example(original, invalid, output)
    assert not output.exists()
