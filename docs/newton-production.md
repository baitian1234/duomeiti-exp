# 牛顿实验：真实素材到成片

原片为 NYCU OCW《普通物理實驗－一維運動學實驗 I－牛頓第二運動實驗》，279.01 秒、1280×720。来源与下载校验信息保存在 `examples/nycu-newton/source.json`，原片 SHA256 为 `bcaf3b3e4476e9f507f3ec8d5400a139c3e7bdb549c57c15717affafd6c2e2e3`。

来源：[课程页面](https://ocw.nycu.edu.tw/?post_type=course_page&p=45402)、[官方视频](https://www.youtube.com/watch?v=gBmomABLBMc)。署名为 NYCU OCW / 電子物理系普物教學小組，官方视频说明标注 CC BY-NC-SA 3.0。改编保留该署名和许可证；旁白为重新合成。

## 两份分镜的职责

- `runs/nycu-newton-90s/storyboard.json` 和 `script.md`：FunClip/FunASR → Qwen-VL 理解 → LLM 规划的原始输出。后期不覆写这些文件。
- `runs/nycu-newton-production/storyboard.json` 和 `production.json`：Codex 对照原片审稿后，细化成实际剪辑、配音和字幕的制作时间轴。`provenance.json` 保存原始分镜哈希与修改说明。

当前自动片段理解可能误读小字数字或图表名称。例如本次摘要将电子秤 393.8 g 读成 39.38 g，并在一处视觉描述中将速度图称为位移图。后期应以原片核对为依据；未经确认的具体读数不写入旁白。原始摘要仍保留，以便分析模型错误。

## 制作与重渲染

新克隆仓库不包含 `runs/`。先在项目根目录执行 `python scripts/restore_newton_example.py --download`，或用 `--video /path/to/source.mp4` 指定已有原片。该步骤从版本化模型快照重建素材，不重新调用模型。若使用自己重新推理的结果，必须核对制作计划中的分镜和素材 ID。

安装项目可选配音依赖：

```bash
python -m pip install -e '.[production]'
```

运行制作脚本时传入已审阅的编辑计划和独立输出目录：

```bash
.venv/bin/python scripts/build_newton_production.py \
  --plan examples/nycu-newton/production-plan.json \
  --output runs/nycu-newton-production
```

有网络代理时显式传入 `--proxy http://127.0.0.1:7897`。脚本将每幕讲稿发送到 Edge TTS 的普通话音色，保存原始音频和词级边界；FFmpeg 调整语速、响度和首尾停顿，字幕使用相同的时间映射。语速保持在 0.80–1.25 倍，少量不足用末尾停顿补齐；若需加速超过上限，或补齐停顿超过 1.5 秒，则要求重新安排讲稿或时长。不会为凑够时长而截断语音。

脚本输出 `remotion/out/props-…-production.json`。将该路径传给已有渲染入口：

```bash
cd remotion
npm run render -- --props out/props-实际编号-production.json \
  --output out/牛顿第二运动定律实验_90秒浓缩版.mp4
```

包含 `production` 数据的 props 使用 `NewtonProduction` 组件；其他 props 继续使用通用 `VideoRemake`。本组件专用于这支牛顿实验视频，公式、实验标题和对照说明不应直接套到其他题材。

输出目录同时提供旁白 WAV、`speech.json`、字幕 SRT、讲稿、素材来源及编辑计划。镜头必须连续覆盖每幕，引用的源视频帧不能越界，字幕不得重叠或超出幕长。成片交付前还须检查实际画面、音频流、总帧数与完整解码。

## 本次生成记录

真实流水线输出 53 条带时间戳的语音文本、21 个片段、21 份图文摘要和 12 幕原始分镜。第一轮最终规划因主画面 ID 未包含在素材引用列表而失败，失败日志与资源记录保留；错误反馈改为精确指出分镜及 ID 后，复用前面阶段，重跑最终规划成功。首次峰值 24370 MiB；成功重跑峰值 22998 MiB，均未触及已授权的 28 GiB 上限。

Codex 后期将原始 12 幕合并为 6 章、22 个具体镜头；补足原始稿末尾遗漏的第二组对照，用实际视频操作替换大部分静态画面。旁白采用 `zh-CN-YunxiNeural`，生成 36 条按词级边界组合的字幕。完整 90 秒旁白测得综合响度 -17.43 LUFS、真峰值 -1.49 dBTP。

该阶段验收为 43 项 Python 测试、9 项 TypeScript 测试和 TypeScript 类型检查；整理发布后的当前检查见 [验证记录](validation.md)。原始输出的结构验证不等于摘要事实全部正确，制作稿中的审稿和剪辑改动见 `examples/nycu-newton/production-plan.json`。

最终文件为 `remotion/out/牛顿第二运动定律实验_90秒浓缩版.mp4`，20,704,870 字节，1920×1080、30 fps、2700 帧、H.264 + AAC。视频轨精确 90 秒，AAC 封装尾部补齐使容器显示 90.005 秒。完整 FFmpeg 解码通过，实际成片抽查了 1.5、4.5、19、39、51、68、87、89.5 秒画面；音轨有有效电平。完整验收记录位于 `runs/nycu-newton-production/validation.json`。两个项目 GPU 进程均已退出。
