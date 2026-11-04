"""One-off explicitly authorized shared-GPU validation with a process VRAM guard.

Routine use still goes through videoremake.gpu_scheduler (whole-card idle policy).
"""

import argparse
import csv
import fcntl
import os
import signal
import subprocess
import threading
import time
from pathlib import Path

from videoremake.config import load_config
from videoremake.io import atomic_json
from videoremake.pipeline import run_pipeline

parser = argparse.ArgumentParser()
parser.add_argument("--gpu-uuid", required=True)
parser.add_argument("--memory-limit-gib", type=float, default=28)
parser.add_argument("--authorized-shared-run", action="store_true")
parser.add_argument("--config", type=Path, default=Path("configs/lab-gpu.yaml"))
parser.add_argument("--video", type=Path, required=True)
parser.add_argument(
    "--transcript", type=Path, help="Optional existing transcript; otherwise run fresh ASR"
)
parser.add_argument(
    "--fresh-asr", action="store_true", help="从原始视频重新执行 FunClip/FunASR，验证单次完整流水线"
)
parser.add_argument("--output", type=Path, required=True)
parser.add_argument("--target-seconds", type=float, required=True)
args = parser.parse_args()
if (
    not args.authorized_shared_run
    or os.environ.get("CUDA_VISIBLE_DEVICES") != args.gpu_uuid
    or not args.gpu_uuid.startswith("GPU-")
):
    parser.error(
        "Requires explicit shared-run authorization and CUDA_VISIBLE_DEVICES bound to the exact GPU UUID"
    )
config = load_config(args.config)
for model in [config.language, config.vision]:
    model.device = "cuda:0"
    model.cuda_memory_limit_gib = args.memory_limit_gib
pid = os.getpid()
done = threading.Event()
report = {
    "pid": pid,
    "gpu_uuid": args.gpu_uuid,
    "limit_gib": args.memory_limit_gib,
    "peak_process_mib": 0,
    "limit_exceeded": False,
    "authorization": "caller explicitly authorized this shared GPU run",
}


def monitor():
    while not done.is_set():
        try:
            raw = subprocess.check_output(
                [
                    "nvidia-smi",
                    "--query-compute-apps=pid,gpu_uuid,used_memory",
                    "--format=csv,noheader,nounits",
                ],
                text=True,
                timeout=10,
            )
            for process, uuid, memory in csv.reader(raw.splitlines(), skipinitialspace=True):
                if int(process) == pid and uuid.strip() == args.gpu_uuid:
                    used = float(memory)
                    report["peak_process_mib"] = max(report["peak_process_mib"], used)
                    if used > args.memory_limit_gib * 1024:
                        report["limit_exceeded"] = True
                        os.kill(pid, signal.SIGINT)
                        return
        except (subprocess.SubprocessError, ValueError):
            pass
        done.wait(1)


lock_dir = Path("/tmp/video-remake-gpu-locks")
lock_dir.mkdir(exist_ok=True)
with (lock_dir / f"gpu-{args.gpu_uuid}.lock").open("a+") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    worker = threading.Thread(target=monitor, daemon=True)
    worker.start()
    started = time.monotonic()
    try:
        board = run_pipeline(
            args.video,
            args.output,
            args.target_seconds,
            config,
            transcript_path=None if args.fresh_asr else args.transcript,
            resume=True,
        )
        report.update(status="complete", scene_count=len(board.scenes))
    except BaseException as exc:
        report.update(status="failed", error=f"{type(exc).__name__}: {exc}")
        raise
    finally:
        done.set()
        worker.join(timeout=12)
        report["elapsed_seconds"] = round(time.monotonic() - started, 3)
        atomic_json(args.output.parent / f"{args.output.name}-resources.json", report)
        print(report, flush=True)
