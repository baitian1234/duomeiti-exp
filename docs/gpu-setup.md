# GPU 环境、部署与运行

## 环境准备

真实模型在支持 CUDA 的 Linux 环境运行；CPU 核心逻辑、离线 fixture 和 Remotion 可以在本机运行。`configs/lab-gpu.yaml` 是 CUDA 配置示例，文件名不代表绑定某台服务器。

先在独立环境中准备与服务器 CUDA 匹配的 PyTorch、torchaudio、torchvision，再安装本项目依赖。验证过的一组组合为 Python 3.11、torch/torchaudio 2.5.1、torchvision 0.20.1、Transformers 4.57.6、huggingface_hub 0.36.2、NumPy 1.26.4、FunASR 1.4.20。模型只推理，不微调。

```bash
python3.11 -m venv .venv
source .venv/bin/activate
# 在此独立环境安装与 CUDA 匹配的 PyTorch 相关包
python -m pip install -r requirements-gpu.txt
python scripts/setup_funclip.py
video-remake doctor --config configs/lab-gpu.yaml
python scripts/download_models.py --config configs/lab-gpu.yaml
```

已有兼容环境可通过 `--system-site-packages` 只读复用 PyTorch，将覆盖依赖安装到项目 venv；不要为了本项目升级或卸载共享环境中的软件。

模型权重放在 `models/`，FunClip 源码放在 `third_party/`，均不提交到 Git。FunClip 固定提交见 `third_party.lock.json`。自定义路径配置放在已忽略的 `configs/local/`。

## 调度与显存

```bash
python -m videoremake.gpu_scheduler --status runs/gpu-queue.json -- \
  video-remake run /path/to/input.mp4 --output runs/my-video \
  --target-seconds 90 --config configs/lab-gpu.yaml --resume
```

默认调度每 120 秒检查一次，首次空闲后继续观察至少 120 秒，在 GPU 锁内复查，并以 UUID 绑定 `CUDA_VISIBLE_DEVICES`。不得把他人任务之间的短间隔当作整卡空闲，也不能停止其他用户进程。

`cuda_memory_limit_gib` 控制单模型进程配额，额外预留 2 GiB。只有已经明确获准共享 GPU 的单次任务才使用 `scripts/validate_gpu.py --authorized-shared-run`；该入口要求准确的 GPU UUID、原视频、输出目录和目标时长，并监测自身总显存。一次历史验收授权不构成后续任务的长期授权。

## 远程同步

先在 SSH 配置中设置自己的主机别名，再显式传入项目目录：

```bash
python scripts/deploy_remote.py --host your-gpu-server \
  --remote-dir /srv/duomeiti-exp --dry-run
python scripts/deploy_remote.py --host your-gpu-server \
  --remote-dir /srv/duomeiti-exp
```

同步不使用 `--delete`，排除依赖、模型、运行结果、凭据和本地档案。原视频和个人配置另行传入服务器。不要修改正在运行的推理 worker 的源码；当前任务结束后再部署下一版。

## 故障排查

- 找不到 FFmpeg：在当前系统安装 `ffmpeg` 和 `ffprobe`，用 `video-remake doctor` 复查 PATH。
- 依赖冲突：按 `requirements-gpu.txt` 的交集范围安装到项目 venv，勿修改共享基础环境。
- CUDA 内存不足：减少候选帧/像素、使用更小模型或等待可用卡；不能关闭其他人的任务。
- 模型 JSON 失败：检查日志中的具体分镜/素材 ID；允许有限次数修复，失败后保留错误。
- 输入/配置指纹不一致：使用新输出目录；不要手改检查点来强行复用。
- 任务等待整卡空闲：这是排队状态，不是模型验收成功。

HTTP 后端读取 `VIDEO_REMAKE_TEXT_API_KEY` / `VIDEO_REMAKE_VISION_API_KEY` 等配置指定的环境变量。仓库不含密钥，程序不会自动加载 `.env` 文件；请由启动环境提供变量。
