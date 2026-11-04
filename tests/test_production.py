import subprocess

import pytest

from videoremake.media import media_info
from videoremake.production import narration_speed, prepare_narration_audio, timed_captions


def test_captions_follow_audio_speed_and_lead_in_without_losing_punctuation():
    words = [
        {"offset": 0, "duration": 5_000_000, "text": "调平"},
        {"offset": 5_000_000, "duration": 5_000_000, "text": "轨道"},
        {"offset": 12_000_000, "duration": 6_000_000, "text": "安装"},
        {"offset": 18_000_000, "duration": 6_000_000, "text": "滑轮"},
    ]
    result = timed_captions(
        words, "调平轨道，安装滑轮。", fps=30, speed=1.2, lead_s=0.4, scene_frames=90
    )
    assert result == [
        {"start_frame": 12, "end_frame": 40, "text": "调平轨道，"},
        {"start_frame": 42, "end_frame": 75, "text": "安装滑轮。"},
    ]


def test_mismatching_or_cut_off_speech_cannot_silently_be_captioned():
    with pytest.raises(ValueError, match="文本"):
        timed_captions(
            [{"offset": 0, "duration": 1_000_000, "text": "错误"}], "正确。", 30, 1, 0, 60
        )
    with pytest.raises(ValueError, match="超出"):
        timed_captions(
            [{"offset": 0, "duration": 30_000_000, "text": "轨道"}], "轨道。", 30, 1, 0, 60
        )


def test_normalized_narration_has_exact_samples_after_resampling_and_padding(tmp_path):
    source, output = tmp_path / "tts.mp3", tmp_path / "narration.wav"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=24000",
            "-t",
            "2.3",
            "-c:a",
            "libmp3lame",
            str(source),
        ],
        check=True,
    )
    prepare_narration_audio(source, output, speed=0.9, duration_s=3.2, lead_s=0.35)
    stream = media_info(output)["streams"][0]
    assert stream["sample_rate"] == "48000"
    assert int(stream["duration_ts"]) == 153600


def test_pacing_uses_short_padding_instead_of_slowing_below_natural_limit():
    assert narration_speed(12.264, 16) == 0.8
    with pytest.raises(ValueError, match="节奏"):
        narration_speed(5, 16)
    with pytest.raises(ValueError, match="节奏"):
        narration_speed(25, 16)
