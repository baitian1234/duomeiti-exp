# 长视频智能浓缩与重制系统

[![CI](https://github.com/baitian1234/duomeiti-exp/actions/workflows/ci.yml/badge.svg)](https://github.com/baitian1234/duomeiti-exp/actions/workflows/ci.yml)

从中文讲解视频提取重要片段，生成可追溯的图文摘要、讲稿和分镜，再用 Remotion 制作有声浓缩视频或二维科普动画。

![牛顿实验二维卡通动画示例](docs/assets/newton-cartoon.jpg)

## 从原片到成片，如何检查处理过程

| 想检查什么 | 查看哪里 |
|---|---|
| 片段如何取舍，静态画面中的讲解会不会被漏掉 | [算法与自主实现核对表](docs/implementation.md) · [时间区间实现](src/videoremake/timeline.py) |
| 声音和画面如何对齐 | [配音时长分配](src/videoremake/narration.py#L112-L120) · [配音回归测试](tests/test_narration.py) |
| 如何按时间回查原片 | [96 个窗口的人工检测核对结果与原片定位](datasets/README.md#人工检测核对结果) · [预标注与复核工具](scripts/review_segments.py) |
| 如何复现实验并区分模型输出、编辑稿和测试 | [运行说明](docs/usage.md) · [验证记录](docs/validation.md) |

**一个容易误删讲解的例子**　牛顿实验 135–140 秒的语句没有被语义筛选选中，但仍有两句转写。时间轴模块合并所有转写和入选区间，再寻找值得补看的画面。用 `python -m pytest -q tests/test_quality_guards.py -k newton_gap` 即可从归档数据复核。

## 技术路线与实现边界

```text
原始视频
  → 分块转写，统一原片时间坐标
  → 语句评分、完整句预算选择、邻近片段合并
  → 核查未覆盖区间，以灰度帧差补选画面操作
  → 多帧理解和关键帧选择，复核实验数字和坐标轴
  → 讲稿与分镜生成，校验来源顺序并分配整数帧
  → 朗读文本规范化、语音合成、采样点与画面对齐
  → 准备渲染素材，合成有声视频
```

- **通用流水线**：真实视频到 `storyboard.json`，支持本地 Transformers 和兼容 Chat Completions 的 HTTP 模型服务；内置**无旁白画面操作候选补充**、**高分辨率数字/单位/坐标轴候选帧二次复核**、**分镜步骤单调时序校验**以及 **TTS 公式口语化规范**。
- **外部组件**。FunClip / FunASR 提供带时间戳的语音识别。默认使用未经微调的 `Qwen/Qwen3-VL-8B-Instruct` 完成语句评分、视觉理解和讲稿分镜规划。原讲者合成使用 CosyVoice3，解码和渲染使用 FFmpeg 与 Remotion。详见[依赖和素材来源](THIRD_PARTY_NOTICES.md)。
- **基础渲染器**：根据分镜加载图片、视频、文字和旁白音频。
- **牛顿实验案例**：已实现带配音的实拍浓缩版和二维卡通动画版。动画由 Codex 根据核对后的分镜编写，含角色动作、装置运动、镜头和示意图；目前不是任意题材的一键动画生成器。
- **结果边界**：模型原稿与后期编辑稿分别保存。示例素材重建复用已保存的模型结果，不冒充新一次模型推理。

## 快速开始

支持 macOS / Linux。需要 Python 3.11+、Node.js 22+、FFmpeg/ffprobe 和 Git；本地渲染需要 Chrome 或 Remotion 管理的浏览器。GPU 环境建议 Python 3.11。

```bash
git clone --branch course/implementation-audit https://github.com/baitian1234/duomeiti-exp.git
cd duomeiti-exp
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
npm --prefix remotion ci
video-remake doctor
```

### 1. 先跑离线工程演示

此入口不下载模型，使用明确标记的 fixture 检查媒体处理和分镜接口，不用于评价模型摘要质量。

```bash
video-remake demo --output runs/demo
video-remake validate runs/demo/storyboard.json
render_props=$(video-remake prepare-render runs/demo/storyboard.json)
npm --prefix remotion run render -- --props "$render_props" --output out/demo.mp4
```

也可运行 `npm --prefix remotion run studio` 查看三个 Remotion 组合；内置默认 props 仅用于布局预览。

### 2. 对自己的视频运行真实模型

按 [GPU 环境与运行](docs/gpu-setup.md) 安装 CUDA/PyTorch 与模型依赖，然后运行：

```bash
python scripts/setup_funclip.py
python scripts/download_models.py --config configs/lab-gpu.yaml
python -m videoremake.gpu_scheduler --status runs/gpu-queue.json -- \
  video-remake run /path/to/input.mp4 \
  --output runs/my-video --target-seconds 90 \
  --config configs/lab-gpu.yaml --resume
```

`configs/lab-gpu.yaml` 是本地 CUDA 推理示例，不包含连接信息。HTTP 服务配置见 `configs/http.example.yaml`。输入、配置或目标时长改变时使用新输出目录。

若需要**串联视觉理解与原讲者音色克隆配音**（Fun-CosyVoice3-0.5B-2512），可使用统一的 `remake` 入口（支持共享多卡环境下的 `VIDEO_REMAKE_MAX_MEMORY` 纯显存限额分片，详见 `configs/rtx4090-split.example.yaml` 与 `scripts/run_pilot_split.example.sh`）：

```bash
video-remake remake /path/to/input.mp4 \
  --config configs/rtx4090-split.example.yaml \
  --output runs/my-remake --target-seconds 90 \
  --reference-start 43.7 --reference-end 48.78 \
  --reference-text "使轨道水平，将滑车置于轨道上方。" \
  --cosyvoice-python .venvs/cosyvoice3/bin/python \
  --cosyvoice-root third_party/CosyVoice \
  --model-dir models/Fun-CosyVoice3-0.5B-2512 \
  --resume
```

### 3. 复现牛顿案例与二维动画

仓库保存了经脱敏的原始模型结果和后期制作计划；原视频、模型权重和独立配音文件需另行准备。仓库已附一份牛顿实验实测 MP4。

```bash
# 下载约 21 MB 的公开原视频并检查 SHA256，重建已有案例素材；不调用模型
python scripts/restore_newton_example.py --download

# 生成中文配音、36 条同步字幕和实拍制作稿；TTS 需要网络
python -m pip install -e '.[production]'
python scripts/build_newton_production.py \
  --plan examples/nycu-newton/production-plan.json \
  --output runs/nycu-newton-production

# 复用旁白，准备二维动画时间轴和素材包
python scripts/prepare_newton_cartoon.py
cartoon_props=$(python -c 'import json; print(json.load(open("runs/nycu-newton-cartoon/render-props.json"))["path"])')
npm --prefix remotion run render -- --props "$cartoon_props" --output out/newton-cartoon.mp4
```

已有原视频时，用 `restore_newton_example.py --video /path/to/source.mp4` 代替 `--download`。所有输出目录应是新的；不会覆盖原片或已有模型结果。详见[实拍案例](docs/newton-production.md)和[二维动画](docs/newton-cartoon.md)。

### 4. 启动本地 Web 展示与交互工作台

支持单端口运行（FastAPI + React 静态构建），适用于本机 HDMI 演示、同一局域网多设备访问及手机扫码上传视频：

```bash
python -m pip install -e '.[web]'
# 若修改了前端源码，先构建静态文件：
npm --prefix web ci && npm --prefix web run build

# 仅本机访问（自动打开浏览器）
video-remake web --open

# 局域网与手机扫码传片模式（可挂载本地原视频/音频运行目录）
video-remake web --host 0.0.0.0 --port 8000 --extra-runs-dir runs
```

## 代码结构

```text
datasets/                   两部实验原片的来源清单、信号测量、人工核对结果和逐窗依据
src/videoremake/             Python 流水线、模型接入、CosyVoice3 配音、Web 后端与数据契约
web/                        React + TypeScript 交互展示与实时校验前端（`web/dist/` 为构建产物）
scripts/                    安装、部署、案例重建、配音、双卡分片与动画准备入口
configs/                    CUDA / RTX 4090 分片 / HTTP 配置示例
examples/nycu-newton/        来源信息、早期模型快照、后期制作计划与 2026-11-30 端到端实测成片
presentations/              课程各阶段汇报 PPT（含内嵌新视频更新版与中期汇报版）及示意图
remotion/src/               三种视频组合与共享校验
  cartoon/art/              实验室、角色、装置和绘图组件
  cartoon/scenes/           六章动画和共用舞台组件
  cartoon/motion.ts         运动和时间轴规则
tests/                      Python 单元与真实 FFmpeg 集成测试
remotion/tests/             分镜、动画运动和渲染输出保护测试
docs/                       接口、架构、环境、案例、验证与课程题目说明
```

运行数据放在 `runs/`；渲染产物放在 `remotion/out/`。依赖、模型、缓存、凭据和本地运行记录均被 Git 排除。

## 输出与接口

每次真实运行保存语音 JSON/SRT、入选片段、关键图片、图文摘要、讲稿、分镜及恢复检查点。原片时间用秒，成片时间用整数帧；素材保持相对路径，输出总帧数与目标时长一致。

| 文档 | 内容 |
|---|---|
| [运行与分镜接口](docs/usage.md) | 命令、配置、时间坐标、JSON 字段与恢复行为 |
| [架构](docs/architecture.md) | 模块职责、数据流与三种渲染组合 |
| [GPU 环境](docs/gpu-setup.md) | 依赖、模型、调度、远程部署与故障排查 |
| [实拍制作](docs/newton-production.md) | 审稿、配音、字幕与剪辑 |
| [二维动画](docs/newton-cartoon.md) | 角色、动作、场景与重渲染 |
| [验证记录](docs/validation.md) | 已运行的案例、检查和实际限制 |
| [2026-11-30 实测报告](examples/nycu-newton/pilot-2026-11-30/README.md) | `remake` 全链路实测数据、成片 `final.mp4` 与验收发现 |
| [课程汇报材料](presentations/README.md) | 更新版 PPT（内嵌新视频）、中期汇报 PPT 与示意图索引 |
| [开发指南](CONTRIBUTING.md) | 格式化、测试和新增场景 |

## 开发检查

```bash
ruff check src scripts tests
ruff format --check src scripts tests
python -m pytest -q
npm --prefix remotion run format:check
npm --prefix remotion test
npm --prefix remotion run typecheck
python -m build
```

GitHub Actions 执行 CPU 测试、格式检查、类型检查和打包，不下载模型、不调用 TTS、不启动 GPU 任务。

## 来源

[FunClip](https://github.com/modelscope/FunClip) 固定提交保存在 `third_party.lock.json`；模型来自 [ModelScope](https://modelscope.cn/models/Qwen/Qwen3-VL-8B-Instruct)，视频渲染使用 [Remotion](https://www.remotion.dev/)。牛顿案例原片来自 [NYCU OCW](https://ocw.nycu.edu.tw/?post_type=course_page&p=45402)，保留原课程署名和 CC BY-NC-SA 3.0 标注。各类代码、模型与素材的来源边界见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
