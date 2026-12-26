# 视频浓缩算法与自主实现核对表

从一次真实误判入手。牛顿实验中，模型筛选结果没有覆盖 **134.805–140.830 秒**。原片中有两句关于放置和轻压滑车的讲解。只检查入选片段，会把这 6.025 秒送去做“无旁白画面”复核。现在流水线先扣除所有已识别的讲解区间，再检查剩余画面。

[原始选段](../examples/nycu-newton/pilot-2026-11-30/visual/clips.json) · [两句转写](../examples/nycu-newton/pilot-2026-11-30/visual/transcript.json#L175-L186) · [旧复测记录](../examples/nycu-newton/pilot-2026-11-30/verification-v2.json#L4-L26) · [回归测试](../tests/test_quality_guards.py)

## 如何核对代码

源码用“自主实现核对 + 编号”标出可检查的处理逻辑。点击函数名可直接查看对应的多行注释。表中区分项目代码、模型推理和信号处理工具。编号描述代码职责，不证明个人作者身份。本分支的代码整理、改动、测试和自动预标注有编程助手参与。课程所要求的学生自主实现范围应按实际开发记录和现场讲解确认。

| 编号 | 函数 | 代码实际做出的决定 | 验证 |
|---|---|---|---|
| T1 | [select_clips](../src/videoremake/timeline.py#L57-L65) | 按重要度去重和排序，预算不足时优先去缓冲，再决定是否跳过整句。重排并合并邻近片段。 | [选段与预算](../tests/test_timeline.py) |
| T2 | [allocate_frames](../src/videoremake/timeline.py#L141-L147) | 每幕至少一帧，按权重与最大余数分配剩余帧，避免逐幕舍入造成片长漂移。 | [帧数守恒](../tests/test_timeline.py) |
| T3 | [find_silent_gaps](../src/videoremake/timeline.py#L184-L191) | 合并所有已知语句与已选区间，从原片时间轴取补集，按最短时长过滤。 | [流水线](../tests/test_pipeline.py) · [网页实时扫描](../tests/test_web_api.py) |
| T4 | [validate_scene_chronology](../src/videoremake/timeline.py#L318-L326) | 按来源时间识别步骤倒置。允许同一操作的关键帧和视频重叠，另提供确定性重排函数。 | [步骤倒置与重叠](../tests/test_quality_guards.py) |
| V1 | [measure_span_visual_change](../src/videoremake/media.py#L188-L195) | 比较相邻采样帧和首尾帧的灰度差，决定是否补充操作候选。 | [静态与运动样例](../tests/test_quality_guards.py) |
| V2 | [needs_detail_verification](../src/videoremake/prompts.py#L12-L20) | 发现实验读数、单位、坐标轴等线索后触发高分辨率复读。命中只表示触发，复读仍可能出错。 | [历史误读回归](../tests/test_quality_guards.py) |
| A1 | [normalize_spoken_text](../src/videoremake/narration.py#L33-L40) | 显示稿保留公式，朗读稿展开符号、单位和变量。 | [公式口语化](../tests/test_quality_guards.py) |
| A2 | [align_frames](../src/videoremake/narration.py#L112-L120) | 从音频采样数、字幕阅读时间计算下界，在分镜间重新分配余量。 | [音画同步与恢复](../tests/test_narration.py) |
| A3 | [timed_captions](../src/videoremake/production.py#L85-L93) | 旧制作流程按原稿恢复标点，并在变速后重新计算词边界和字幕帧。 | [时间戳与采样数](../tests/test_production.py) |
| D1 | [activity_ratio](../src/videoremake/annotation.py#L61-L68) | 从 PCM 计算短时均方能量，保留窗口内活跃采样点占比。 | [短脉冲、尾块与无音轨](../tests/test_annotation.py) |
| D2 | [frame_change](../src/videoremake/annotation.py#L83-L90) | 同时核对空间变化和颜色分布变化，输出待查切点。 | [颜色重排与跨窗口切换](../tests/test_annotation.py) |

## 为什么帧差和音频要分开看

### 线上选段用 T1、T3、V1

模型提供句子编号与重要度。T1 在原片上找回完整句子，按分数从高到低选取，分数相同时优先较早的句子。相隔不超过 0.25 秒的片段在总预算和单段上限内尝试合并。该策略是贪心选择，不保证全局最优。

设已选片段并集为 $C$，全部转写时间并集为 $S$，视频长为 $T$。T3 先按起点排序，用单次扫描维护覆盖区间右端点，再保留集合 $[0,T) \setminus (C \cup S)$ 中持续至少 6 秒的连续区间。排序和扫描的总复杂度为 $O(n\log n)$。未检测到语音仍可能是识别漏检，也可能有音乐或噪声。

V1 默认在每段的四个等分区间中点取样，缩至 160 × 90 灰度图。两帧差异为 $D(A,B)=\frac{1}{WH}\sum_{x,y}|A(x,y)-B(x,y)|$。取相邻帧对及首尾帧对的最大值，达到默认阈值 8.0 后进入补选。最多取六个高变化候选，按时间顺序重新编号。补选独立于语句筛选预算，最终片长由分镜帧数约束。

| 已保存的输入 | 旧规则的候选区间（秒） | 新规则的候选区间（秒） | 变化原因 |
|---|---|---|---|
| 牛顿实验 | 79.315–89.320，134.805–140.830，268.300–279.010 | 79.315–89.320，268.300–279.010 | 排除含两句转写的空档。旧规则下该段帧差 6.74，本来也未达到补选阈值。 |
| 绳波实验 | 0–46.350，184.605–195.350 | 0–11.360，184.605–195.350 | 首句在 11.360 秒开始。原有 45 秒的视觉补选上限无法阻止讲解被误归到首段。 |

这些结果来自已保存的语句与选段，以及两部原片的 CPU 复算。未重跑大模型，未改写原片、既有分镜或成片。候选区间变化不能直接换算为内容保留率或镜头切分精度。

### 离线复核用 D1、D2

D1 和 D2 负责[复核表](../datasets/README.md)中的信号测量和候选切点，不参与线上选段。项目小组共同核对每个窗口的剪辑取舍，核对结论与测量值分列保存。

- **短时能量**。将单声道 16 kHz 的 PCM 分成 20 ms 块。对含 $N$ 个采样点的块，若 $\frac{1}{N}\sum_i (x_i/32768)^2 \ge 10^{-4}$，记为活跃块，相当于 −40 dBFS。每个窗口按实际样本数加权。无音轨留空，静音轨记为零。
- **帧差与直方图**。按每秒 4 帧解码至 96 × 54。将 RGB 每通道量化为 4 档，统计 64 个联合颜色桶。相邻帧逐通道平均绝对差达到 24，且归一化直方图距离 $\frac12\sum_k |p_k-q_k|$ 达到 0.45，才标记该采样时刻。两个条件必须出现在同一帧对上。窗口切换时延续上一帧。
- **局限**。同一颜色分布下的物体移动可能有大帧差和小直方图差。渐变、局部变更可能漏检，闪光或连续转场可能多次触发。阈值是供抽查的初值，没有用人工真值调优。

## 配音如何保持总时长

[统一入口](../src/videoremake/cli.py#L84) 先运行视频分析，再以分镜和原片为输入生成配音包。程序核验原片指纹、参考录音时间和文本。A1 把 `M = m1 + m2 + 4.5g` 展开为“M等于m一加m二加4.5克”。声音由 [CosyVoice3 零样本推理](../src/videoremake/cosyvoice_worker.py#L26) 生成。缓存键包括参考音频、转写、模型信息、执行脚本和待合成文本。

A2 为每幕分别计算音频时长含 0.12 秒尾部余量和字幕阅读时间，按较大值向上取整到帧。从余量最多的幕开始调出帧数。若总预算不足则提示精简讲稿。

| 示例 | 第 1 幕 | 第 2 幕 | 第 3 幕 | 总帧数 |
|---|---:|---:|---:|---:|
| 原分配 | 30 | 65 | 60 | 155 |
| 重排后 | 49 | 65 | 41 | 155 |

[测试用例](../tests/test_narration.py#L258)中第一幕有 36,000 个 24 kHz 采样点。按 30 fps 换算得 $\lceil(36000/24000+0.12)\times30\rceil=49$ 帧，第三幕让出 19 帧。最终以相邻帧边界换算的采样点数之差补齐音频。

[牛顿旧制作入口](../scripts/build_newton_production.py) 则使用 Edge TTS 的词边界和 A3。为兼容 FFmpeg 4.4.2，重采样后显式指定单声道，再重设时间戳。测试检查 3.2 秒的 48 kHz 音频恰有 153,600 个采样点。

## 如何验证

```bash
python -m pytest -q tests/test_quality_guards.py tests/test_pipeline.py tests/test_annotation.py
python -m pytest -q tests/test_timeline.py tests/test_narration.py tests/test_production.py
python scripts/review_segments.py check --require-reviewed
```

完整入口与复现范围见[运行说明](usage.md)。识别、语义判断、视觉模型推理及音色合成使用[第三方组件](../THIRD_PARTY_NOTICES.md)。单元测试中的替代模型只验证接口与处理逻辑。

## 分工与交付记录

下表沿用[网页归档中的分工](../src/videoremake/web/app.py#L560-L565)，用于组织答辩演示。具体代码作者以提交与实际开发记录为准。

| 成员 | 归档职责 | 可现场核对的内容 |
|---|---|---|
| 穆宣言 | 片段筛选、数据复核和指标整理 | 对照原片时间、语句 ID 与筛选预算，解释累计时长占比的含义 |
| 陈祖彬 | 多模态细节与来源核查 | 复查关键帧中的量纲、坐标轴和控制变量 |
| 丘柯 | 流程适配、接口联调与回归检查 | 沿分镜追溯参考语音、配音采样数和最终帧数，复现漏选讲解的案例 |
| 惠泽鹏 | 配音与画面调整、视频制作和现场展示 | 核对字幕位置、画面内容及成片声音 |
