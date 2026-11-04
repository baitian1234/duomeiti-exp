"""Validate artifacts from a genuine model run, never accepting fixture provenance."""

import argparse
from pathlib import Path

from videoremake.io import atomic_json, read_json
from videoremake.media import probe_video
from videoremake.models import Storyboard, Transcript
from videoremake.render_package import validate_storyboard_assets

parser = argparse.ArgumentParser()
parser.add_argument("run_dir", type=Path)
parser.add_argument("--render", type=Path)
args = parser.parse_args()
board = Storyboard.model_validate(read_json(args.run_dir / "storyboard.json"))
transcript = Transcript.model_validate(read_json(args.run_dir / "transcript.json"))
if board.provenance != "model" or transcript.backend != "FunClip/FunASR-Paraformer":
    raise SystemExit(
        "Real validation requires model provenance and actual FunClip/FunASR transcription"
    )
validate_storyboard_assets(board, args.run_dir)
clips = []
for clip in board.clips:
    actual = probe_video(args.run_dir / clip.video_path)
    if abs(actual.duration_s - (clip.end_s - clip.start_s)) > 0.2:
        raise SystemExit(f"Clip duration mismatch: {clip.id}")
    clips.append(
        {
            "id": clip.id,
            "duration_s": actual.duration_s,
            "source_start_s": clip.start_s,
            "source_end_s": clip.end_s,
        }
    )
report = {
    "status": "passed",
    "provenance": board.provenance,
    "asr_backend": transcript.backend,
    "sentence_count": len(transcript.sentences),
    "clips": clips,
    "scene_count": len(board.scenes),
    "target_duration_s": board.target_duration_s,
    "actual_duration_s": board.actual_duration_s,
    "note": "Structural/media validation; not a human rating of summary quality.",
}
if args.render:
    rendered = probe_video(args.render)
    if abs(rendered.duration_s - board.actual_duration_s) > 1 / board.fps + 0.03:
        raise SystemExit("Render duration differs from storyboard")
    report["render"] = {
        "path": str(args.render),
        "duration_s": rendered.duration_s,
        "width": rendered.width,
        "height": rendered.height,
    }
atomic_json(args.run_dir / "validation.json", report)
print(report)
