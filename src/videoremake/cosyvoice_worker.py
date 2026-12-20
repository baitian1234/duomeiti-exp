"""Run in the separate CosyVoice Python environment."""

import json
import sys
import time

import torch
import torchaudio
from cosyvoice.cli.cosyvoice import AutoModel


def main():
    request = json.load(sys.stdin)
    torch.set_num_threads(4)
    model = AutoModel(model_dir=request["model_dir"])
    if model.sample_rate != 24000:
        raise ValueError("Expected a CosyVoice3 model with 24 kHz output")

    prompt = "You are a helpful assistant.<|endofprompt|>" + request["reference_text"]
    with torch.inference_mode():
        for job in request["jobs"]:
            started = time.monotonic()
            torch.manual_seed(2026)
            chunks = [
                result["tts_speech"].detach().cpu()
                for result in model.inference_zero_shot(
                    job["text"], prompt, request["reference"], stream=False, text_frontend=False
                )
            ]
            if not chunks:
                raise RuntimeError(f"{job['scene_id']}: no audio generated")
            audio = torch.cat(chunks, dim=-1)
            if audio.ndim != 2 or audio.shape[0] != 1 or audio.shape[1] == 0:
                raise RuntimeError(f"{job['scene_id']}: expected nonempty mono audio")
            if not torch.isfinite(audio).all() or audio.abs().max().item() <= 0.01:
                raise RuntimeError(f"{job['scene_id']}: invalid or silent audio")
            torchaudio.save(
                job["path"],
                audio,
                model.sample_rate,
                encoding="PCM_S",
                bits_per_sample=16,
                backend="soundfile",
            )
            print(
                f"[narrate] {job['scene_id']}: {audio.shape[-1] / model.sample_rate:.2f}s "
                f"({time.monotonic() - started:.1f}s synthesis)",
                flush=True,
            )


if __name__ == "__main__":
    main()
