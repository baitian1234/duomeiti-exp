"""Prepare independent review sheets or inspect an existing public manifest."""

import argparse
import json
import re
from pathlib import Path

from videoremake.annotation import annotate, read_rows, write_rows
from videoremake.io import contained_path, read_json
from videoremake.media import MediaError


def check(manifest: Path, require_reviewed: bool = False) -> list[dict]:
    records = read_json(manifest)
    if not isinstance(records, list) or not records:
        raise ValueError("来源清单必须是非空列表")
    reports = []
    ids, hashes = set(), set()
    for record in records:
        name, digest = record["id"], record["sha256"]
        if not name or not re.fullmatch("[a-f0-9]{64}", digest):
            raise ValueError("视频编号或 SHA256 无效")
        if name in ids or digest in hashes:
            raise ValueError("视频编号或原片重复")
        ids.add(name)
        hashes.add(digest)
        path = contained_path(manifest.parent, record["annotations"])
        rows = read_rows(path, f"source_{digest[:12]}", record["duration_s"])
        reviewed = sum(row.review_status == "reviewed" for row in rows)
        if require_reviewed and reviewed < len(rows):
            raise ValueError(f"{name} 仍有 {len(rows) - reviewed} 个窗口待复核")
        reports.append(
            {
                "id": name,
                "windows": len(rows),
                "cuts": sum(len(row.cuts_s.split()) for row in rows),
                "reviewed": reviewed,
                "duration_s": rows[-1].end_s,
            }
        )
    return reports


def main():
    parser = argparse.ArgumentParser(description="视频片段预标注与复核表检查")
    commands = parser.add_subparsers(dest="command", required=True)
    prepare = commands.add_parser("prepare", help="从原片生成新的预标注 CSV")
    prepare.add_argument("video", type=Path)
    prepare.add_argument("--output", type=Path, required=True)
    inspect = commands.add_parser("check", help="检查窗口覆盖、来源标识和复核字段")
    inspect.add_argument("manifest", type=Path, nargs="?", default=Path("datasets/manifest.json"))
    inspect.add_argument("--require-reviewed", action="store_true")
    args = parser.parse_args()
    try:
        if args.command == "prepare":
            if args.output.exists():
                raise ValueError(f"请使用新文件，已有 {args.output}")
            rows = annotate(args.video)
            write_rows(args.output, rows)
            print(f"{rows[0].source_id} · {len(rows)} 个窗口待复核 · {args.output}")
        else:
            print(json.dumps(check(args.manifest, args.require_reviewed), indent=2))
    except (OSError, ValueError, KeyError, MediaError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
