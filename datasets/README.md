# 视频片段预标注与复核

这套表格供组员沿原片时间定位需检查的区间。生成器只读取视频像素和音频采样点，运行时不读取模型选段、字幕或分镜。原片均来自 NYCU OCW 電子物理系普物教學小組，沿用项目记录的 CC BY-NC-SA 3.0 署名。只附测量结果和[来源清单](manifest.json)，不再分发原始音视频。

| 实验与来源 | 原片秒数 | 5 秒窗口 | 候选切点 | 人工复核 |
|---|---:|---:|---:|---:|
| [牛顿第二定律](https://www.youtube.com/watch?v=gBmomABLBMc) · [CSV](annotations/newton.csv) | 279.011 | 56 | 24 | 0 |
| [绳波](https://www.youtube.com/watch?v=A0i-ZfN-d2k) · [CSV](annotations/wave.csv) | 195.350 | 40 | 31 | 0 |
| 合计 | 474.361 | 96 | 55 | 0 |

**96 行全部为程序预标注，尚无独立人工真值。** 55 个候选点可能含转场过程中连续触发的多个点。它们不代表实际镜头数量，不能用于给同一算法计算查准率或查全率。

## 先看三个容易误判的窗口

| 原片区间 | 音频活跃比例 | 最大 RGB 帧差 | 复核时看什么 |
|---|---:|---:|---|
| 牛顿 80–85 秒 | 0.0% | 10.361 | 音量低时是否仍在示范操作？ |
| 牛顿 135–140 秒 | 65.6% | 139.915 | 转写有两句操作说明。核实画面跳变与语义选段的关系。 |
| 绳波 80–85 秒 | 49.2% | 1.220 | 画面几乎不变时是否仍在讲解？ |

## 生成与检查

从仓库根目录执行，需先安装项目。仅检查表格时不需要 FFmpeg、原视频、模型或 GPU。

```bash
python scripts/review_segments.py check
python scripts/review_segments.py prepare /path/to/lecture.mp4 --output runs/review/lecture.csv
```

`prepare` 使用 FFmpeg 解码，不覆盖已有文件。每 5 秒一行，保留尾部不足 5 秒的区间。临时 RGB 和 PCM 文件随处理结束清除。原始测量环境使用 FFmpeg 4.4.2。解码器、缩放和容器时长取值不同可能导致末位差异。可用 `shasum -a 256` 或 `sha256sum` 与清单中的完整原片指纹比对。

| 字段 | 解释 |
|---|---|
| `start_s, end_s` | 原片秒，区间左闭右开。边界上的切点归入后一行。 |
| `source_id` | 原片 SHA256 的前 12 位加 `source_` 前缀。 |
| `active_ratio` | 处于活跃音频块的采样点占比，0 至 1。无采样时留空。声音可能来自环境或音乐。 |
| `peak_mad, peak_hist` | 最大 RGB 平均绝对差与最大颜色直方图距离。缺少可比较帧时留空。 |
| `cuts_s` | 满足双条件的候选时刻，空格分隔，采样间隔 0.25 秒。 |
| `review_status` | 默认 `pending`，人工检查后才可设为 `reviewed`。 |
| `decision, reviewer, note` | 保留 `keep`、压缩 `shorten` 或删除 `remove`，并记录复核人代号及依据。 |

## 如何给评测组使用

1. 将清单和两张表复制到 `runs/review/`，保留相对目录。只修改副本的复核字段，保存为 UTF-8 CSV。
2. 回看窗口和前后文，优先保留新知识、关键读数和无讲解的有效操作。证据不足时保留待复核状态。在表中填写判断、复核人和理由后再变更状态。
3. 用 `python scripts/review_segments.py check runs/review/manifest.json --require-reviewed` 检查来源标识、覆盖范围、窗口连续性和复核字段。对未复核的仓库样例，严格检查应当失败。它只校验记录的完整性，无法证明复核人确实观看过视频。
4. 如需评价镜头边界，另请评测者在不看候选点的情况下完整观看测试片段并独立记时。窗口保留决定和镜头边界是不同的评测目标。

算法见[实现索引 D1、D2](../docs/implementation.md)，测试见[预标注测试](../tests/test_annotation.py)。
