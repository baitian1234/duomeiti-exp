# 运行与分镜接口

## 输入和配置

输入为带音轨的视频文件。先运行 `video-remake doctor --config configs/lab-gpu.yaml` 查看 FFmpeg、Python 包和模型配置。服务器运行真实模型，本机可使用 HTTP 配置连接已部署服务，或只渲染已有结果。

常用配置：

| 字段 | 含义 |
|---|---|
| `asr.chunk_seconds` | 长音频识别分块长度；时间戳会加回原始偏移 |
| `asr.language` | `zh` 或 `en` Paraformer 模型 |
| `language.model_path` | 复用的本地文本模型目录 |
| `vision.model` / `model_path` | ModelScope 模型 ID 或已下载 Qwen-VL 目录 |
| `selection_multiplier` | 入选素材时长预算相对成片目标的倍数 |
| `max_clip_seconds` | 单段素材上限，默认 45 秒 |
| `detect_silent_gaps` | 默认开启。根据完整 ASR 句子和选段找未覆盖区间，无法排除语音漏识别 |
| `min_silent_gap_seconds` | 对扣除所有转写区间后的每个连续空档单独计时，默认 6 秒 |
| `silent_gap_change_threshold` | 默认灰度变化阈值 8.0，与离线复核表的 RGB 指标分别计算 |
| `max_silent_gap_clips` | 最多补选 6 段，按视觉变化得分排序 |
| `frames_per_clip` | 每段候选图片数，默认 5 |
| `max_context_chars` | 文本上下文预算，超过时报错 |
| `max_new_tokens` | 单次输出上限，截断时明确提示 |

HTTP 模型 API Key 只从配置所指向的环境变量读取，不能写入 YAML。模型输出的 JSON 会做结构与来源校验，最多尝试修复两次。

## 时间坐标

1. `start_s/end_s`、`source_start_s/source_end_s`、`source_time_s` 均为原视频绝对秒。
2. `clip_time_s` 是裁剪片段内的相对秒；关键图片满足 `source_time_s = clip.start_s + clip_time_s`（毫秒舍入误差除外）。
3. `start_frame/duration_frames` 属于成片时间轴。所有幕连续，总帧数等于 `round(target_duration_s * fps)`。

## 分镜字段

`storyboard.json` 保存 `sources`、`clips`、`assets` 和 `scenes`。每幕必须包含：

| 字段 | 用途 |
|---|---|
| `id` | 唯一分镜编号 |
| `narration` | 当前分镜的讲解文本 |
| `visual_description` | 给后续 Codex 的画面布局和展示说明 |
| `animation_description` | 自然语言动画与转场说明 |
| `layout` | 当前模板执行的布局：title/image/video/split/quote |
| `animation` | 当前模板执行的效果：fade/slide/zoom/none |
| `asset_ids` / `primary_asset_id` | 所引用素材及主要视觉素材 |
| `source_clip_ids` | 对应的原视频片段 |
| `duration_s` | 按整数帧换算的实际秒数 |
| `start_frame` / `duration_frames` | 精确成片帧时间 |
| `narration_audio_id` | 可选旁白音频，需与分镜时长对齐 |

图片整幕展示；视频从裁剪文件的 0 秒播放且静音，超过幕长截断，不足幕长保持末帧。基础模板的文字会分页展示。自然语言动画描述保留给后续定制代码，不能把任意描述误认为已有对应动画实现。

Python `models.py` 为类型来源，`video-remake schema` 导出 `remotion/schema/storyboard.schema.json`。修改协议后重新导出并运行两端测试。

## 导入已校对转写

`run --transcript path.json` 可以跳过 ASR。转写必须符合 `Transcript` 类型，`source_id` 和 `duration_s` 与 `probe_video` 输出一致；句子有唯一 ID、真实秒级时间戳和原文。导入只改变识别来源，不自动代表通过真实 ASR 验收。

## 错误与恢复

比较新旧规则时使用不同的输出目录，保留原始模型稿。网页实时扫描在能找到匹配转写时采用相同的排除逻辑，结果的 `basis` 为 `transcript_and_clips`。缺少转写的旧案例以 `clips_only` 表示选段空档。未挂载原片时 `live_computed=false` 表示历史记录。上传文件的快速扫描只测固定窗口的画面变化。详见[预标注工具使用方法](../datasets/README.md)。

错误阶段和原因保存在 `state.json`。修复环境或服务后使用完全相同的命令加 `--resume`。产物缺失或哈希不符会重建相关阶段；上游内容变化后依赖它的下游阶段重新计算。

若主动修改分镜用于制作，先运行 `video-remake validate storyboard.json`，再 `prepare-render`；不要把人工编辑的成片方案当作原流水线缓存恢复执行。
