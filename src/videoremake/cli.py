import argparse
import importlib.metadata
import json
import math
import shutil
import sys
from pathlib import Path

from .config import load_config
from .io import atomic_json, read_json
from .media import media_info
from .models import Storyboard
from .pipeline import run_pipeline
from .render_package import prepare_render, validate_storyboard_assets


def add_run_options(command):
    command.add_argument("video", type=Path)
    command.add_argument("--output", type=Path, required=True)
    command.add_argument("--target-seconds", type=float, required=True)
    command.add_argument("--config", type=Path)
    command.add_argument("--transcript", type=Path, help="导入含正确 source_id 的转写 JSON")
    command.add_argument("--resume", action="store_true")


def add_narration_options(command):
    command.add_argument("--reference-start", type=float, required=True)
    command.add_argument("--reference-end", type=float, required=True)
    command.add_argument("--reference-text", required=True)
    command.add_argument("--cosyvoice-python", type=Path, required=True)
    command.add_argument("--cosyvoice-root", type=Path, default=Path("third_party/CosyVoice"))
    command.add_argument("--model-dir", type=Path, default=Path("models/Fun-CosyVoice3-0.5B-2512"))
    command.add_argument("--cache-dir", type=Path, default=Path(".cache/cosyvoice3/narration"))
    command.add_argument("--texts", type=Path, help="按分镜 ID 提供 narration/ spoken 的 JSON")


def parser():
    cli = argparse.ArgumentParser(description="长视频智能浓缩与分镜生成")
    commands = cli.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="真实模型流水线：视频 → 分镜")
    add_run_options(run)
    narrate = commands.add_parser("narrate", help="克隆原讲者声音并打包带旁白分镜")
    narrate.add_argument("storyboard", type=Path)
    narrate.add_argument("--video", type=Path, required=True)
    narrate.add_argument("--output", type=Path, required=True)
    add_narration_options(narrate)
    remake = commands.add_parser("remake", help="从原视频进行视觉理解、生成分镜并克隆原讲者配音")
    add_run_options(remake)
    add_narration_options(remake)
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
    web = commands.add_parser("web", help="启动本地 Web 展示与交互工作台")
    web.add_argument("--host", default="127.0.0.1", help="监听地址，局域网访问可传 0.0.0.0")
    web.add_argument("--port", type=int, default=8000, help="监听端口")
    web.add_argument("--runs-dir", type=Path, help="本地运行输出与上传目录")
    web.add_argument(
        "--extra-runs-dir",
        type=Path,
        action="append",
        default=[],
        help="额外媒体运行目录（可多次指定，用于挂载原视频、关键帧与音频）",
    )
    web.add_argument("--open", action="store_true", help="启动后自动打开浏览器")
    return cli


def remake_with_narration(args):
    from .narration import narrate, validate_narration_output

    root = args.output.resolve()
    video = args.video.resolve(strict=True)
    if video.is_relative_to(root):
        raise ValueError("原视频必须放在重制输出目录之外")
    visual = root / "visual"
    narrated = root / "narrated"
    if visual.resolve() != visual:
        raise ValueError(f"视觉结果目录不能重定向到其他位置：{visual}")
    validate_narration_output(narrated, args.cache_dir)
    if not args.cosyvoice_python.is_file():
        raise ValueError(f"找不到 CosyVoice Python：{args.cosyvoice_python}")
    for directory in (args.cosyvoice_root, args.model_dir):
        if not directory.is_dir():
            raise ValueError(f"找不到 CosyVoice 源码或权重目录：{directory}")
    if not 0 <= args.reference_start < args.reference_end or not math.isfinite(args.reference_end):
        raise ValueError("参考录音起止时间无效")
    if not args.reference_text.strip():
        raise ValueError("参考录音需要匹配的转写文本")
    source_info = media_info(video)
    streams = source_info.get("streams", [])
    if not any(stream["codec_type"] == "audio" for stream in streams):
        raise ValueError("原视频没有音轨，无法提取原讲者的参考录音")
    video_stream = next((stream for stream in streams if stream["codec_type"] == "video"), None)
    if video_stream is None:
        raise ValueError("输入文件没有视频流")
    duration = float(
        source_info.get("format", {}).get("duration") or video_stream.get("duration") or 0
    )
    if args.reference_end > duration:
        raise ValueError("参考录音起止时间超出原视频")

    run_pipeline(
        video,
        visual,
        args.target_seconds,
        load_config(args.config),
        transcript_path=args.transcript,
        resume=args.resume,
    )
    print("[narration] 按生成的分镜克隆原讲者配音", flush=True)
    narration_args = argparse.Namespace(
        **{
            **vars(args),
            "video": video,
            "output": narrated,
            "storyboard": visual / "storyboard.json",
        }
    )
    return narrate(narration_args)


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
        elif args.command == "narrate":
            from .narration import narrate

            print(narrate(args))
        elif args.command == "remake":
            print(remake_with_narration(args))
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
        elif args.command == "web":
            try:
                import uvicorn
            except ImportError as exc:
                raise RuntimeError("请先安装 Web 依赖：pip install -e '.[web]'") from exc
            from .web import WebContext, create_app
            from .web.catalog import detect_lan_urls

            ctx = WebContext.from_defaults(
                runs_dir=args.runs_dir,
                extra_runs_dirs=args.extra_runs_dir,
                host=args.host,
                port=args.port,
            )
            local_url = f"http://127.0.0.1:{args.port}"
            print(f"本地访问：{local_url}", flush=True)
            if args.host in {"0.0.0.0", "::"}:
                for url in detect_lan_urls(args.port):
                    print(f"局域网访问：{url}（手机上传 {url}/upload）", flush=True)
            if args.open:
                import threading
                import webbrowser

                threading.Timer(0.8, webbrowser.open, args=(local_url,)).start()
            uvicorn.run(
                create_app(ctx),
                host=args.host,
                port=args.port,
                log_level="info",
                limit_concurrency=256,
                backlog=2048,
                timeout_keep_alive=15,
            )
        return 0
    except (ValueError, RuntimeError, OSError) as exc:
        print(f"失败：{exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
