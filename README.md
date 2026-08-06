# Repo Assistant

> 本地代码仓库跟进与分析工具 —— 让你一眼看懂一个 repo 的架构，并跟上它的迭代节奏。

Repo Assistant 是一个跑在本地的 Web 应用，帮你完成两件事：

1. **一键读懂陌生仓库** —— 生成依赖图、热点文件、模块画像
2. **跟进代码迭代** —— 手动触发同步，查看每次迭代的变更摘要

一切数据存本地，代码不出机器。

## ✨ 核心特性

- 🗺️ **架构地图**：基于 tree-sitter 抽取跨文件依赖，React Flow 渲染力导向图
- 🔥 **热点分析**：从 `git log` 统计高频改动文件，快速定位核心模块与"屎山"
- 🧠 **模块画像**：Claude 生成"这个模块做什么 / 对外接口 / 关键抽象"
- 🔄 **两步同步**：
  1. 点击"检查更新" → `git fetch` → 展示"有 X 个新 commit"
  2. 点击"同步并分析" → 拉取 + 增量分析变更文件 + 生成迭代摘要
- 🕒 **同步时间线**：每次同步记录 `from_sha → to_sha`、变更文件、摘要，形成迭代日志
- 🤖 **接入 Code Agent**：统一以命令行方式对接 **Claude Code / Codex / OpenCode**，也可添加自定义 CLI
  - **命令直接在本地代码仓库根目录执行**，修改在 IDE 里实时可见
  - 启动前强制检查 `git status` 干净，避免和已有变更混淆
  - 自动把架构摘要和模块画像作为 context 注入
  - SSE 实时流展示 agent 输出（文本 / 工具调用 / diff）
  - 完成后 diff review + 一键 accept（commit）或 discard（重置工作区）
  - Agent 变更也进入同步时间线，与人工 commit 混合展示
  - **不管理任何 API 凭证** —— 用户在本机配好 `claude` / `codex` / `opencode` 命令即可

## 🛠 技术栈

| 层 | 选型 |
|---|---|
| 前端 | Next.js · shadcn/ui · React Flow |
| 后端 | Python · FastAPI |
| 代码解析 | tree-sitter（多语言 AST） |
| 语义分析 | Claude API |
| 存储 | SQLite（结构化）· LanceDB（向量） |
| Git 操作 | GitPython |

架构细节见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)。

## 🚀 快速开始

**前置条件**：如需使用 Agent 功能，请确保下面这些 CLI 已在本机安装并可直接运行（认证由 CLI 自身负责，本工具不管）：

```bash
claude --version    # Claude Code
codex --version     # Codex
opencode --version  # OpenCode
```

**启动本工具**：

```bash
# 一键脚本
./scripts/dev.sh

# 或分开启动
# 后端（端口 16767）
cd server
uv sync
uv run uvicorn app.main:app --reload --port 16767

# 前端（端口 26767，另开一个终端）
cd web
npm install
npm run dev
```

浏览器打开 http://localhost:26767，添加一个本地 repo 路径即可开始。

## 📂 项目结构

```
repo-assistant/
├── server/            # FastAPI 后端
│   ├── app/
│   │   ├── api/       # HTTP 路由 + SSE
│   │   ├── analyzer/  # tree-sitter 解析 + LLM 分析
│   │   ├── git/       # Git 操作 + worktree 管理
│   │   ├── agents/    # Agent CLI 集成（Claude Code / Codex / OpenCode）
│   │   ├── config/    # agents.yaml
│   │   └── store/     # SQLite + LanceDB
│   └── pyproject.toml
├── web/               # Next.js 前端
│   ├── app/           # 页面
│   ├── components/    # shadcn/ui 组件 + 业务组件（graph/sync/agent）
│   └── lib/           # API client / SSE / hooks
├── ARCHITECTURE.md    # 系统架构说明（人 & AI 都读）
└── README.md
```

## 🗺 状态

MVP 开发中。目标是一个能"扔进去任意本地 repo，10 分钟内出架构图和模块画像"的最小闭环。

## 📄 License

MIT
