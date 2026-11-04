import argparse
from pathlib import Path

from videoremake.config import load_config
from videoremake.io import atomic_json
from videoremake.providers import resolve_model

parser = argparse.ArgumentParser(
    description="Download model weights from ModelScope without using a GPU"
)
parser.add_argument("--config", type=Path, default=Path("configs/lab-gpu.yaml"))
args = parser.parse_args()
config = load_config(args.config)
resolved = {}
for role, model in [("language", config.language), ("vision", config.vision)]:
    if model.backend == "transformers":
        print(f"Resolving {role}: {model.model}", flush=True)
        resolved[role] = {"model": model.model, "path": str(resolve_model(model))}
atomic_json(Path("models/resolved.json"), resolved)
print("Model weights are ready; GPU inference has not been started.")
