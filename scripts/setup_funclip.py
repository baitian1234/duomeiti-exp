"""Fetch the exact upstream implementation used by the FunClip adapter."""

import json
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
lock = json.loads((root / "third_party.lock.json").read_text())["FunClip"]
destination = root / lock["path"]
if not destination.exists():
    destination.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "git",
            "clone",
            "--filter=blob:none",
            "--no-checkout",
            lock["repository"],
            str(destination),
        ],
        check=True,
    )
    subprocess.run(["git", "-C", str(destination), "checkout", lock["commit"]], check=True)
head = subprocess.check_output(
    ["git", "-C", str(destination), "rev-parse", "HEAD"], text=True
).strip()
if head != lock["commit"]:
    raise SystemExit(
        f"Existing FunClip is at {head}, expected {lock['commit']}; preserving it. Use a separate checkout."
    )
print(f"FunClip verified: {destination} @ {head}")
