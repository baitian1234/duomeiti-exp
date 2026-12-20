# 牛顿实验示例

`source.json` 记录公开原片地址、署名、许可和 SHA256；视频不随代码分发。

`model-output/` 保存 2026-11-04 已运行的真实 FunClip/FunASR + Qwen3-VL-8B 输出：53 条转写、21 个片段及图文摘要、12 幕原始分镜。发布时把 `source.path` 换成可移植相对路径，并统一文件末尾换行；未改写模型摘要或讲稿文本。里面仍可看到模型误读，不能直接将它当作经过人工校对的结论。

`production-plan.json` 是在核对原片后形成的 6 章、90 秒制作稿，记录了修正和素材引用。它依赖本快照中的稳定 ID；重新运行模型可能产生不同 ID，需要重新核对计划。

`pilot-2026-11-30/` 保存 2026-11-30 使用统一命令 `video-remake remake`（FunASR + Qwen3-VL-8B + Fun-CosyVoice3-0.5B-2512）端到端实测的完整结果与 Remotion 渲染成片 `final.mp4`（90 秒，10 幕原讲者音色克隆），并附详细的视觉、分镜与音频验收记录。

```bash
python scripts/restore_newton_example.py --download
```

这会校验原片并重建视频片段、图片和运行目录，不调用模型。`rebuild.json` 明确说明复用已有结果；不会生成假装新模型任务完成的 `state.json`。随后按主 README 运行配音和动画准备脚本。

来源：NYCU OCW / 電子物理系普物教學小組，CC BY-NC-SA 3.0。下载和重建的目录被 Git 忽略。
