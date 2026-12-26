"""Attach reference-conditioned narration to a portable storyboard package."""

import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

from pydantic import Field, TypeAdapter

from .io import atomic_json, contained_path, fingerprint, read_json, sha256_file
from .media import run_media
from .models import Asset, Record, Storyboard
from .render_package import validate_storyboard_assets
from .timeline import MAX_SPEECH_UNITS_PER_SECOND, speech_units, validate_speech_budget

SAMPLE_RATE = 24000
TAIL_SECONDS = 0.12
WORKER = Path(__file__).with_name("cosyvoice_worker.py")


class SceneText(Record):
    narration: str | None = Field(default=None, min_length=1)
    spoken: str | None = Field(default=None, min_length=1)


def normalize_spoken_text(text: str) -> str:
    """Convert raw scientific symbols and units into natural spoken Chinese for TTS."""
    # 【自主实现核对 A1】将科学符号转换成可朗读的中文
    # 输入与输出  分镜原文 → 供语音合成使用的朗读稿，显示稿保留原公式。
    # 原理  依次替换图表关系、变量、带数值的单位和运算符，保留捕获到的小数。
    #       先处理 m/s² 再处理 m/s，防止加速度单位被速度单位的规则提前截断。
    # 示例  M = m1 + m2 + 4.5g 转为“M等于m一加m二加4.5克”。
    # 边界  规则只覆盖列出的写法，不推导公式。调用方可逐幕覆盖读法，CosyVoice3 负责发声。
    # 复杂度  r 条规则依次扫描最长 n 个字符的中间稿，常规耗时约 O(rn)。
    #         对缺少匹配后缀的长数字串，单条正则的回溯耗时可达 O(n²)。
    spoken = text.strip()
    replacements = [
        (r"\bv\s*[-–—]\s*t\b", "速度与时间"),
        (r"\ba\s*[-–—]\s*F\b", "加速度与外力"),
        (r"\ba\s*[-–—]\s*[Mm]\b", "加速度与质量"),
        (r"\bm_eff\b", "有效质量"),
        (r"\bm1\b", "m一"),
        (r"\bm2\b", "m二"),
        (r"(\d+(?:\.\d+)?)\s*m/s²", r"\1米每二次方秒"),
        (r"(\d+(?:\.\d+)?)\s*m/s", r"\1米每秒"),
        (r"(\d+(?:\.\d+)?)\s*kg\b", r"\1千克"),
        (r"(\d+(?:\.\d+)?)\s*mg\b", r"\1毫克"),
        (r"(\d+(?:\.\d+)?)\s*g\b", r"\1克"),
        (r"(\d+(?:\.\d+)?)\s*cm\b", r"\1厘米"),
        (r"(\d+(?:\.\d+)?)\s*mm\b", r"\1毫米"),
        (r"(\d+(?:\.\d+)?)\s*N\b", r"\1牛"),
        (r"\s*=\s*", "等于"),
        (r"\s*\+\s*", "加"),
        (r"\s*×\s*", "乘"),
    ]
    for pattern, repl in replacements:
        spoken = re.sub(pattern, repl, spoken)
    return re.sub(r"\s{2,}", " ", spoken).strip()


def synthesize(jobs, reference, reference_text, python, cosyvoice_root, model_dir):
    environment = os.environ.copy()
    environment.update(
        PYTHONPATH=os.pathsep.join(
            map(str, (cosyvoice_root, cosyvoice_root / "third_party/Matcha-TTS"))
        ),
        HF_HUB_OFFLINE="1",
        TRANSFORMERS_OFFLINE="1",
        OMP_NUM_THREADS="4",
        MKL_NUM_THREADS="4",
    )
    environment.setdefault("CUDA_VISIBLE_DEVICES", "")
    request = {
        "jobs": jobs,
        "reference": str(reference),
        "reference_text": reference_text,
        "model_dir": str(model_dir),
    }
    result = subprocess.run(
        [str(python), "-B", str(WORKER)],
        env=environment,
        input=json.dumps(request),
        encoding="utf-8",
    )
    if result.returncode:
        raise RuntimeError(f"CosyVoice 合成失败（退出码 {result.returncode}）")


def pcm_frames(path: Path) -> int:
    try:
        with wave.open(str(path), "rb") as stream:
            if (stream.getnchannels(), stream.getsampwidth(), stream.getframerate()) != (
                1,
                2,
                SAMPLE_RATE,
            ):
                raise ValueError(f"需要 24 kHz、16 位单声道 WAV：{path}")
            frames = stream.getnframes()
            if not frames or len(stream.readframes(frames)) != 2 * frames:
                raise ValueError(f"WAV 为空或数据不完整：{path}")
            return frames
    except (wave.Error, EOFError) as exc:
        raise ValueError(f"无效 WAV：{path}") from exc


def align_frames(scenes, sample_counts, fps):
    # 【自主实现核对 A2】在总帧数不变的条件下调整分镜时长
    # 输入与输出  原分镜、各幕单声道采样点数和帧率 → 调整后的每幕帧数。
    # 原理  采样点数 N 对应 N / 24000 秒。令 U 为字幕阅读单位数，每幕至少需要
    #       max(1, ceil((N / 24000 + 0.12) × fps), ceil(U × fps / 4.8)) 帧。
    # 设计  先补足每幕下界，再按可让出的帧数从多到少回收等量帧数，保证总帧数不变。
    #       例如 30 fps 下，36000 个采样点加尾部余量至少需要 49 帧。若原有 30 帧，
    #       至少需从其他幕调入 19 帧。总余量不足时报告超出的秒数，避免截断讲解。
    # 边界  CosyVoice3 生成波形。本函数只分配帧数，后续打包时才按帧边界补齐音频。
    # 复杂度  n 幕、L 个字幕字符，计数和排序共需 O(L + n log n) 时间。
    minimum = [
        max(
            1,
            math.ceil((count / SAMPLE_RATE + TAIL_SECONDS) * fps),
            math.ceil(speech_units(scene["narration"]) * fps / MAX_SPEECH_UNITS_PER_SECOND),
        )
        for scene, count in zip(scenes, sample_counts, strict=True)
    ]
    frames = [max(scene["duration_frames"], required) for scene, required in zip(scenes, minimum)]
    surplus = sum(frames) - sum(scene["duration_frames"] for scene in scenes)
    donors = sorted(range(len(scenes)), key=lambda i: frames[i] - minimum[i], reverse=True)
    for index in donors:
        take = min(surplus, frames[index] - minimum[index])
        frames[index] -= take
        surplus -= take
    if surplus:
        raise ValueError(f"当前讲稿超出目标片长 {surplus / fps:.2f} 秒，请精简讲稿或增加目标时长")
    return frames


def write_padded_wav(source, destination, samples):
    with wave.open(str(source), "rb") as stream:
        pcm = stream.readframes(stream.getnframes())
    padding = samples - len(pcm) // 2
    if padding < 0:
        raise ValueError(f"旁白超过分镜时长：{source.name}")
    with wave.open(str(destination), "wb") as stream:
        stream.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
        stream.writeframes(pcm + b"\0\0" * padding)


def validate_narration_output(output: Path, cache_dir: Path):
    if output.exists() or output.is_symlink():
        raise ValueError(f"输出目录已经存在，请为新版本选用新目录：{output}")
    if cache_dir.resolve().is_relative_to(output.resolve()):
        raise ValueError("配音缓存目录必须位于配音输出目录之外")


def narrate(args):
    output = args.output.absolute()
    validate_narration_output(output, args.cache_dir)
    board = Storyboard.model_validate(read_json(args.storyboard))
    video = args.video.resolve(strict=True)
    source_sha = sha256_file(video)
    source = next((source for source in board.sources if source.sha256 == source_sha), None)
    if source is None:
        raise ValueError("参考原视频的 SHA-256 与分镜来源不匹配")
    if not 0 <= args.reference_start < args.reference_end <= source.duration_s:
        raise ValueError("参考录音起止时间超出原视频")
    reference_text = args.reference_text.strip()
    if not reference_text:
        raise ValueError("参考录音需要匹配的转写文本")

    overrides = (
        TypeAdapter(dict[str, SceneText]).validate_python(read_json(args.texts))
        if args.texts
        else {}
    )
    unknown = set(overrides) - {scene.id for scene in board.scenes}
    if unknown:
        raise ValueError(f"讲稿配置中有未知分镜：{', '.join(sorted(unknown))}")

    data = board.model_dump(mode="json")
    next(item for item in data["sources"] if item["id"] == source.id)["path"] = str(video)
    scenes = data["scenes"]
    spoken_lines = []
    for scene in scenes:
        override = overrides.get(scene["id"], SceneText())
        scene["narration"] = (override.narration or scene["narration"]).strip()
        spoken = (override.spoken or normalize_spoken_text(scene["narration"])).strip()
        if not scene["narration"] or not spoken:
            raise ValueError(f"讲稿不能为空：{scene['id']}")
        spoken_lines.append(spoken)

    cache = args.cache_dir.resolve()
    model_dir = args.model_dir.resolve(strict=True)
    model_files = [
        (item.name, item.stat().st_size, item.stat().st_mtime_ns)
        for item in sorted(model_dir.iterdir())
        if item.is_file()
    ]
    cosyvoice_root = args.cosyvoice_root.resolve(strict=True)
    cache.mkdir(parents=True, exist_ok=True)
    output.parent.mkdir(parents=True, exist_ok=True)
    with (
        tempfile.TemporaryDirectory(prefix=".synthesis-", dir=cache) as work,
        tempfile.TemporaryDirectory(prefix=".narration-", dir=output.parent) as staging,
    ):
        temporary, root = Path(work), Path(staging) / "package"
        root.mkdir()
        reference = temporary / "reference.wav"
        run_media(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-ss",
                str(args.reference_start),
                "-i",
                str(video),
                "-t",
                str(args.reference_end - args.reference_start),
                "-map",
                "0:a:0",
                "-ac",
                "1",
                "-ar",
                str(SAMPLE_RATE),
                "-c:a",
                "pcm_s16le",
                str(reference),
            ]
        )
        cache_context = {
            "reference": sha256_file(reference),
            "transcript": reference_text,
            "model": str(model_dir),
            "model_files": model_files,
            "worker": sha256_file(WORKER),
            "cosyvoice_root": str(cosyvoice_root),
        }
        raw_paths, jobs = [], {}
        for scene, text in zip(scenes, spoken_lines):
            key = fingerprint({"voice": cache_context, "text": text})
            cached = cache / f"{key}.wav"
            raw_paths.append(cached)
            if not cached.is_file():
                jobs[key] = {
                    "scene_id": scene["id"],
                    "text": text,
                    "path": str(temporary / cached.name),
                }
        if jobs:
            synthesize(
                list(jobs.values()),
                reference,
                reference_text,
                args.cosyvoice_python,
                cosyvoice_root,
                model_dir,
            )
            for key, job in jobs.items():
                generated = Path(job["path"])
                pcm_frames(generated)
                generated.replace(cache / f"{key}.wav")

        sample_counts = [pcm_frames(path) for path in raw_paths]
        fps = board.fps
        durations = align_frames(scenes, sample_counts, fps)
        old_audio_ids = {
            scene["narration_audio_id"] for scene in scenes if scene["narration_audio_id"]
        }
        taken = {asset["id"] for asset in data["assets"]}
        asset_paths = {asset["path"] for asset in data["assets"]}
        narration_assets = []
        primary_assets = {asset.id: asset for asset in board.assets}
        clips = {clip.id: clip for clip in board.clips}
        cursor = 0
        rows = []
        for index, (scene, raw, count, duration, spoken) in enumerate(
            zip(scenes, raw_paths, sample_counts, durations, spoken_lines), 1
        ):
            identifier = f"narration_{index:04d}"
            while identifier in taken:
                identifier += "_"
            taken.add(identifier)
            audio_path = f"narration/{identifier}.wav"
            while audio_path in asset_paths:
                audio_path = f"narration/voice-{audio_path.removeprefix('narration/')}"
            asset_paths.add(audio_path)
            (root / audio_path).parent.mkdir(parents=True, exist_ok=True)
            samples = round((cursor + duration) * SAMPLE_RATE / fps) - round(
                cursor * SAMPLE_RATE / fps
            )
            write_padded_wav(raw, root / audio_path, samples)
            start_s = cursor / fps
            scene.update(start_frame=cursor, duration_frames=duration, duration_s=duration / fps)
            validate_speech_budget(scene["narration"], scene["duration_s"])
            scene["asset_ids"] = [
                aid for aid in scene["asset_ids"] if aid != scene["narration_audio_id"]
            ] + [identifier]
            scene["narration_audio_id"] = identifier
            clip = clips[primary_assets[scene["primary_asset_id"]].source_clip_id]
            rows.append(
                {
                    "scene_id": scene["id"],
                    "audio": audio_path,
                    "narration": scene["narration"],
                    "spoken": spoken,
                    "start_s": start_s,
                    "generated_audio_end_s": start_s + count / SAMPLE_RATE,
                    "scene_end_s": (cursor + duration) / fps,
                    "source_clips": [
                        clips[clip_id].model_dump(include={"id", "source_id", "start_s", "end_s"})
                        for clip_id in scene["source_clip_ids"]
                    ],
                }
            )
            narration_assets.append(
                Asset(
                    id=identifier,
                    type="audio",
                    path=audio_path,
                    source_id=clip.source_id,
                    source_clip_id=clip.id,
                    source_start_s=clip.start_s,
                    source_end_s=clip.end_s,
                    duration_s=samples / SAMPLE_RATE,
                ).model_dump()
            )
            cursor += duration

        referenced = {aid for scene in scenes for aid in scene["asset_ids"]}
        retired = old_audio_ids - referenced
        data["assets"] = [
            asset for asset in data["assets"] if asset["id"] not in retired
        ] + narration_assets
        final = Storyboard.model_validate(data)
        for asset in board.assets:
            if asset.id not in retired:
                destination = root / asset.path
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(contained_path(args.storyboard.parent, asset.path), destination)
        validate_storyboard_assets(final, root)
        atomic_json(root / "storyboard.json", final)
        atomic_json(
            root / "narration.json",
            {
                "model": model_dir.name,
                "sample_rate": SAMPLE_RATE,
                "video_sha256": source_sha,
                "reference": {
                    "source_id": source.id,
                    "start_s": args.reference_start,
                    "end_s": args.reference_end,
                    "text": reference_text,
                },
                "scenes": rows,
            },
        )
        script = [f"# {board.title}", f"成片 {final.actual_duration_s:.3f} 秒。"]
        for row in rows:
            script.extend(
                [
                    f"## {row['scene_id']} · {row['start_s']:.3f}–{row['scene_end_s']:.3f} 秒",
                    row["narration"],
                    "来源片段：" + "、".join(clip["id"] for clip in row["source_clips"]),
                ]
            )
        (root / "script.md").write_text("\n\n".join(script) + "\n", encoding="utf-8")
        root.rename(output)
    return output / "storyboard.json"
