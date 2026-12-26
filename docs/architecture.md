# 架构与模块职责

## 数据流

`pipeline.run_pipeline()` 接收原视频、目标秒数和 `PipelineConfig`，按阶段生成检查点。模型输入中的转写和画面属于待分析数据，不能作为系统指令执行。

| 阶段 | 实现 | 输出 |
|---|---|---|
| 媒体探测 | `media.py` | 文件 SHA256、时长、分辨率、帧率 |
| 识别 | `asr.py` → 官方 FunClip `VideoClipper.recog()` | `Transcript`、SRT |
| 筛选 | `prompts.py`、`providers.py`、`timeline.py` | 真实句子 ID、重要性和 `Clip` |
| 画面补选 | `timeline.py`、`media.py`、`pipeline.py` | 在完整转写和入选片段都未覆盖的区间中筛出高变化候选 |
| 裁剪与候选帧 | FFmpeg / `media.py` | MP4、带原片时间的 JPG |
| 图文理解 | Qwen-VL 多帧输入 | 摘要、画面描述、选中关键帧 |
| 讲稿与分镜 | 全部已选摘要直接进入 LLM | `Storyboard`、讲稿 |
| 素材打包 | `render_package.py` | 独立 public 目录、Remotion props |
| 后期 | `production.py`、制作脚本与 Remotion | 配音、字幕、实拍剪辑或动画 |

`providers.py` 提供 Transformers 与 HTTP 两种后端。模型输出经过 JSON、Pydantic 与来源引用校验；有限次数修复失败后保留错误，不能以伪造结果替代真实推理。

## 时间与恢复

- 原视频区间以秒表示；ASR 毫秒在入口统一转换。
- 片段内图片时间由原片绝对时间与片段起点关联。
- 分镜使用整数帧，按最大余数法分配，满足总帧数等于 `round(target_seconds * fps)`。
- 只保留完整句子；预算不足不会把完整转写附到半句视频上。
- `RunStore`（`pipeline.py`）保存输入/配置指纹及阶段文件哈希。只有指纹一致、依赖和文件有效才复用阶段。
- 人工校对的制作稿放在独立目录，不作为原始模型运行的恢复检查点。

## 三种视频组合

| 组合 | 使用条件 | 画面实现 |
|---|---|---|
| `VideoRemake` | 通用 `Storyboard` | 图片/视频模板，文字分页与可选音频 |
| `NewtonProduction` | props 含 `production` | 牛顿案例实际镜头、标题、示意与同步字幕 |
| `NewtonCartoon` | props 含 `cartoon` | 牛顿案例六章二维动画，复用配音与字幕 |

`CartoonVideo.tsx` 编排章时间轴、字幕和音效。`cartoon/art/` 管理可复用绘图，`cartoon/scenes/` 管理章内动作，`motion.ts` 管理物理示意及时间规则。原片资产在动画制作数据中作为来源引用保留，卡通组合不会显示它们。

## 后期与案例重建

`remake` 将通用流水线的 `visual/storyboard.json` 交给 `narration.py`，调用独立的 CosyVoice3 环境合成声音，按实际采样数调整分镜时长，写入 `narrated/`。渲染仍需单独执行。只需已有分镜配音时可直接使用 `narrate`。

`scripts/review_segments.py` 从独立的原片路径计算复核表，不调用模型，不修改生产选段。信号计算与在线补选的差异见[实现索引](implementation.md)。

`build_newton_production.py` 读取审阅后的 `production-plan.json`，生成 TTS 和词级时间边界。音频变速与字幕使用同一映射，48 kHz 采样数保证音频与幕长对齐。`prepare_newton_cartoon.py` 复制已验证的旁白，再添加原创提示音和动画计划。

`example.py` 与 `restore_newton_example.py` 通过原片 SHA256 校验和版本化快照重建案例媒体。它不重新调用 ASR/LLM，不产生伪造的 `state.json`；`rebuild.json` 明确记录 `model_inference_performed=false`。

## 文件保护

素材必须位于各运行目录内，拒绝绝对资产路径、路径越界和不正确的素材引用。渲染器禁止将原片、props 或打包素材作为输出目标，也检查符号链接和硬链接。覆盖已有成片必须显式传入 `--overwrite`。
