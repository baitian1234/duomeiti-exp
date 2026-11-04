# 牛顿实验：二维科普动画版

用户确认的风格为“二维科普动画：卡通实验室、角色动作、连续演示”。本版由 Codex 将已经核对的讲稿重新编排为动画，复用前一版的六段旁白和逐词字幕，不重新进行 GPU 推理。

## 文件与入口

- `runs/nycu-newton-cartoon/animation-plan.json`：六章动画描述、来源片段引用和音效说明。
- `runs/nycu-newton-cartoon/storyboard.json`：带旁白的制作时间轴。原片素材仍作为来源证据保留，动画组合不会显示实拍视频或关键图片。
- `remotion/src/CartoonVideo.tsx`：字幕、音轨、转场与六章编排。
- `remotion/src/cartoon/art/`：原创 SVG 卡通角色、实验室、装置和绘图组件；`Artwork.tsx` 统一导出。
- `remotion/src/cartoon/scenes/`：六章的操作动作、镜头变化、选区和绘图；`Scenes.tsx` 组织章节顺序。
- `remotion/src/cartoon/motion.ts`：运动、绳长、砝码转移、五次测量及时间轴检查。
- `remotion/out/牛顿第二运动定律实验_90秒卡通动画版.mp4`：完整动画输出。

原先的 `牛顿第二运动定律实验_90秒浓缩版.mp4` 仍保留。

## 重新准备与渲染

新克隆仓库先按主 README 重建牛顿案例，并执行配音制作，得到 `runs/nycu-newton-production/`。此目录和视频不随代码分发。以下命令用于在已有配音制作稿上生成动画：

```bash
.venv/bin/python scripts/prepare_newton_cartoon.py \
  --source runs/nycu-newton-production \
  --output runs/nycu-newton-cartoon-new
```

准备脚本要求新的输出目录，并将已核对的音频逐字节复制。它另外生成原创的低音量提示音轨。脚本输出 props 路径后：

```bash
cd remotion
npm run render -- --props out/props-实际编号-cartoon.json \
  --output out/牛顿实验-动画新版本.mp4
```

props 中的 `cartoon` 标记选择 `NewtonCartoon` 组合。它针对本例的 14 / 14 / 16 / 14 / 18 / 14 秒时间轴，不是任意视频通用的自动动画生成器；其他题材需要根据对应分镜编写动画场景。

## 内容和运动边界

整幅画面为卡通实验室，小实验员、带表情的滑车、滑轮和砝码贯穿各章。动作包含调平、绕线、放上电子秤、接线、点击采集选项、加速运动、回位、转移砝码、绘图与拟合。

所有画面和曲线都是教学示意，不是实测数据。恒定加速度阶段采用二次位移，小车和悬挂端的位移相同，车轮与滑轮按位移旋转。最后一章以明确的回位动作切换试次；固定总质量时把砝码从车上转移到挂钩，移动中的两个砝码也计入总数。两组关系图各画五个点，与“五次测量”一致。

继承原课程 NYCU OCW / 電子物理系普物教學小組的署名和 CC BY-NC-SA 3.0 标注，另标明动画示意。

## 验证

运动测试覆盖匀加速阶段的位移增量递增、两端等位移与恒定绳长、砝码总数、回位连续性、五点关系图和精确六章时间轴。动画制作阶段 TypeScript 测试 15 项、Python 测试 43 项通过，类型检查通过；发布整理后的当前检查见 [验证记录](validation.md)。旁白、讲稿与字幕已与实拍版逐字节核对相同。完整动画的最终媒体检查记录保存为 `runs/nycu-newton-cartoon/validation.json`。

最终动画为 24,242,017 字节，1920×1080、30 fps、2700 帧、H.264 + AAC；视频轨 90 秒，AAC 尾部补齐使容器显示 90.005 秒。完整解码通过，已抽查十个实际视频时刻及修订后的三处末章画面，并用实际预览帧验证滑车前移。原版视频 SHA256 保持不变。
