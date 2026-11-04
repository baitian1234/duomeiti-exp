"""Explicitly synthetic integration fixture; never a substitute for model validation."""

import json
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from .config import PipelineConfig
from .io import atomic_json
from .media import media_info, probe_video, run_media
from .models import Sentence, Transcript
from .pipeline import run_pipeline
from .providers import JSONModelClient

NARRATION = (
    "长视频浓缩可以分成三个步骤。第一步，识别语音，保留每句话在原视频中的时间，选择关键内容，删除重复信息。"
    "第二步，结合片段画面和转写文本，理解方法与结论，选出代表性的关键图片。"
    "第三步，把这些摘要组织成精简讲稿和分镜。每个分镜记录素材来源、动画和时长，最后生成视频。"
)


def create_demo_source(directory: Path, spoken: bool = False) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    font_paths = [
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    font_path = next((p for p in font_paths if Path(p).is_file()), None)
    large = ImageFont.truetype(font_path, 66) if font_path else ImageFont.load_default(size=66)
    small = ImageFont.truetype(font_path, 28) if font_path else ImageFont.load_default(size=28)
    slides = [
        ("01 / SELECT", "Speech + timestamps", "Keep the core. Remove repetition."),
        ("02 / UNDERSTAND", "Frames + transcript", "Summaries linked to source moments."),
        ("03 / REMAKE", "Script + storyboard", "Every scene has evidence and a duration."),
    ]
    for index, (label, title, subtitle) in enumerate(slides, 1):
        image = Image.new("RGB", (1280, 720), "#101b29")
        draw = ImageDraw.Draw(image)
        draw.text((90, 100), label, fill="#50ddbc", font=small)
        draw.text((90, 220), title, fill="white", font=large)
        draw.text((90, 330), subtitle, fill="#b9c8d7", font=small)
        for i in range(3):
            x = 100 + i * 350
            draw.rounded_rectangle(
                (x, 480, x + 270, 565), radius=12, fill="#224d51" if i == index - 1 else "#243246"
            )
            draw.text(
                (x + 24, 503), ["SELECT", "UNDERSTAND", "REMAKE"][i], font=small, fill="white"
            )
        draw.text((90, 650), "GENERATED VALIDATION INPUT", font=small, fill="#8395a9")
        image.save(directory / f"slide-{index:02d}.png")
    duration = 24.0
    audio = directory / "narration.aiff"
    if spoken:
        if not shutil.which("say"):
            raise RuntimeError(
                "--spoken 使用 macOS say 生成验收输入；请在 Mac 上生成后同步到服务器"
            )
        subprocess.run(
            ["say", "-v", "Tingting", "-r", "175", "-o", str(audio), NARRATION], check=True
        )
        info = media_info(audio)
        duration = float(info.get("format", {}).get("duration") or 0)
        if duration <= 0:
            raise RuntimeError(
                "系统语音服务输出了空音频；请允许正常访问 macOS 语音服务后重试 --spoken"
            )
    path = directory / "source.mp4"
    args = [
        "ffmpeg",
        "-v",
        "error",
        "-nostdin",
        "-y",
        "-framerate",
        str(3 / duration),
        "-i",
        str(directory / "slide-%02d.png"),
    ]
    args += (
        ["-i", str(audio)]
        if spoken
        else ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000"]
    )
    args += [
        "-t",
        str(duration),
        "-vf",
        "fps=30",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "22",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        str(path),
    ]
    run_media(args)
    (directory / "input-description.txt").write_text(
        "Generated validation input. "
        + (
            "Real TTS speech for genuine ASR/model testing.\n" + NARRATION
            if spoken
            else "Tone audio; fixture transcript only.\n"
        ),
        encoding="utf-8",
    )
    return path


class DemoClient(JSONModelClient):
    def generate(self, prompt, images=()):
        if '"SelectionResponse"' in prompt:
            return json.dumps(
                {
                    "selections": [
                        {
                            "sentence_ids": ["s000001", "s000002", "s000003"],
                            "importance": 0.95,
                            "reason": "演示输入三个步骤",
                        }
                    ]
                }
            )
        if '"AnalysisResponse"' in prompt:
            return json.dumps(
                {
                    "summary": "演示视频介绍筛选、理解和重制三个步骤。",
                    "visual_description": "深蓝底色与流程图，依次展示三个阶段。",
                    "topics": ["筛选", "理解", "重制"],
                    "key_frame_ids": ["clip_0001_frame_002", "clip_0001_frame_004"],
                }
            )
        return json.dumps(
            {
                "title": "从长视频到清晰分镜",
                "scenes": [
                    {
                        "id": "scene_001",
                        "narration": "先识别语音，筛选关键内容。",
                        "visual_description": "主画面展示筛选流程，右侧呈现讲稿。",
                        "animation_description": "图片缓慢放大，文字淡入。",
                        "asset_ids": ["clip_0001_frame_002"],
                        "primary_asset_id": "clip_0001_frame_002",
                        "source_clip_ids": ["clip_0001"],
                        "duration_s": 6,
                        "layout": "split",
                        "animation": "zoom",
                        "narration_audio_id": None,
                    },
                    {
                        "id": "scene_002",
                        "narration": "再理解画面，生成讲稿与分镜。",
                        "visual_description": "播放来源片段，底部展示精简讲稿。",
                        "animation_description": "画面由右向左进入。",
                        "asset_ids": ["clip_0001_video"],
                        "primary_asset_id": "clip_0001_video",
                        "source_clip_ids": ["clip_0001"],
                        "duration_s": 6,
                        "layout": "video",
                        "animation": "slide",
                        "narration_audio_id": None,
                    },
                ],
            },
            ensure_ascii=False,
        )


def run_demo(output: Path):
    source_path = create_demo_source(output.parent / f"{output.name}-input")
    source = probe_video(source_path)
    texts = [
        "第一步识别语音，筛选关键内容。",
        "第二步理解画面，提取关键图片。",
        "第三步生成讲稿和分镜。",
    ]
    transcript = Transcript(
        source_id=source.id,
        duration_s=source.duration_s,
        backend="fixture",
        sentences=[
            Sentence(id=f"s{i + 1:06d}", start_s=i * 8, end_s=(i + 1) * 8, text=text)
            for i, text in enumerate(texts)
        ],
    )
    transcript_path = source_path.parent / "fixture-transcript.json"
    atomic_json(transcript_path, transcript)
    return run_pipeline(
        source_path,
        output,
        12,
        PipelineConfig(clip_padding_seconds=0),
        transcript_path=transcript_path,
        client_factory=DemoClient,
        provenance="fixture",
        resume=output.exists(),
    )
