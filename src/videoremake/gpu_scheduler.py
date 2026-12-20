"""Whole-GPU scheduling matching lab-gpu's shared workspace policy."""

import argparse
import csv
import os
import subprocess
import time
from pathlib import Path

from .io import atomic_json


class IdleTracker:
    def __init__(self, grace_seconds=120):
        self.grace_seconds = grace_seconds
        self.since = {}

    def observe(self, idle: dict, now: float) -> list:
        self.since = {gpu: start for gpu, start in self.since.items() if idle.get(gpu, False)}
        for gpu, free in idle.items():
            if free:
                self.since.setdefault(gpu, now)
        return sorted(gpu for gpu, start in self.since.items() if now - start >= self.grace_seconds)


def snapshot() -> dict[str, bool]:
    command = [
        "nvidia-smi",
        "--query-gpu=index,uuid,memory.used,utilization.gpu",
        "--format=csv,noheader,nounits",
    ]
    output = subprocess.check_output(command, text=True, timeout=15)
    processes = subprocess.check_output(
        ["nvidia-smi", "--query-compute-apps=gpu_uuid", "--format=csv,noheader"],
        text=True,
        timeout=15,
    )
    occupied = {line.strip() for line in processes.splitlines() if line.strip()}
    return {
        uuid.strip(): uuid.strip() not in occupied
        and float(memory) < 1024
        and float(utilization) <= 5
        for index, uuid, memory, utilization in csv.reader(
            output.splitlines(), skipinitialspace=True
        )
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description="等待整卡空闲及 120 秒宽限期后运行任务")
    parser.add_argument("--poll-seconds", type=float, default=120)
    parser.add_argument("--grace-seconds", type=float, default=120)
    parser.add_argument("--timeout-seconds", type=float, default=7200)
    parser.add_argument("--status", type=Path, default=Path("runs/gpu-queue.json"))
    parser.add_argument("--lock-dir", type=Path, default=Path("/tmp/video-remake-gpu-locks"))
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args(argv)
    command = args.command[1:] if args.command and args.command[0] == "--" else args.command
    if not command or args.poll_seconds < 120 or args.grace_seconds < 120:
        parser.error("需要执行命令，且 lab-gpu 的轮询和空闲宽限期均不得少于 120 秒")
    if os.name == "nt":
        parser.error("请在 Linux GPU 环境运行 GPU 调度器")
    import fcntl

    tracker = IdleTracker(args.grace_seconds)
    started = time.monotonic()
    args.lock_dir.mkdir(parents=True, exist_ok=True)
    while time.monotonic() - started < args.timeout_seconds:
        observed = snapshot()
        now = time.monotonic()
        candidates = tracker.observe(observed, now)
        atomic_json(
            args.status,
            {
                "status": "waiting_for_idle_gpu",
                "idle": observed,
                "waited_seconds": round(now - started),
                "poll_seconds": args.poll_seconds,
            },
        )
        for gpu in candidates:
            with (args.lock_dir / f"gpu-{gpu}.lock").open("a+") as lock:
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    tracker.since.pop(gpu, None)
                    continue
                if not snapshot().get(gpu, False):
                    tracker.since.pop(gpu, None)
                    continue
                env = {
                    **os.environ,
                    "CUDA_VISIBLE_DEVICES": str(gpu),
                    "TOKENIZERS_PARALLELISM": "false",
                }
                atomic_json(args.status, {"status": "running", "gpu": gpu, "command": command})
                process = subprocess.Popen(command, env=env)
                try:
                    code = process.wait()
                except BaseException:
                    process.terminate()
                    try:
                        process.wait(timeout=30)
                    except subprocess.TimeoutExpired:
                        process.kill()
                    atomic_json(args.status, {"status": "interrupted", "gpu": gpu})
                    raise
                atomic_json(
                    args.status,
                    {
                        "status": "complete" if code == 0 else "failed",
                        "gpu": gpu,
                        "exit_code": code,
                    },
                )
                return code
        print(f"GPU waiting: {observed}; next check in {args.poll_seconds:g}s", flush=True)
        time.sleep(args.poll_seconds)
    atomic_json(args.status, {"status": "timed_out", "waited_seconds": args.timeout_seconds})
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
