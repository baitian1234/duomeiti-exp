"""Restore the documented Newton example from cached model records and source video."""

import argparse
from pathlib import Path

from videoremake.example import download_example_source, rebuild_example
from videoremake.io import read_json


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", type=Path, default=Path("runs/nycu-newton-input/source.mp4"))
    parser.add_argument("--output", type=Path, default=Path("runs/nycu-newton-90s"))
    parser.add_argument(
        "--download", action="store_true", help="Download the public source and verify its SHA256"
    )
    args = parser.parse_args()
    example = Path(__file__).resolve().parents[1] / "examples/nycu-newton"
    if args.download:
        download_example_source(read_json(example / "source.json"), args.video)
    board = rebuild_example(example / "model-output", args.video, args.output)
    print(
        f"Restored {len(board.scenes)} cached scenes to {args.output}; no model inference performed."
    )


if __name__ == "__main__":
    main()
