#!/usr/bin/env bash
set -euo pipefail

# 共享 RTX 4090 服务器低显存碎片双卡分片续跑示例脚本
# 用法：
#   CUDA_VISIBLE_DEVICES=0,1 VIDEO_REMAKE_MAX_MEMORY="0:10.5GiB,1:9.5GiB" \
#     bash scripts/run_pilot_split.example.sh runs/input/source.mp4 runs/pilot

INPUT_VIDEO="${1:?Usage: $0 <input_video.mp4> <output_dir>}"
OUTPUT_DIR="${2:?Usage: $0 <input_video.mp4> <output_dir>}"

export TMPDIR="${TMPDIR:-$PWD/.cache/tmp}"
export MODELSCOPE_CACHE="${MODELSCOPE_CACHE:-$PWD/models/modelscope}"
export HF_HOME="${HF_HOME:-$PWD/.cache/hf}"
export TORCH_HOME="${TORCH_HOME:-$PWD/.cache/torch}"
export PYTORCH_CUDA_ALLOC_CONF="${PYTORCH_CUDA_ALLOC_CONF:-expandable_segments:True}"
export VIDEO_REMAKE_NO_MEM_FRACTION="${VIDEO_REMAKE_NO_MEM_FRACTION:-1}"
export VIDEO_REMAKE_MAX_MEMORY="${VIDEO_REMAKE_MAX_MEMORY:-0:10.5GiB,1:9.5GiB}"
export TOKENIZERS_PARALLELISM=false
export NCCL_P2P_DISABLE=1

mkdir -p "$TMPDIR" "$HF_HOME" "$TORCH_HOME" .cache/cosyvoice3/narration

.venv/bin/video-remake remake "$INPUT_VIDEO" \
  --config configs/rtx4090-split.example.yaml \
  --output "$OUTPUT_DIR" \
  --target-seconds 90 \
  --reference-start 43.7 \
  --reference-end 48.78 \
  --reference-text '使轨道水平，将滑车置于轨道上方。' \
  --cosyvoice-python .venvs/cosyvoice3/bin/python \
  --cosyvoice-root third_party/CosyVoice \
  --model-dir models/Fun-CosyVoice3-0.5B-2512 \
  --cache-dir .cache/cosyvoice3/narration \
  --resume
