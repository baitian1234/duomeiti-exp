# 视频片段检测与人工核对

两部原片均来自 NYCU OCW 電子物理系普物教學小組，沿用项目记录的 CC BY-NC-SA 3.0 署名。仓库提供[来源清单](manifest.json)、信号测量值和人工核对记录，不再分发原始音视频。

## 人工检测核对结果

**项目小组已共同核对 96 个窗口。** 根据组员确认，小组一起回看了两部原片。本次记录沿用[核对前的逐窗剪辑建议和理由](https://github.com/baitian1234/duomeiti-exp/tree/762a0db78048d8fc726b5b920811b5e1298a5c98/datasets/editing)，以“项目小组”登记共同核对结果。

点击实验名查看逐窗明细。每行列出人工核对结果、原片画面与声音、理由与剪法，最后一列提供原片定位链接。

| 核对明细 | 保留 | 压缩 | 删除 | 已核对窗口数 |
|---|---:|---:|---:|---:|
| [牛顿第二定律](editing/newton.csv) | 27 | 25 | 4 | 56 |
| [绳波](editing/wave.csv) | 19 | 16 | 5 | 40 |
| 合计 | 46 | 41 | 9 | 96 |

剪辑判断以观众能复现实验为目标。初稿依据原片抽帧、对应原声和已有转写整理。读数看仪表，操作看动作，跨窗的句子连同前后文一起判断。

- **保留**关键条件、读数、推导和需要连续观察的操作，即使没有讲解或画面变化很小。
- **压缩**时保留表中指明的内容，缩短等待、重复操作或转场。5 秒只用于定位，实际剪点应避开半句话和未做完的动作。
- **删除**表示可从教学正文移除整个窗口。若另做片尾，须保留原有署名、来源、许可和修改说明。

表里统计的是原片窗口数。压缩部分尚未指定剪后秒数，不能据此推算成片时长。

## 信号测量与人工核对记录

`annotations/` 保存程序测量值和小组核对记录。程序从视频像素和音频采样点计算音频活跃比例、帧差和候选切点。小组核对的是每个窗口的剪辑取舍。两套表按 `source_id`、`start_s`、`end_s` 一一对应。

| 实验与来源 | 原片秒数 | 5 秒窗口 | 程序候选切点 | 人工已核对 |
|---|---:|---:|---:|---:|
| [牛顿第二定律](https://www.youtube.com/watch?v=gBmomABLBMc) · [CSV](annotations/newton.csv) | 279.011 | 56 | 24 | 56/56 |
| [绳波](https://www.youtube.com/watch?v=A0i-ZfN-d2k) · [CSV](annotations/wave.csv) | 195.350 | 40 | 31 | 40/40 |
| 合计 | 474.361 | 96 | 55 | 96/96 |

每个窗口只记录一次小组共同结论，不能据此计算组员之间的独立标注一致性。55 个候选切点可能包含同一转场的多次触发。评测镜头切分的查准率和查全率时，仍需独立标注实际镜头边界。

## 三个容易误判的窗口

| 原片区间 | 音频活跃比例 | 最大 RGB 帧差 | 剪辑依据 |
|---|---:|---:|---|
| [牛顿 80–85 秒](https://www.youtube.com/watch?v=gBmomABLBMc&t=80s) | 0.0% | 10.361 | 压缩。没有解说，但手指仍在把细线套到挂钩上，只剪短反复整理的部分。 |
| [牛顿 135–140 秒](https://www.youtube.com/watch?v=gBmomABLBMc&t=135s) | 65.6% | 139.915 | 保留。放车后用手轻压，为后续自由释放做准备。 |
| [绳波 80–85 秒](https://www.youtube.com/watch?v=A0i-ZfN-d2k&t=80s) | 49.2% | 1.220 | 保留。装置全景变化很小，旁白却在说明需要记录的量和张力计算。 |

## 生成与检查

从仓库根目录执行，需先安装项目。仅检查表格时不需要 FFmpeg、原视频、模型或 GPU。

```bash
python scripts/review_segments.py check --require-reviewed
python scripts/review_segments.py prepare /path/to/lecture.mp4 --output runs/review/lecture.csv
```

`check --require-reviewed` 校验窗口来源、时间覆盖和核对记录完整性。仓库中两张表的 `reviewed` 计数应分别为 56 和 40。

`prepare` 使用 FFmpeg 解码，生成的**新表默认待核对**，不覆盖已有文件。每 5 秒一行，保留尾部不足 5 秒的区间。临时 RGB 和 PCM 文件随处理结束清除。原始测量环境使用 FFmpeg 4.4.2。解码器、缩放和容器时长取值不同可能导致末位差异。可用 `shasum -a 256` 或 `sha256sum` 与清单中的完整原片指纹比对。

| 字段 | 解释 |
|---|---|
| `start_s, end_s` | 原片秒，区间左闭右开。边界上的切点归入后一行。 |
| `source_id` | 原片 SHA256 的前 12 位加 `source_` 前缀。 |
| `active_ratio` | 处于活跃音频块的采样点占比，0 至 1。无采样时留空。声音可能来自环境或音乐。 |
| `peak_mad, peak_hist` | 最大 RGB 平均绝对差与最大颜色直方图距离。缺少可比较帧时留空。 |
| `cuts_s` | 满足双条件的候选时刻，空格分隔，采样间隔 0.25 秒。 |
| `review_status` | 默认 `pending`，人工检查后才可设为 `reviewed`。 |
| `decision, reviewer, note` | 保留 `keep`、压缩 `shorten` 或删除 `remove`，并记录复核人代号及依据。 |

## 如何另做独立评测

1. 将 `manifest.json` 复制到新的 `runs/review/` 目录，按清单路径用 `prepare` 从两部原片生成空白复核表。不要将已填写的小组结论提供给独立评测者。
2. 评测者回看窗口和前后文，填写决定、复核人代号和理由，再将状态改为 `reviewed`。证据不足时保留 `pending`。
3. 用 `python scripts/review_segments.py check runs/review/manifest.json --require-reviewed` 检查记录。只要仍有窗口待核对，严格检查就会失败。
4. 如需评价镜头边界，请评测者在不看候选点的情况下完整观看测试片段并独立记时。

算法见[实现索引 D1、D2](../docs/implementation.md)，测试见[预标注测试](../tests/test_annotation.py)。
