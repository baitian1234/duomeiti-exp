import gc
import importlib
import os
import sys
from pathlib import Path

from .config import ASRConfig
from .io import contained_path
from .media import extract_audio
from .models import SourceVideo, Transcript
from .timeline import normalize_asr_result


class FunClipASR:
    """Use upstream FunClip's recognizer, preserving its FunASR timestamps."""

    def __init__(self, config: ASRConfig):
        self.config = config

    def transcribe(self, source: SourceVideo, output_dir: Path) -> Transcript:
        if not source.has_audio:
            raise ValueError(
                "原视频没有音轨，无法执行 FunASR；可通过 --transcript 提供人工校对的转写"
            )
        funclip = Path(self.config.funclip_path).resolve() / "funclip"
        if not (funclip / "videoclipper.py").is_file():
            raise RuntimeError("缺少官方 FunClip，请先运行 python scripts/setup_funclip.py")
        os.environ.setdefault("MODELSCOPE_CACHE", str(Path(self.config.cache_dir).resolve()))
        try:
            import soundfile as sf
            from funasr import AutoModel
        except ImportError as exc:
            raise RuntimeError(
                "FunClip/FunASR 依赖未安装，请在 GPU 服务器安装 requirements-gpu.txt"
            ) from exc
        sys.path.insert(0, str(funclip))
        try:
            selection = importlib.import_module("model_selection")
            clipper_module = importlib.import_module("videoclipper")

            def factory(**kwargs):
                return AutoModel(**kwargs, device=self.config.device, disable_update=True)

            model = selection.create_asr_model("paraformer", self.config.language, factory)
            clipper = clipper_module.VideoClipper(model)
            clipper.lang = self.config.language
            sentences = []
            offset = 0.0
            while offset < source.duration_s - 0.01:
                duration = min(self.config.chunk_seconds, source.duration_s - offset)
                audio_path = contained_path(
                    output_dir, f"audio/chunk_{round(offset * 1000):010d}.wav", must_exist=False
                )
                extract_audio(Path(source.path), audio_path, offset, duration)
                samples, rate = sf.read(audio_path, dtype="float32")
                _, _, state = clipper.recog((rate, samples), sd_switch="no")
                if state.get("sentences"):
                    normalized = normalize_asr_result(
                        state, offset_s=offset, id_offset=len(sentences)
                    )
                    for sentence in normalized:
                        if sentence.start_s >= source.duration_s:
                            continue
                        # Recognition can extend by one audio frame beyond the source.
                        if sentence.end_s > source.duration_s:
                            sentence.end_s = source.duration_s
                        sentences.append(sentence)
                offset += duration
            if not sentences:
                raise ValueError("FunASR 未识别到带时间戳的语音，请检查语言、音量和音轨")
            result = Transcript(
                source_id=source.id,
                duration_s=source.duration_s,
                backend="FunClip/FunASR-Paraformer",
                sentences=sentences,
            )
            del clipper, model
            gc.collect()
            return result
        finally:
            sys.path.remove(str(funclip))


def transcript_srt(transcript: Transcript) -> str:
    def timestamp(seconds):
        ms = round(seconds * 1000)
        hours, ms = divmod(ms, 3600000)
        minutes, ms = divmod(ms, 60000)
        secs, ms = divmod(ms, 1000)
        return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"

    return (
        "\n\n".join(
            f"{i}\n{timestamp(s.start_s)} --> {timestamp(s.end_s)}\n{s.text}"
            for i, s in enumerate(transcript.sentences, 1)
        )
        + "\n"
    )
