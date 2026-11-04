import subprocess

import pytest

from videoremake.config import PipelineConfig
from videoremake.io import atomic_json
from videoremake.media import probe_video
from videoremake.models import Sentence, Transcript


@pytest.fixture
def inputs(tmp_path):
    video = tmp_path / "source.mp4"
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
            "4",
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
            duration_s=4,
            backend="fixture",
            sentences=[
                Sentence(id="s000001", start_s=0, end_s=1.5, text="方法介绍。"),
                Sentence(id="s000002", start_s=1.5, end_s=3, text="结果说明。"),
            ],
        ),
    )
    config = PipelineConfig(frames_per_clip=3, clip_padding_seconds=0)
    return video, transcript, config
