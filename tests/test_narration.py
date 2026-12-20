import math
import struct
import subprocess
import sys
import wave
from functools import partial

import pytest

from tests.helpers import Answers
from videoremake.cli import main
from videoremake.io import atomic_json, read_json, sha256_file
from videoremake.media import probe_video
from videoremake.pipeline import run_pipeline


@pytest.fixture
def spoken_inputs(inputs, tmp_path):
    video, transcript, config = inputs
    video_with_audio = tmp_path / "with-audio.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(video),
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=24000",
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-c:v",
            "copy",
            "-shortest",
            str(video_with_audio),
        ],
        check=True,
    )
    video = video_with_audio
    input_transcript = read_json(transcript)
    input_transcript["source_id"] = probe_video(video).id
    atomic_json(transcript, input_transcript)
    return video, transcript, config


def test_narrate_packages_synchronized_audio(spoken_inputs, tmp_path, monkeypatch):
    video, transcript, config = spoken_inputs
    original = tmp_path / "original"
    board = run_pipeline(
        video,
        original,
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    original_digest = sha256_file(original / "storyboard.json")
    settings = tmp_path / "texts.json"
    atomic_json(settings, {board.scenes[0].id: {"narration": "一点六", "spoken": "一點六。"}})
    worker_calls = []

    def synthesize(jobs, reference, reference_text, python, cosyvoice_root, model_dir):
        worker_calls.extend(job["text"] for job in jobs)
        assert reference.is_file()
        assert reference_text == "参考文字"
        pcm = b"".join(struct.pack("<h", int(5000 * math.sin(index / 8))) for index in range(12000))
        for job in jobs:
            with wave.open(job["path"], "wb") as stream:
                stream.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
                stream.writeframes(pcm)

    monkeypatch.setattr("videoremake.narration.synthesize", synthesize)
    output = tmp_path / "output"
    options = [
        str(original / "storyboard.json"),
        "--video",
        str(video),
        "--output",
        str(output),
        "--reference-start",
        "0.0",
        "--reference-end",
        "1.0",
        "--reference-text",
        "参考文字",
        "--texts",
        str(settings),
        "--cosyvoice-python",
        "/unused",
        "--cosyvoice-root",
        str(tmp_path),
        "--model-dir",
        str(tmp_path),
        "--cache-dir",
        str(tmp_path / "cache"),
    ]
    assert main(["narrate", *options]) == 0
    assert main(["validate", str(output / "storyboard.json")]) == 0
    updated = read_json(output / "storyboard.json")
    scene = updated["scenes"][0]
    audio = next(asset for asset in updated["assets"] if asset["id"] == scene["narration_audio_id"])
    with wave.open(str(output / audio["path"]), "rb") as stream:
        assert stream.getnframes() == round(scene["duration_frames"] * 24000 / updated["fps"])
        speech = stream.readframes(stream.getnframes())
        assert any(speech[:24000])
        assert not any(speech[24000:])
    assert scene["narration"] == "一点六"
    assert worker_calls == ["一點六。"]
    assert sha256_file(original / "storyboard.json") == original_digest
    options[options.index("--output") + 1] = str(tmp_path / "second-output")
    assert main(["narrate", *options]) == 0
    assert worker_calls == ["一點六。"]


def test_remake_resumes_from_visual_results_after_voice_failure(
    spoken_inputs, tmp_path, monkeypatch
):
    video, transcript, config = spoken_inputs
    config_file = tmp_path / "config.yaml"
    atomic_json(config_file, config)
    output = tmp_path / "remake"
    monkeypatch.setattr(
        "videoremake.cli.run_pipeline", partial(run_pipeline, client_factory=Answers)
    )

    def failed_voice(*args):
        raise RuntimeError("CosyVoice unavailable")

    monkeypatch.setattr("videoremake.narration.synthesize", failed_voice)
    options = [
        "remake",
        str(video),
        "--output",
        str(output),
        "--target-seconds",
        "2",
        "--config",
        str(config_file),
        "--transcript",
        str(transcript),
        "--reference-start",
        "0",
        "--reference-end",
        "1",
        "--reference-text",
        "参考文字",
        "--cosyvoice-python",
        sys.executable,
        "--cosyvoice-root",
        str(tmp_path),
        "--model-dir",
        str(tmp_path),
        "--cache-dir",
        str(tmp_path / "cache"),
    ]
    assert main(options) == 1
    assert (output / "visual/analyses.json").is_file()
    assert not (output / "narrated").exists()

    def fail_if_model_called(config):
        raise AssertionError("verified visual results must be reused")

    def voice(jobs, reference, reference_text, python, cosyvoice_root, model_dir):
        for job in jobs:
            with wave.open(job["path"], "wb") as stream:
                stream.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
                stream.writeframes(b"\x01\x00" * 12000)

    monkeypatch.setattr(
        "videoremake.cli.run_pipeline", partial(run_pipeline, client_factory=fail_if_model_called)
    )
    monkeypatch.setattr("videoremake.narration.synthesize", voice)
    assert main([*options, "--resume"]) == 0
    board = output / "narrated/storyboard.json"
    assert main(["validate", str(board)]) == 0
    scene = read_json(board)["scenes"][0]
    assert scene["primary_asset_id"] == "clip_0001_frame_002"
    assert scene["narration"] == "这是演示。"
    assert scene["narration_audio_id"] == "narration_0001"
    assert (output / "narrated/narration/narration_0001.wav").is_file()
    assert main([*options, "--resume"]) == 1


@pytest.mark.parametrize(
    ("source_has_audio", "end", "cache", "error"),
    [
        (True, "5", "cache", "超出原视频"),
        (False, "1", "cache", "没有音轨"),
        (True, "1", "remake/narrated/cache", "缓存目录"),
    ],
)
def test_remake_rejects_invalid_narration_inputs_before_creating_visual_run(
    spoken_inputs, inputs, tmp_path, capsys, source_has_audio, end, cache, error
):
    video = spoken_inputs[0] if source_has_audio else inputs[0]
    output = tmp_path / "remake"
    assert (
        main(
            [
                "remake",
                str(video),
                "--output",
                str(output),
                "--target-seconds",
                "2",
                "--reference-start",
                "0",
                "--reference-end",
                end,
                "--reference-text",
                "参考文字",
                "--cosyvoice-python",
                sys.executable,
                "--cosyvoice-root",
                str(tmp_path),
                "--model-dir",
                str(tmp_path),
                "--cache-dir",
                str(tmp_path / cache),
            ]
        )
        == 1
    )
    assert error in capsys.readouterr().err
    assert not output.exists()


def test_voice_worker_receives_chinese_text_under_non_utf8_locale(tmp_path, monkeypatch):
    from videoremake.narration import synthesize

    worker = tmp_path / "worker.py"
    worker.write_text(
        "import json, sys\n"
        "from pathlib import Path\n"
        "request = json.load(sys.stdin)\n"
        "Path(request['jobs'][0]['path']).write_text(request['reference_text'], encoding='utf-8')\n",
        encoding="utf-8",
    )
    monkeypatch.setattr("videoremake.narration.WORKER", worker)
    monkeypatch.setenv("PYTHONIOENCODING", "gbk")
    received = tmp_path / "原讲者.txt"
    synthesize(
        [{"path": str(received)}],
        tmp_path / "reference.wav",
        "原片講者的口音。",
        sys.executable,
        tmp_path,
        tmp_path,
    )
    assert received.read_text(encoding="utf-8") == "原片講者的口音。"


def test_retiming_preserves_room_for_the_displayed_line():
    from videoremake.narration import align_frames
    from videoremake.timeline import validate_speech_budget

    draft = [
        {"duration_frames": 30, "narration": "短句"},
        {"duration_frames": 65, "narration": "这句字幕需要多留时间"},
        {"duration_frames": 60, "narration": "短句"},
    ]
    frames = align_frames(draft, [36000, 12000, 12000], 30)
    assert sum(frames) == 155
    assert frames[0] >= 49
    for scene, duration in zip(draft, frames):
        validate_speech_budget(scene["narration"], duration / 30)
