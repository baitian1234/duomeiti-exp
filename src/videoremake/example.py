"""Rebuild media for a versioned example, without repeating model inference."""

import shutil
from pathlib import Path

import httpx

from .io import atomic_json, contained_path, read_json, sha256_file
from .media import cut_clip, run_media
from .models import Storyboard
from .render_package import validate_storyboard_assets


def rebuild_example(snapshot_dir: Path, video: Path, output_dir: Path) -> Storyboard:
    snapshot_dir, video, output_dir = snapshot_dir.resolve(), video.resolve(), output_dir.resolve()
    if output_dir.exists():
        raise ValueError("输出目录已存在，请使用新目录")
    if video.is_relative_to(output_dir) or snapshot_dir.is_relative_to(output_dir):
        raise ValueError("输出不能包含原始视频或快照目录")
    board = Storyboard.model_validate(read_json(snapshot_dir / "storyboard.json"))
    if len(board.sources) != 1 or sha256_file(video) != board.sources[0].sha256:
        raise ValueError("输入视频 SHA256 与示例来源不匹配")
    if any(a.type == "audio" for a in board.assets):
        raise ValueError("此入口只重建模型阶段的图片和视频，不重建后期配音")
    output_dir.mkdir(parents=True)
    for clip in board.clips:
        cut_clip(
            video,
            contained_path(output_dir, clip.video_path, must_exist=False),
            clip.start_s,
            clip.end_s,
        )
    for asset in board.assets:
        if asset.type == "image":
            target = contained_path(output_dir, asset.path, must_exist=False)
            target.parent.mkdir(parents=True, exist_ok=True)
            run_media(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-nostdin",
                    "-ss",
                    str(asset.source_start_s),
                    "-i",
                    str(video),
                    "-frames:v",
                    "1",
                    "-q:v",
                    "2",
                    "-update",
                    "1",
                    str(target),
                ]
            )
    data = board.model_dump(mode="json")
    data["sources"][0]["path"] = str(video)
    rebuilt = Storyboard.model_validate(data)
    validate_storyboard_assets(rebuilt, output_dir)
    atomic_json(output_dir / "storyboard.json", rebuilt)
    atomic_json(output_dir / "source.json", rebuilt.sources[0])
    for name in [
        "transcript.json",
        "transcript.srt",
        "selection.json",
        "clips.json",
        "analyses.json",
        "script.md",
    ]:
        source = snapshot_dir / name
        if source.is_file():
            shutil.copy2(source, output_dir / name)
    atomic_json(
        output_dir / "rebuild.json",
        {
            "kind": "cached-model-output-rebuild",
            "model_inference_performed": False,
            "source_sha256": rebuilt.sources[0].sha256,
            "snapshot_storyboard_sha256": sha256_file(snapshot_dir / "storyboard.json"),
            "note": "Media rebuilt from the original source. Model records are reused, not newly generated.",
        },
    )
    return rebuilt


def download_example_source(metadata: dict, output: Path) -> Path:
    import os
    import tempfile

    output = output.resolve()
    if output.exists():
        if output.is_file() and sha256_file(output) == metadata["sha256"]:
            return output
        raise ValueError("下载目标已存在且 SHA256 不匹配，保留原文件")
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(
            dir=output.parent, prefix=".download-", delete=False
        ) as stream:
            temporary = Path(stream.name)
            size = 0
            with httpx.stream(
                "GET", metadata["download_url"], follow_redirects=True, timeout=60
            ) as response:
                response.raise_for_status()
                for block in response.iter_bytes():
                    size += len(block)
                    if size > metadata["bytes"]:
                        raise ValueError("下载内容超过来源记录大小")
                    stream.write(block)
        if sha256_file(temporary) != metadata["sha256"]:
            raise ValueError("下载内容 SHA256 与来源记录不匹配")
        os.link(temporary, output)
        return output
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
