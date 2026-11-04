"""Sync project code to an explicit SSH destination without deleting remote files."""

import argparse
import json
import re
import shlex
import subprocess
from pathlib import Path, PurePosixPath

EXCLUDES = [
    "/.git/",
    "/.venv/",
    "/.cache/",
    "/.local/",
    "/.pytest_cache/",
    "/.ruff_cache/",
    "/runs/",
    "/models/",
    "/configs/local/",
    "/.env",
    "/.env.*",
    "/.superpowers/",
    "/third_party/",
    "/dist/",
    "/build/",
    "/remotion/node_modules/",
    "/remotion/out/",
    "/remotion/public/runs/",
    "__pycache__/",
    "*.egg-info/",
    ".DS_Store",
]


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True, help="Existing SSH host alias")
    parser.add_argument(
        "--remote-dir", required=True, help="Absolute project directory on the server"
    )
    parser.add_argument("--dry-run", action="store_true", help="Print commands without connecting")
    return parser.parse_args(argv)


def build_commands(root: Path, host: str, remote_dir: str) -> list[list[str]]:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.@-]*", host):
        raise ValueError("Invalid SSH host alias")
    remote = PurePosixPath(remote_dir)
    if not remote.is_absolute() or ".." in remote.parts or any(c in remote_dir for c in "\n\r\0"):
        raise ValueError("Remote directory must be absolute and cannot contain traversal")
    ssh = [
        "ssh",
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=10",
        "-o",
        "UpdateHostKeys=no",
        "-o",
        "StrictHostKeyChecking=yes",
    ]
    return [
        ssh + [host, "mkdir -p -- " + shlex.quote(str(remote))],
        [
            "rsync",
            "-az",
            *[f"--exclude={item}" for item in EXCLUDES],
            "-e",
            shlex.join(ssh),
            str(root.resolve()) + "/",
            f"{host}:{shlex.quote(str(remote))}/",
        ],
    ]


def main(argv=None):
    args = parse_args(argv)
    commands = build_commands(Path(__file__).resolve().parents[1], args.host, args.remote_dir)
    if args.dry_run:
        print(json.dumps(commands, ensure_ascii=False, indent=2))
        return
    for command in commands:
        subprocess.run(command, check=True)
    print(f"Synced to {args.host}:{args.remote_dir}; remote outputs and models were preserved.")


if __name__ == "__main__":
    main()
