# 变更记录

## 0.2.0 — 2026-11-30

- 新增 `video-remake narrate` 与单命令端到端入口 `video-remake remake`，集成 `Fun-CosyVoice3-0.5B-2512` 零样本原讲者音色克隆与帧级时长对齐。
- 修复跨平台兼容：`pipeline.py` 支持 Windows（`msvcrt`）与 Linux/macOS（`fcntl`）文件锁，`gpu_scheduler.py` 延迟导入 `fcntl` 以便 Windows 运行完整 CPU 测试。
- 增强 `providers.py` 显存加载控制：支持可选环境变量 `VIDEO_REMAKE_NO_MEM_FRACTION` 与 `VIDEO_REMAKE_MAX_MEMORY`（如双卡限额分片 `0:10.5GiB,1:9.5GiB`），不改动配置文件指纹即可复用检查点续跑。
- 新增 RTX 4090 双卡限额分片配置与示例脚本（`configs/rtx4090-split.example.yaml`、`scripts/run_pilot_split.example.sh`）。
- 归档 2026-11-30 端到端实测与验收结果（`examples/nycu-newton/pilot-2026-11-30/`，含新版 `final.mp4`），并按阶段整理全部课程汇报 PPT、架构图与题目说明（`presentations/`、`docs/course/`）。

## 0.1.0 — 2026-11-04

- 实现 FunClip/FunASR → 语义筛选 → Qwen-VL 多帧理解 → LLM 讲稿与分镜的真实流水线。
- 增加来源、时间轴、素材路径和检查点校验，以及基于 GPU UUID 的空闲调度。
- 完成真实中文牛顿实验案例的实拍浓缩版和二维科普动画版，均为 90 秒有声视频。
- 增加 TTS、词级字幕映射、动画角色、连续实验动作和示意图。
- 整理公开配置、文档、模块结构和版本化模型结果快照，提供不重复推理的案例重建入口。
- 配置 Ruff、Prettier、CPU/媒体测试、TypeScript 检查、打包和 GitHub Actions。
