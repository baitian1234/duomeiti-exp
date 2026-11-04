import argparse
import importlib.metadata
import json
import shutil
import sys
from pathlib import Path

from .config import load_config
from .io import atomic_json, read_json
from .models import Storyboard
from .pipeline import run_pipeline
from .render_package import prepare_render, validate_storyboard_assets


def parser():
    cli = argparse.ArgumentParser(description="长视频智能浓缩与分镜生成")
    commands = cli.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="真实模型流水线：视频 → 分镜")
    run.add_argument("video", type=Path)
    run.add_argument("--output", type=Path, required=True)
    run.add_argument("--target-seconds", type=float, required=True)
    run.add_argument("--config", type=Path)
    run.add_argument("--transcript", type=Path, help="导入含正确 source_id 的转写 JSON")
    run.add_argument("--resume", action="store_true")
    doctor = commands.add_parser("doctor", help="检查当前工具和模型配置")
    doctor.add_argument("--config", type=Path)
    validate = commands.add_parser("validate", help="验证分镜及所有素材")
    validate.add_argument("storyboard", type=Path)
    validate.add_argument("--assets-root", type=Path)
    render = commands.add_parser("prepare-render", help="准备 Remotion 素材与 props")
    render.add_argument("storyboard", type=Path)
    render.add_argument("--remotion-dir", type=Path, default=Path("remotion"))
    demo = commands.add_parser("demo", help="明确标记的离线 fixture 演示")
    demo.add_argument("--output", type=Path, default=Path("runs/demo"))
    sample = commands.add_parser("make-sample", help="生成真实模型验收用的输入视频")
    sample.add_argument("--output", type=Path, default=Path("runs/real-input"))
    sample.add_argument(
        "--spoken", action="store_true", help="macOS Tingting 语音，供真实 ASR 测试"
    )
    schema = commands.add_parser("schema", help="导出跨语言 JSON Schema")
    schema.add_argument(
        "--output", type=Path, default=Path("remotion/schema/storyboard.schema.json")
    )
    return cli


def main(argv=None):
    args = parser().parse_args(argv)
    try:
        if args.command == "run":
            board = run_pipeline(
                args.video,
                args.output,
                args.target_seconds,
                load_config(args.config),
                transcript_path=args.transcript,
                resume=args.resume,
            )
            print(f"已生成 {len(board.scenes)} 个分镜：{args.output / 'storyboard.json'}")
        elif args.command == "doctor":
            config = load_config(args.config)
            report = {
                "tools": {
                    name: shutil.which(name) for name in ["ffmpeg", "ffprobe", "node", "npm", "git"]
                },
                "python": sys.version,
                "packages": {},
                "config": config.model_dump(),
            }
            for package in ["pydantic", "torch", "transformers", "modelscope", "funasr", "moviepy"]:
                try:
                    report["packages"][package] = importlib.metadata.version(package)
                except importlib.metadata.PackageNotFoundError:
                    report["packages"][package] = None
            print(json.dumps(report, ensure_ascii=False, indent=2))
        elif args.command == "validate":
            board = Storyboard.model_validate(read_json(args.storyboard))
            validate_storyboard_assets(board, args.assets_root or args.storyboard.parent)
            print(
                f"有效：{len(board.scenes)} 幕，{board.actual_duration_s:.3f} 秒，provenance={board.provenance}"
            )
        elif args.command == "prepare-render":
            print(prepare_render(args.storyboard, args.remotion_dir))
        elif args.command == "demo":
            from .demo import run_demo

            board = run_demo(args.output)
            print(
                f"fixture 演示完成（非模型质量验证）：{len(board.scenes)} 幕，{args.output / 'storyboard.json'}"
            )
        elif args.command == "make-sample":
            from .demo import create_demo_source

            print(create_demo_source(args.output, spoken=args.spoken))
        elif args.command == "schema":
            schema = Storyboard.model_json_schema()
            schema["$schema"] = "https://json-schema.org/draft/2020-12/schema"
            atomic_json(args.output, schema)
            print(args.output)
        return 0
    except (ValueError, RuntimeError, OSError) as exc:
        print(f"失败：{exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
