# 开发指南

## 本地开发

使用项目 venv 和 `remotion/node_modules`。安装 `.[dev]` 和 `npm ci` 后，运行 README 中的检查。格式化命令：

```bash
ruff check --fix src scripts tests
ruff format src scripts tests
npm --prefix remotion run format
```

Python 代码位于 `src/videoremake/`，脚本只负责具体命令入口。修改媒体或时间行为时，优先用真实 FFmpeg 小样例测试；模型测试使用明确标识的响应夹具，不要求下载模型。

## 数据契约

`models.py` 是分镜协议的来源，修改字段后重新导出 schema 并运行两端测试：

```bash
video-remake schema
python -m pytest -q
npm --prefix remotion test
npm --prefix remotion run typecheck
```

不能把人工修改后的分镜放回模型阶段缓存。对于模型实际输出和后期编辑，分别保存产物、来源和修改说明。

## 新增动画

先确定画面、动作和时间安排，再增加独立组合。现有 `NewtonCartoon` 固定为牛顿案例六章，不应把其他题材硬塞进该组合。共用画图放在 `cartoon/art/`，章节动作放在 `cartoon/scenes/`，可验证的运动规则放在 `motion.ts`。

校对实际渲染画面、字幕和音轨；类型检查不能代替视觉检查。测量示意与真实数据要明确区分。

## 提交范围

提交源码、测试、配置示例、文档、锁文件和小型示例 JSON。不要提交 `.venv/`、`node_modules/`、`models/`、`runs/`、`remotion/out/`、`.env*`、个人服务器配置或 `.local/`。使用 `.env.example` 说明变量名称，不填写实际凭据。

本地完整历史可以保留，但公开提交不得携带基础设施信息或本机路径。仓库初始发布使用整理后的快照，本地旧开发历史单独保留。
