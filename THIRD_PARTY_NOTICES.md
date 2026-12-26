# 第三方代码、模型与素材

| 内容 | 来源与处理方式 |
|---|---|
| FunClip | [官方仓库](https://github.com/modelscope/FunClip)，MIT；安装脚本使用 `third_party.lock.json` 固定提交。源码与原始许可证由安装步骤获取，不随本仓库复制。 |
| FunASR / Qwen-VL / ModelScope | 使用各项目公开接口；模型权重另行下载，具体许可证以对应上游项目和模型卡为准。 |
| CosyVoice3 / Edge TTS | 原讲者声音合成调用 [CosyVoice](https://github.com/FunAudioLLM/CosyVoice) 的零样本推理。旧制作脚本使用 [edge-tts](https://github.com/rany2/edge-tts)。参考录音应取得讲者授权。 |
| 绳波实验 | [NYCU OCW 原片](https://www.youtube.com/watch?v=A0i-ZfN-d2k)，電子物理系普物教學小組。沿用制作记录的 CC BY-NC-SA 3.0 署名。仅新增信号测量表及来源信息，见 [datasets](datasets/README.md)。 |
| Remotion 及 npm/Python 依赖 | 由包管理器安装；各依赖继续使用自己的许可证。本项目不为第三方依赖重新指定许可证。 |
| 牛顿实验案例 | [NYCU OCW 课程](https://ocw.nycu.edu.tw/?post_type=course_page&p=45402)，原教学团队为電子物理系普物教學小組；[官方视频说明](https://www.youtube.com/watch?v=gBmomABLBMc)标注 CC BY-NC-SA 3.0。原片不在仓库中，下载地址和 SHA256 见 `examples/nycu-newton/source.json`。 |

牛顿案例的摘要、讲稿、后期计划和动画示例保留课程来源与 CC BY-NC-SA 3.0 标注。动画截图位于 `docs/assets/newton-cartoon.jpg`，用于展示实际产物；图表均为教学示意。

本仓库没有替项目原创源码新增开源许可证；素材署名、第三方许可证与项目源码许可是不同事项。
