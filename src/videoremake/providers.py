from __future__ import annotations

import base64
import gc
import json
import mimetypes
import os
import re
from pathlib import Path

import httpx
from pydantic import BaseModel, ValidationError

from .config import ModelConfig


class ModelOutputError(RuntimeError):
    pass


def memory_limit_fraction(limit_gib: float, total_bytes: int) -> float:
    if not 2 < limit_gib <= total_bytes / 1024**3:
        raise ValueError("显存上限必须大于 2 GiB 且不超过设备容量")
    return (limit_gib - 2) * 1024**3 / total_bytes


def parse_json_response(text: str):
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.I)
        text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except (ValueError, TypeError) as exc:
        raise ModelOutputError(f"模型没有返回完整合法 JSON: {str(exc)[:200]}") from exc


class JSONModelClient:
    def __init__(self, config: ModelConfig):
        self.config = config

    def generate(self, prompt: str, images=()) -> str:
        raise NotImplementedError

    def request(
        self,
        response_type: type[BaseModel],
        prompt: str,
        images=(),
        validate=None,
        *,
        max_pixels: int | None = None,
    ):
        schema = json.dumps(response_type.model_json_schema(), ensure_ascii=False)
        base = (
            prompt + "\n仅输出符合以下 JSON Schema 的 JSON 对象，不要 Markdown 或解释：\n" + schema
        )
        if len(base) > self.config.max_context_chars:
            raise ModelOutputError(
                "内容超出模型上下文预算；请降低筛选预算或提高 max_context_chars，系统不会截断摘要"
            )
        request = base
        last_error = ""
        for attempt in range(self.config.retries + 1):
            print(
                f"[model:{response_type.__name__}] 第 {attempt + 1}/{self.config.retries + 1} 次生成",
                flush=True,
            )
            try:
                if max_pixels is not None and isinstance(self, TransformersModelClient):
                    raw = self.generate(request, images, max_pixels=max_pixels)
                else:
                    raw = self.generate(request, images)
                value = response_type.model_validate(parse_json_response(raw))
                if validate:
                    validate(value)
                return value
            except (ValidationError, ValueError, ModelOutputError) as exc:
                last_error = str(exc)[:1800]
                print(f"[model:{response_type.__name__}] 校验未通过: {last_error}", flush=True)
                request = base + "\n上一轮输出校验失败，请重新生成完整对象并修正：\n" + last_error
        raise ModelOutputError(f"模型输出在 {self.config.retries + 1} 次尝试后仍无效: {last_error}")

    def close(self):
        pass


class HTTPModelClient(JSONModelClient):
    def __init__(self, config: ModelConfig, transport=None):
        super().__init__(config)
        key = os.environ.get(config.api_key_env)
        self.http = httpx.Client(
            timeout=config.timeout_s,
            transport=transport,
            headers={"Authorization": f"Bearer {key}"} if key else {},
        )

    def generate(self, prompt: str, images=()) -> str:
        content = [{"type": "text", "text": prompt}]
        for path in images:
            mime = mimetypes.guess_type(str(path))[0] or "image/jpeg"
            encoded = base64.b64encode(Path(path).read_bytes()).decode()
            content.append(
                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{encoded}"}}
            )
        try:
            response = self.http.post(
                self.config.base_url.rstrip("/") + "/chat/completions",
                json={
                    "model": self.config.model,
                    "messages": [{"role": "user", "content": content}],
                    "temperature": 0,
                    "max_tokens": self.config.max_new_tokens,
                },
            )
            response.raise_for_status()
            choice = response.json()["choices"][0]
        except (httpx.HTTPError, ValueError, KeyError, IndexError) as exc:
            raise RuntimeError(
                f"模型接口请求失败 ({type(exc).__name__})；请检查服务地址、模型名和配置的密钥环境变量"
            ) from exc
        if choice.get("finish_reason") == "length":
            raise ModelOutputError("模型输出被截断，请提高 max_new_tokens 或减少单次任务量")
        return choice["message"]["content"]

    def close(self):
        self.http.close()


def resolve_model(config: ModelConfig) -> Path:
    if config.model_path:
        path = Path(config.model_path).expanduser().resolve()
        if not (path / "config.json").is_file():
            raise RuntimeError(f"模型目录缺少 config.json: {path}")
        return path
    try:
        from modelscope import snapshot_download
    except ImportError as exc:
        raise RuntimeError("请在 GPU 环境安装项目的 gpu 依赖（包括 ModelScope）") from exc
    target = Path(config.cache_dir).resolve() / config.model.replace("/", "--")
    return Path(snapshot_download(config.model, local_dir=str(target)))


def parse_max_memory(spec: str) -> dict[int | str, str]:
    max_memory: dict[int | str, str] = {}
    for item in spec.split(","):
        item = item.strip()
        if not item:
            continue
        if ":" not in item:
            raise ValueError(f"VIDEO_REMAKE_MAX_MEMORY 格式无效（应为 dev:limit）：{item}")
        key, value = item.split(":", 1)
        key = key.strip()
        value = value.strip()
        if not key or not value:
            raise ValueError(f"VIDEO_REMAKE_MAX_MEMORY 项不能为空：{item}")
        max_memory[int(key) if key.isdigit() else key] = value
    if not max_memory:
        raise ValueError("VIDEO_REMAKE_MAX_MEMORY 不能为空")
    return max_memory


class TransformersModelClient(JSONModelClient):
    def __init__(self, config: ModelConfig):
        super().__init__(config)
        self.model = None
        self.processor = None
        self.is_vision = False

    def _load(self):
        if self.model is not None:
            return
        import torch
        from transformers import (
            AutoConfig,
            AutoModelForCausalLM,
            AutoModelForImageTextToText,
            AutoProcessor,
            AutoTokenizer,
        )

        path = resolve_model(self.config)
        description = AutoConfig.from_pretrained(path, local_files_only=True)
        self.is_vision = "vl" in description.model_type.lower()
        model_class = AutoModelForImageTextToText if self.is_vision else AutoModelForCausalLM
        if self.config.device.startswith("cuda") and not torch.cuda.is_available():
            raise RuntimeError(
                "配置要求 CUDA，但当前环境没有可用 GPU；请在 lab-gpu 运行或更改 device"
            )
        if (
            self.config.device.startswith("cuda")
            and self.config.cuda_memory_limit_gib is not None
            and not os.environ.get("VIDEO_REMAKE_NO_MEM_FRACTION")
        ):
            device = torch.device(self.config.device)
            total = torch.cuda.get_device_properties(device).total_memory
            torch.cuda.set_per_process_memory_fraction(
                memory_limit_fraction(self.config.cuda_memory_limit_gib, total), device
            )
        dtype = torch.bfloat16 if self.config.device.startswith("cuda") else torch.float32
        load_kwargs = {
            "torch_dtype": dtype,
            "attn_implementation": "sdpa",
            "local_files_only": True,
        }
        max_mem_spec = os.environ.get("VIDEO_REMAKE_MAX_MEMORY", "").strip()
        if max_mem_spec:
            load_kwargs["device_map"] = "auto"
            load_kwargs["max_memory"] = parse_max_memory(max_mem_spec)
        else:
            load_kwargs["device_map"] = {"": self.config.device}
        self.model = model_class.from_pretrained(path, **load_kwargs).eval()
        self.processor = (AutoProcessor if self.is_vision else AutoTokenizer).from_pretrained(
            path, local_files_only=True
        )
        if self.is_vision and hasattr(self.processor.image_processor, "size"):
            self.processor.image_processor.size = {
                "shortest_edge": 4096,
                "longest_edge": self.config.max_pixels,
            }

    def generate(self, prompt: str, images=(), *, max_pixels: int | None = None) -> str:
        import torch
        from PIL import Image

        self._load()
        if images and not self.is_vision:
            raise ModelOutputError("当前模型不支持图片；vision 配置必须使用 Qwen-VL")
        if self.is_vision:
            pixel_budget = max_pixels or self.config.max_pixels
            if hasattr(self.processor.image_processor, "size"):
                self.processor.image_processor.size = {
                    "shortest_edge": 4096,
                    "longest_edge": pixel_budget,
                }
            content = []
            for image_index, path in enumerate(images, 1):
                with Image.open(path) as source:
                    picture = source.convert("RGB")
                    edge = int(pixel_budget**0.5)
                    picture.thumbnail((edge, edge))
                    content.append({"type": "text", "text": f"候选图片 {image_index}："})
                    content.append({"type": "image", "image": picture})
            content.append({"type": "text", "text": prompt})
            messages = [{"role": "user", "content": content}]
            inputs = self.processor.apply_chat_template(
                messages,
                tokenize=True,
                add_generation_prompt=True,
                add_vision_id=True,
                return_dict=True,
                return_tensors="pt",
            )
        else:
            messages = [{"role": "user", "content": prompt}]
            rendered = self.processor.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True, enable_thinking=False
            )
            inputs = self.processor(rendered, return_tensors="pt")
        inputs = inputs.to(self.model.device)
        length = inputs["input_ids"].shape[-1]
        context = getattr(self.model.config, "max_position_embeddings", 32768)
        if length + self.config.max_new_tokens > context:
            raise ModelOutputError(
                f"输入 {length} tokens 加生成预算超过上下文 {context}，请减少筛选预算"
            )
        with torch.inference_mode():
            generated = self.model.generate(
                **inputs, max_new_tokens=self.config.max_new_tokens, do_sample=False
            )
        new_ids = generated[:, length:]
        if new_ids.shape[-1] >= self.config.max_new_tokens:
            raise ModelOutputError("模型输出达到生成上限，可能截断；请提高 max_new_tokens")
        return self.processor.batch_decode(
            new_ids, skip_special_tokens=True, clean_up_tokenization_spaces=False
        )[0]

    def close(self):
        self.model = None
        self.processor = None
        gc.collect()
        try:
            import torch

            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except ImportError:
            pass


def make_client(config: ModelConfig) -> JSONModelClient:
    if config.backend == "http":
        return HTTPModelClient(config)
    if config.backend == "transformers":
        return TransformersModelClient(config)
    raise ValueError(f"未知模型 backend: {config.backend}")
