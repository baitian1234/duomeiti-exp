import subprocess

import pytest
from PIL import Image

from videoremake.media import cut_clip, extract_audio, extract_frames, probe_video


@pytest.fixture
def video(tmp_path):
    path = tmp_path / "带 空格的视频.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=320x180:rate=10",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=16000",
            "-t",
            "4",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(path),
        ],
        check=True,
    )
    return path


def test_real_clipping_and_keyframes_preserve_original_timestamps(video, tmp_path):
    source = probe_video(video)
    assert source.has_audio and abs(source.duration_s - 4) < 0.1
    out = tmp_path / "片段.mp4"
    cut_clip(video, out, start_s=1, end_s=3)
    assert abs(probe_video(out).duration_s - 2) < 0.15
    frames = extract_frames(out, tmp_path, "clip_0001", source_start_s=1, count=3)
    assert len(frames) == 3
    for frame in frames:
        assert 1 < frame.source_time_s < 3
        assert frame.source_time_s == pytest.approx(1 + frame.clip_time_s, abs=0.001)
        with Image.open(tmp_path / frame.path) as image:
            assert image.width == 320


def test_audio_is_16khz_mono_and_source_cannot_be_overwritten(video, tmp_path):
    wav = tmp_path / "audio.wav"
    extract_audio(video, wav)
    import wave

    with wave.open(str(wav)) as stream:
        assert stream.getframerate() == 16000 and stream.getnchannels() == 1
    with pytest.raises(ValueError, match="原视频|source"):
        cut_clip(video, video, start_s=0, end_s=1)


def test_invalid_clip_boundaries_fail_before_ffmpeg(video, tmp_path):
    with pytest.raises(ValueError):
        cut_clip(video, tmp_path / "bad.mp4", start_s=3, end_s=2)
