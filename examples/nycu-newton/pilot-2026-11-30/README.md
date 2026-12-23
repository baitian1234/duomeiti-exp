# 2026-11-30 端到端实测与验收记录（FunASR + Qwen3-VL-8B + Fun-CosyVoice3）

本目录保存 2026-11-30 使用统一命令 `video-remake remake` 在 RTX 4090 GPU 环境上完成的全链路真实模型实测快照与 Remotion 渲染成片，用于与早期 `model-output/`（2026-11-04）及手工核对的二维卡通版对照。

> 所有 JSON 中的输入路径均已脱敏为相对路径 `nycu-newton-source.mp4`；所有模型原稿均按实测结果原样保留，未改写模型摘要或分镜文本。

## 目录内容

- `final.mp4`：Remotion 渲染导出的最终 90 秒有声成片（`1920×1080`，`30 fps`，H.264 + AAC 48 kHz，`7.23 MB`，`90.005s`）。
- `visual/`：视觉理解阶段产物（`transcript.json`、`selection.json`、`clips.json`、`analyses.json`、`storyboard.json`、`script.md`）。
- `narrated/`：`Fun-CosyVoice3-0.5B-2512` 零样本原讲者音色克隆配音后的便携分镜与配音清单（`storyboard.json`、`narration.json`、`script.md`）。

## 运行规模与音频核验

| 阶段 | 模型 / 工具 | 实测结果 |
|---|---|---|
| 语音转写 | FunClip / FunASR (CPU) | `279.01s` 原片耗时 `19.9s`，输出 **53 句**带时间戳转写 |
| 语义筛选与切片 | Qwen3-VL-8B + FFmpeg | 筛选 **23 个**片段（累计 `227.36s`） |
| 多模态理解 | Qwen3-VL-8B (RTX 4090) | 23/23 片段完成图文摘要，抽取 **68 张**带原片时间戳关键帧 |
| 分镜规划 | Qwen3-VL-8B (双卡限额分片) | 一次性通过校验，生成 **10 幕 × 9.00s = 90.000s**（`101` 个素材） |
| 原讲者音色克隆 | Fun-CosyVoice3-0.5B-2512 | 参考音频 `43.70s–48.78s`（`5.08s`），生成 10 段 `24 kHz` 单声道 WAV，RTF `0.62–0.74` |
| 本地校验与渲染 | `validate` + `prepare-render` + Remotion | `validate` 一次通过，渲染 `2700` 帧导出 `final.mp4`，抽检 4 帧画面/字幕/时间戳正常 |

### 10 幕克隆配音质量抽检

| 分镜 | 槽位时长 | 实测语音时长 | 采样率/声道 | 峰值幅度 | RMS 响度 | 来源片段 |
|---|---:|---:|---|---:|---:|---|
| `scene_0001` | 9.00s | 4.60s | 24 kHz / 1ch | 0.435 | -24.9 dB | `clip_0001` |
| `scene_0002` | 9.00s | 5.83s | 24 kHz / 1ch | 0.554 | -26.8 dB | `clip_0006` |
| `scene_0003` | 9.00s | 4.68s | 24 kHz / 1ch | 0.505 | -24.3 dB | `clip_0008` |
| `scene_0004` | 9.00s | 4.84s | 24 kHz / 1ch | 0.666 | -24.0 dB | `clip_0004` |
| `scene_0005` | 9.00s | 3.96s | 24 kHz / 1ch | 0.538 | -23.7 dB | `clip_0011` |
| `scene_0006` | 9.00s | 7.12s | 24 kHz / 1ch | 0.439 | -25.3 dB | `clip_0013` |
| `scene_0007` | 9.00s | 4.56s | 24 kHz / 1ch | 0.505 | -25.1 dB | `clip_0014` |
| `scene_0008` | 9.00s | 5.92s | 24 kHz / 1ch | 0.379 | -26.2 dB | `clip_0016` |
| `scene_0009` | 9.00s | 7.96s | 24 kHz / 1ch | 0.609 | -25.6 dB | `clip_0019` |
| `scene_0010` | 9.00s | 8.40s | 24 kHz / 1ch | 0.606 | -25.3 dB | `clip_0022` |

## 实测定位的问题与 2026-12-23 闭环修复验证

针对初版实测定位的 3 类核心问题（对应报告 7.2 节后续验证重点），项目已在代码层完成闭环修复并在本 279.01s 牛顿实验原视频上完成复测（结构化凭证见 [verification-v2.json](verification-v2.json)）：

1. **无旁白操作覆盖（已修复）**：
   - 在 `media.py` / `timeline.py` / `pipeline.py` 中新增无旁白区间视觉变化检测（`find_silent_gaps` + `measure_span_visual_change` + `merge_visual_gap_clips`）。
   - 在 279.01s 牛顿原视频上实测：精准捕获此前被纯语音预筛漏掉的 **`[79.31s–89.32s]`（10.00s，视觉变化度 `19.18`）** 与 **`[268.30s–279.01s]`（10.71s，视觉变化度 `11.31`）**，同时滤除低变化静默段 `[134.81s–140.83s]`（`6.74 < 8.0`）；核心片段覆盖由 **23 段 / `227.36s`（81.5%）提升至 25 段 / `248.08s`（88.9%）**。
2. **步骤顺序检查（已修复并重渲染 `final.mp4`）**：
   - 在 `timeline.py` / `prompts.py` / `pipeline.py` 中新增分镜时间序强制校验（`validate_scene_chronology`）与确定性重排工具（`reorder_scenes_chronologically`）。
   - 复测精准拦截了初版中 `scene_0004（clip_0004 校正轨道水平，42.34s）` 排在 `scene_0003（clip_0008 细线跨滑轮，89.63s）` 之后的倒置错误；当前 `narrated/storyboard.json` 与 `final.mp4` 已按正确实验步骤顺序（`clip_0001 → clip_0004 校正水平 → clip_0006 组装 → clip_0008 跨滑轮 → ... → clip_0022`）完成重排与重新渲染。
3. **数字、单位、坐标轴与控制变量候选帧复核 + 公式口语化（已修复）**：
   - 在 `models.py` / `prompts.py` / `providers.py` / `pipeline.py` 中新增高分辨率二次复核通道（`needs_detail_verification` + `detail_verification_prompt` + `DetailVerificationResponse`，默认 `verify_max_pixels=786432`），专门核对小数点位、图表横纵轴原文与对照实验控制变量。
   - 在实测 23 个片段中自动命中 16 个含数值/图表/变量的片段，**100% 覆盖初版全部 4 个典型误读片段（`clip_0012`、`clip_0017`、`clip_0022`、`clip_0023`）**。
   - 在 `narration.py` 新增 `normalize_spoken_text()`，自动将字幕中的原始公式与单位转为自然中文口语送入 CosyVoice3（例如 `scene_0006` 的 `M = m1 + m2 + 4.5g` → `M等于m一加m二加4.5克`），同时保持画面字幕公式清晰可读。
