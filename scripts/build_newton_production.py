"""Build a separate narrated edit from an audited, model-generated storyboard.

This is the Codex post-production step, not another automatic model stage.
The edit plan stores every narration change and source shot reference.
"""

import argparse
import asyncio
import shutil
from pathlib import Path

import edge_tts

from videoremake.io import atomic_json, contained_path, fingerprint, read_json, sha256_file
from videoremake.media import media_info
from videoremake.models import Storyboard
from videoremake.production import narration_speed, prepare_narration_audio, timed_captions
from videoremake.render_package import prepare_render


async def build(plan_path: Path, output: Path, proxy: str | None):
    plan = read_json(plan_path)
    original_path = (plan_path.parent / plan["generated_storyboard"]).resolve()
    raw = Storyboard.model_validate(read_json(original_path))
    output = output.resolve()
    if original_path.is_relative_to(output) or output.is_relative_to(original_path.parent):
        raise ValueError("制作目录必须与原始模型结果分开")
    identity = fingerprint({"plan": plan, "original": sha256_file(original_path)})
    marker = output / "production-job.json"
    if output.exists() and (not marker.exists() or read_json(marker)["fingerprint"] != identity):
        raise ValueError("输出目录已存在或制作计划已改变，请用新的目录")
    output.mkdir(parents=True, exist_ok=True)
    atomic_json(
        marker,
        {"fingerprint": identity, "kind": "codex-post-production", "original": str(original_path)},
    )
    atomic_json(output / "editorial-plan.json", plan)
    data = raw.model_dump(mode="json")
    data["scenes"], data["assets"] = [], []
    assets = {a.id: a.model_dump(mode="json") for a in raw.assets}
    raw_scenes = {s.id: s for s in raw.scenes}
    used, cursor = set(), 0
    edits, speech_records, subtitles = [], [], []
    for item in plan["scenes"]:
        base = raw_scenes[item["generated_scene_id"]].model_dump(mode="json")
        frames = int(item["duration_frames"])
        duration = frames / raw.fps
        base.update(
            id=item["id"],
            narration=item["narration"],
            start_frame=cursor,
            duration_frames=frames,
            duration_s=duration,
            layout="video",
            animation="fade",
        )
        shot_ids = list(dict.fromkeys(s["asset_id"] for s in item["shots"]))
        base["asset_ids"] = shot_ids.copy()
        base["primary_asset_id"] = shot_ids[0]
        base["source_clip_ids"] = list(
            dict.fromkeys(assets[aid]["source_clip_id"] for aid in shot_ids)
        )
        base["visual_description"] = item["visual_description"]
        base["animation_description"] = item["animation_description"]
        for aid in shot_ids:
            if aid not in used:
                asset = assets[aid]
                destination = contained_path(output, asset["path"], must_exist=False)
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(contained_path(original_path.parent, asset["path"]), destination)
                data["assets"].append(asset)
                used.add(aid)
        # All generated filenames derive from the checked relative id.
        raw_audio = contained_path(output, f"audio/{item['id']}-tts.mp3", must_exist=False)
        boundaries = raw_audio.with_suffix(".json")
        raw_audio.parent.mkdir(exist_ok=True)
        request_id = fingerprint(
            {"text": item["narration"], "voice": plan["voice"], "rate": plan.get("rate", "+0%")}
        )
        if not (
            raw_audio.exists()
            and boundaries.exists()
            and read_json(boundaries).get("request_id") == request_id
        ):
            words = []
            temporary = raw_audio.with_suffix(".partial")
            with temporary.open("wb") as stream:
                async for chunk in edge_tts.Communicate(
                    item["narration"],
                    plan["voice"],
                    rate=plan.get("rate", "+0%"),
                    boundary="WordBoundary",
                    proxy=proxy,
                ).stream():
                    if chunk["type"] == "audio":
                        stream.write(chunk["data"])
                    elif chunk["type"] == "WordBoundary":
                        words.append(chunk)
            if not words or not temporary.stat().st_size:
                raise ValueError("TTS 没有返回音频与真实时间戳")
            temporary.replace(raw_audio)
            atomic_json(boundaries, {"request_id": request_id, "words": words})
        words = read_json(boundaries)["words"]
        raw_duration = float(media_info(raw_audio)["format"]["duration"])
        lead_s, tail_s = 0.35, 0.30
        speed = narration_speed(raw_duration, duration, lead_s, tail_s)
        prepared = raw_audio.with_name(f"{item['id']}.wav")
        prepare_narration_audio(raw_audio, prepared, speed, duration, lead_s)
        audio_duration = float(media_info(prepared)["format"]["duration"])
        if abs(audio_duration - duration) > 1 / raw.fps:
            raise ValueError("旁白音频时长与画面不一致")
        captions = timed_captions(words, item["narration"], raw.fps, speed, lead_s, frames)
        audio_id = f"narration_{item['id']}"
        first = assets[shot_ids[0]]
        data["assets"].append(
            {
                "id": audio_id,
                "type": "audio",
                "path": prepared.relative_to(output).as_posix(),
                "source_id": first["source_id"],
                "source_clip_id": first["source_clip_id"],
                "source_start_s": first["source_start_s"],
                "source_end_s": None,
                "duration_s": audio_duration,
            }
        )
        base["asset_ids"].append(audio_id)
        base["narration_audio_id"] = audio_id
        data["scenes"].append(base)
        edits.append(
            {key: item[key] for key in ["title", "eyebrow", "notes", "diagram", "shots"]}
            | {"scene_id": item["id"], "captions": captions}
        )
        subtitles.extend(
            {**c, "start_frame": c["start_frame"] + cursor, "end_frame": c["end_frame"] + cursor}
            for c in captions
        )
        speech_records.append(
            {
                "scene_id": item["id"],
                "voice": plan["voice"],
                "raw_duration_s": raw_duration,
                "speed": speed,
                "lead_s": lead_s,
                "output_duration_s": audio_duration,
                "audio_origin": "synthetic narration, not audio extracted from the source",
                "sha256": sha256_file(prepared),
            }
        )
        cursor += frames
        print(
            f"{item['id']}: {duration:.2f}s, TTS={raw_duration:.2f}s, tempo={speed:.3f}, captions={len(captions)}",
            flush=True,
        )
    if cursor != round(raw.target_duration_s * raw.fps):
        raise ValueError("制作时长必须与系统目标一致")
    board = Storyboard.model_validate(data)
    atomic_json(output / "storyboard.json", board)
    edit = {key: plan[key] for key in ["credit", "license", "source_url"]} | {"scenes": edits}
    atomic_json(output / "production.json", edit)
    atomic_json(output / "speech.json", speech_records)
    atomic_json(
        output / "provenance.json",
        {
            "stage": "Codex post-production",
            "model_storyboard": str(original_path),
            "model_storyboard_sha256": sha256_file(original_path),
            "tts_provider": "Edge TTS",
            "license": plan["license"],
            "changes": plan["changes"],
        },
    )

    def stamp(frame):
        return (
            f"{frame // (raw.fps * 3600):02}:{frame // (raw.fps * 60) % 60:02}:"
            f"{frame // raw.fps % 60:02},{round(frame % raw.fps / raw.fps * 1000):03}"
        )

    (output / "subtitles.srt").write_text(
        "\n\n".join(
            f"{i + 1}\n{stamp(c['start_frame'])} --> {stamp(c['end_frame'])}\n{c['text']}"
            for i, c in enumerate(subtitles)
        )
        + "\n",
        encoding="utf-8",
    )
    (output / "script.md").write_text(
        "# 牛顿第二运动定律实验 · 制作讲稿\n\n"
        + "\n\n".join(f"## {item['title']}\n\n{item['narration']}" for item in plan["scenes"]),
        encoding="utf-8",
    )
    props = prepare_render(
        output / "storyboard.json", Path(__file__).resolve().parents[1] / "remotion"
    )
    packaged = read_json(props)
    packaged["production"] = edit
    production_props = props.with_name(props.stem + "-production.json")
    atomic_json(production_props, packaged)
    atomic_json(output / "render-props.json", {"path": str(production_props)})
    print(production_props, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--proxy")
    args = parser.parse_args()
    asyncio.run(build(args.plan, args.output, args.proxy))
