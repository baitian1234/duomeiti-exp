"""Prepare the cartoon variation, reusing audited narration without GPU calls."""

import argparse
import array
import math
import random
import shutil
import wave
from pathlib import Path

from videoremake.io import atomic_json, contained_path, read_json, sha256_file
from videoremake.models import Storyboard
from videoremake.render_package import prepare_render


def make_effects(path: Path):
    rate = 48000
    samples = array.array("f", [0]) * (90 * rate)
    events = [
        (7.9, 0.22, 580),
        (9.65, 0.17, 220),
        (14.5, 0.18, 620),
        (17.7, 0.17, 520),
        (20, 0.16, 720),
        (24.7, 0.24, 640),
        (28.9, 0.2, 240),
        (30.9, 0.2, 330),
        (35.8, 0.28, 740),
        (39.3, 0.3, 880),
        (45.3, 0.17, 400),
        (46.6, 0.17, 480),
        (50.1, 0.13, 650),
        (51.8, 0.13, 720),
        (59.8, 1.8, 0),
        (62.5, 0.16, 170),
        (64, 0.14, 500),
        (70.5, 0.26, 620),
        (78, 0.16, 250),
        (82.4, 0.25, 730),
        (84.5, 0.16, 660),
        (88.6, 0.35, 890),
    ]
    rng = random.Random(7)
    for start, duration, freq in events:
        n = int(duration * rate)
        previous = 0.0
        for i in range(n):
            u = i / n
            env = math.sin(math.pi * u) ** 2
            if freq:
                signal = (
                    (
                        math.sin(2 * math.pi * freq * i / rate)
                        + 0.25 * math.sin(2 * math.pi * freq * 1.5 * i / rate)
                    )
                    * 0.016
                    * env
                )
            else:
                previous = 0.93 * previous + 0.07 * rng.uniform(-1, 1)
                signal = previous * 0.025 * env
            samples[int(start * rate) + i] += signal
    pcm = array.array("h", (round(max(-1, min(1, v)) * 32767) for v in samples))
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(pcm.tobytes())
    return events


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("runs/nycu-newton-production"))
    parser.add_argument("--output", type=Path, default=Path("runs/nycu-newton-cartoon"))
    args = parser.parse_args()
    source = args.source.resolve()
    out = args.output.resolve()
    if out.exists() or source.is_relative_to(out) or out.is_relative_to(source):
        raise ValueError("请使用独立的新动画输出目录")
    board = Storyboard.model_validate(read_json(source / "storyboard.json"))
    expected = [420, 420, 480, 420, 540, 420]
    if board.fps != 30 or [s.duration_frames for s in board.scenes] != expected:
        raise ValueError("需要已审定的90秒六章讲稿")
    descriptions = [
        (
            "卡通实验室全景，小实验员与滑车出场，调平轨道。",
            "实验员挥手；水平仪气泡居中；滑车落在轨道上并稳定。",
        ),
        (
            "卡通滑车、橡皮圈、细线、滑轮和挂钩形成完整装置。",
            "细线逐段出现，手套固定端点，滑轮抬升使细线与轨道平行。",
        ),
        (
            "两个电子秤承接滑车侧与挂钩侧质量，浮动符号组成系统质量。",
            "器材落秤缓冲；m₁与m₂上移组成M，加入本实验4.5g有效质量。",
        ),
        (
            "光电门、卡通接口盒和电脑处于同一实验台。",
            "导线连接，信号沿导线移动，光标选择智能滑轮与速度通道，图表出现。",
        ),
        (
            "滑车在砝码牵引下运动，到达缓冲架，镜头推进卡通显示器分析数据。",
            "滑车按归一化匀加速规律运动，绳两端等位移，轮子同步旋转；选区与斜率依次显现。",
        ),
        (
            "连续演示两组控制变量实验，关系图随着讲解绘出，角色挥手收尾。",
            "固定F时改变车上砝码；固定M时在滑车和挂钩间转移砝码；五次测量标记及两种示意图出现。",
        ),
    ]
    data = board.model_dump(mode="json")
    data["title"] = "小车的牛顿实验 · 二维卡通动画"
    out.mkdir(parents=True)
    for asset in data["assets"]:
        target = contained_path(out, asset["path"], must_exist=False)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(contained_path(source, asset["path"]), target)
    for scene, (visual, animation) in zip(data["scenes"], descriptions):
        scene.update(visual_description=visual, animation_description=animation)
    fx_path = out / "audio/cartoon-effects.wav"
    fx_path.parent.mkdir(exist_ok=True)
    events = make_effects(fx_path)
    anchor = data["assets"][0]
    data["assets"].append(
        dict(
            id="cartoon_effects",
            type="audio",
            path="audio/cartoon-effects.wav",
            source_id=anchor["source_id"],
            source_clip_id=anchor["source_clip_id"],
            source_start_s=anchor["source_start_s"],
            source_end_s=None,
            duration_s=90,
        )
    )
    atomic_json(out / "storyboard.json", Storyboard.model_validate(data))
    edit = read_json(source / "production.json")
    atomic_json(out / "production.json", edit)
    config = {"version": 1, "style": "2d-cartoon", "sfx_asset_id": "cartoon_effects"}
    atomic_json(
        out / "animation-plan.json",
        {
            "style": config,
            "duration_s": 90,
            "original_storyboard": str(source / "storyboard.json"),
            "source_storyboard_sha256": sha256_file(source / "storyboard.json"),
            "narration": "Reused without rewriting; audio copied byte for byte",
            "visuals": "Original SVG/React cartoon scenes; no source footage is displayed",
            "science": "All animation and charts are illustrative, not measured data. Fixed-total-mass experiments transfer weights.",
            "chapters": [
                {
                    "id": s["id"],
                    "source_clip_ids": s["source_clip_ids"],
                    "start_frame": s["start_frame"],
                    "duration_frames": s["duration_frames"],
                    "narration": s["narration"],
                    "visual_description": s["visual_description"],
                    "animation_description": s["animation_description"],
                }
                for s in data["scenes"]
            ],
            "sound_effects": {
                "origin": "procedural original tones and soft filtered noise",
                "events": events,
            },
            "credit": edit["credit"],
            "license": edit["license"],
        },
    )
    for name in ["script.md", "subtitles.srt", "speech.json"]:
        shutil.copy2(source / name, out / name)
    props = prepare_render(
        out / "storyboard.json", Path(__file__).resolve().parents[1] / "remotion"
    )
    packaged = read_json(props)
    packaged.update(production=edit, cartoon=config)
    final = props.with_name(props.stem + "-cartoon.json")
    atomic_json(final, packaged)
    atomic_json(out / "render-props.json", {"path": str(final)})
    print(final)


if __name__ == "__main__":
    main()
