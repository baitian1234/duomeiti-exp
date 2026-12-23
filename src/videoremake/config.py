from pathlib import Path

import yaml
from pydantic import Field

from .models import Record


class ModelConfig(Record):
    backend: str = "transformers"
    model: str = "Qwen/Qwen3-VL-8B-Instruct"
    model_path: str | None = None
    cache_dir: str = "models"
    device: str = "cuda:0"
    cuda_memory_limit_gib: float | None = Field(default=None, gt=2)
    base_url: str = "http://127.0.0.1:8000/v1"
    api_key_env: str = "VIDEO_REMAKE_API_KEY"
    max_new_tokens: int = Field(default=4096, ge=128, le=32768)
    max_context_chars: int = Field(default=48000, ge=1000)
    max_pixels: int = Field(default=262144, ge=4096)
    retries: int = Field(default=2, ge=0, le=5)
    timeout_s: float = Field(default=240, gt=0)


class ASRConfig(Record):
    funclip_path: str = "third_party/FunClip"
    language: str = "zh"
    device: str = "cpu"
    chunk_seconds: float = Field(default=300, ge=5, le=1800)
    cache_dir: str = "models/modelscope"


class PipelineConfig(Record):
    asr: ASRConfig = Field(default_factory=ASRConfig)
    language: ModelConfig = Field(default_factory=ModelConfig)
    vision: ModelConfig = Field(default_factory=ModelConfig)
    fps: int = Field(default=30, ge=1, le=120)
    width: int = Field(default=1920, gt=0)
    height: int = Field(default=1080, gt=0)
    selection_multiplier: float = Field(default=3, ge=1, le=20)
    selection_batch_chars: int = Field(default=10000, ge=500)
    max_clip_seconds: float = Field(default=45, ge=1, le=120)
    clip_padding_seconds: float = Field(default=0.15, ge=0, le=3)
    frames_per_clip: int = Field(default=5, ge=2, le=16)
    detect_silent_gaps: bool = True
    min_silent_gap_seconds: float = Field(default=6.0, ge=1.0, le=120.0)
    silent_gap_change_threshold: float = Field(default=8.0, ge=0.0, le=255.0)
    max_silent_gap_clips: int = Field(default=6, ge=0, le=50)
    enforce_chronological_order: bool = True
    chronology_tolerance_seconds: float = Field(default=1.0, ge=0.0, le=30.0)
    verify_numeric_and_axes: bool = True
    verify_max_pixels: int = Field(default=786432, ge=4096)


def load_config(path: Path | None) -> PipelineConfig:
    if path is None:
        return PipelineConfig()
    return PipelineConfig.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")) or {})
