# 验证记录

记录日期：2026-11-04。这里只记录实际执行过的检查；模型原稿、缓存示例、fixture 和后期成片分别说明。

## 发布整理检查

| 检查 | 实际结果 |
|---|---|
| Python 测试 | 49 passed |
| TypeScript 测试 | 15 passed |
| Ruff / Prettier / TypeScript | 通过 |
| Python 打包 | sdist、wheel 构建通过 |
| 干净导出安装 | 独立 venv 与 npm ci 安装通过，49 项 Python / 15 项 TS 与 fixture 演示复查通过 |
| 动画模块拆分 | 10 个代表场景的 SVG 输出与拆分前逐字一致 |
| 牛顿缓存示例重建 | 原片 SHA256 校验通过，21 个片段与所需图片重建完成；没有重新推理 |
| npm 依赖审计 | Ajv 更新至 8.20.0 后，安装审计报告 0 个已知问题 |

结构化记录见 [validation-receipt.json](validation-receipt.json)。GitHub Actions 的后续结果以仓库 Actions 页面为准，不能把本机检查写成已运行的远端 CI。

## 真实模型案例

输入是 NYCU OCW 的 279.01 秒中文牛顿第二运动定律实验讲解。真实 FunClip/FunASR 生成 53 条带时间戳的转写，筛选出 21 个片段，并完成 21 份 Qwen-VL 图文摘要。最终模型分镜为 12 幕、90 秒。

首次运行的最终分镜因主画面 ID 与素材列表不一致而失败，耗时 979.372 秒、峰值 24,370 MiB。精确化错误反馈后，复用已完成的早期阶段，只重跑最终规划，225.104 秒完成，峰值 22,998 MiB。该时长不是一个从头运行的端到端性能指标。两次均未超过当时明确授权的 28 GiB 上限。

模型摘要存在可见误读，例如电子秤读数、小字图表名称和两组实验控制条件。原始结果保存在 `examples/nycu-newton/model-output/`，后期按原片核对并单独记录修正，不能把后期稿冒充模型直接输出。

## 两种实际成片

| 版本 | 实际输出 |
|---|---|
| 实拍浓缩版 | 6 章、22 镜头、36 条字幕；20,704,870 字节 |
| 二维卡通版 | 6 章连续动画、复用旁白/字幕与原创提示音；24,242,017 字节 |

两版均为 1920×1080、30 fps、2700 视频帧、H.264 + AAC，视频轨精确 90 秒；AAC 封装尾部补齐使容器显示 90.005 秒。完整 FFmpeg 解码通过，并抽查每章画面与结尾。动画验证还检查两端等位移、恒定绳长、固定总质量、试次回位连续性，以及与五次测量一致的图点数。

这些是工程、来源和媒体正确性检查，不是外部人工质量评分；单个约四分半钟案例不能代表全部长视频。初期 31 秒合成测试输入只用于检查基础接入，不作为本案例的真实素材或摘要质量证据。

## 2026-11-30 端到端音色克隆复现与验收

在 8× RTX 4090（24 GB）共享服务器上使用统一入口 `video-remake remake` 完成完整实测（FunClip/FunASR + Qwen3-VL-8B-Instruct + Fun-CosyVoice3-0.5B-2512），并于本地 Windows 环境完成 `validate`、`prepare-render` 与 Remotion 渲染。

- **端到端产出**：`279.01s` 原片经 FunASR 转写 `53` 句（`19.9s`）→ 筛选 `23` 片段（`227.36s`）→ Qwen3-VL-8B 抽取 `68` 张关键帧 → 分镜规划 `10` 幕 × `9.00s` = `90.000s` → CosyVoice3 零样本原讲者音色克隆（参考窗口 `43.70s–48.78s`，`24 kHz` 单声道 WAV 峰值 `0.379–0.666`、RMS `-26.8 ~ -23.7 dB`，无静音无削波）→ Remotion 渲染 `final.mp4`（`1920×1080`，`30 fps`，`7.23 MB`，`90.005s`）。
- **显存与工程验证**：通过 `VIDEO_REMAKE_MAX_MEMORY="0:10.5GiB,1:9.5GiB"` 与 `VIDEO_REMAKE_NO_MEM_FRACTION=1` 在无空闲整卡的共享环境下纯显存完成 `StoryboardDraft` 推理；本地 Python 测试扩展至 **57 项全部通过**（含跨平台文件锁、`narrate`/`remake` 与多卡显存解析单测）。
- **详细验收发现**：4 类视觉误差（电子秤 `393.8g → 39.38克`、`clip_0017` 纵轴误判为 `力（N）`、`clip_0022/23` 控制变量混淆、`79.3–89.3s` 无旁白演示漏检）与 2 类分镜/配音优化点均完整记录在 [pilot-2026-11-30/README.md](../examples/nycu-newton/pilot-2026-11-30/README.md)。

## 2026-12-23 质量闭环修复与复测（无旁白覆盖 · 步骤顺序 · 数值/坐标轴复核）

针对验收记录中提出的三大改进点，已完成生产代码闭环并在 279.01s 牛顿实验原片及自动化测试套件上完成复测：

| 改进项 | 实现模块 | 实测 / 复测结果 |
|---|---|---|
| 无旁白画面操作候选补充 | `media.py`、`timeline.py`、`pipeline.py` | 捕获牛顿原片 `[79.31s–89.32s]`（变化度 `19.18`）与 `[268.30s–279.01s]`（`11.31`），滤除静态段 `[134.81s–140.83s]`（`6.74`）；覆盖率由 **81.5%（23 段）提升至 88.9%（25 段）** |
| 前后依赖步骤顺序校验 | `timeline.py`、`prompts.py`、`pipeline.py` | 拦截 `scene_0004 (42.34s)` 倒置于 `scene_0003 (89.63s)` 之后的顺序错误，支持 LLM 自动重试修复与确定性重排；已重渲染顺序正确的 90s `final.mp4` |
| 数字/单位/坐标轴高分辨复核 | `models.py`、`prompts.py`、`providers.py`、`pipeline.py` | 新增 `DetailVerificationResponse` 二次复核通道（`verify_max_pixels=786432`），在 23 段中命中 16 段、**100% 覆盖全部 4 个历史误读片段（`clip_0012`/`0017`/`0022`/`0023`）** |
| 公式与单位口语规范化 | `narration.py` | `normalize_spoken_text` 自动将 `M = m1 + m2 + 4.5g` 转为 `M等于m一加m二加4.5克` 送入 CosyVoice3，画面字幕保持标准公式 |
| 自动化回归测试 | `tests/test_quality_guards.py` 等 | Python 测试扩充至 **63 passed**，Ruff check / format 与 JSON Schema 全部通过 |

结构化复测凭证见 [verification-v2.json](../examples/nycu-newton/pilot-2026-11-30/verification-v2.json)。

## 转写区间修正与复核表

上述 12 月 23 日的候选统计是旧规则归档。“静态段”只代表当时灰度变化值低，不能证明没有讲解。新分支用全部转写排除已有语句，牛顿样例待分析空档从 3 段降至 2 段，绳波实验开头候选区间从 46.35 秒缩至 11.36 秒。[对照方法及输入](implementation.md)给出了详细边界。

[人工检测核对记录](../datasets/README.md#人工检测核对结果)覆盖牛顿实验 56 个窗口和绳波实验 40 个窗口。项目小组共同核对后沿用原有剪辑判断，共保留 46 个、压缩 41 个、删除 9 个。音频活跃比例、帧差和 55 个候选切点仍为程序测量值。窗口核对记录未用于计算独立标注一致性或镜头边界精度。

## 重复执行

```bash
ruff check src scripts tests
ruff format --check src scripts tests
python scripts/review_segments.py check --require-reviewed
python -m pytest -q
npm --prefix remotion run format:check
npm --prefix remotion test
npm --prefix remotion run typecheck
python -m build
```

媒体复现与真实模型运行步骤见主 README。测试不需要模型权重或 GPU。
