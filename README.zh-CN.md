# Repo Assistant

<p align="center">
  <strong>本地代码仓库跟进与分析工具 —— 让你在几分钟内看懂一个 repo 的架构，并跟上它的迭代节奏。</strong>
</p>

<p align="center">
  <a href="./README.md">English</a>
  ·
  <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="#快速开始"><img alt="license" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <a href="#快速开始"><img alt="python" src="https://img.shields.io/badge/python-3.11%2B-green.svg"></a>
  <a href="#快速开始"><img alt="node" src="https://img.shields.io/badge/node-%E2%89%A5%2018-green.svg"></a>
  <a href="#快速开始"><img alt="stars" src="https://img.shields.io/github/stars/OWNER/REPO?style=social"></a>
</p>

<!-- 主图 —— 发布前请替换 -->
<p align="center">
  <img src="./docs/screenshots/hero.png" alt="Repo Assistant 主图" width="820">
</p>

---

Repo Assistant 是一个**跑在本地**的、类桌面的 Web 应用，专门用来读陌生代码仓库。指给它一个本地 git 仓库，它会：

1. **讲清楚架构** —— 服务领域、关键概念、目录地图、端到端数据流，全部以可交互图表呈现。
2. **跟进迭代** —— 两步同步（`git fetch` → 摘要新 commit），让你不再错过任何一次变更。
3. **跟代码对话** —— 由 Claude Code / Codex / OpenCode 之一驱动的 agent 在**你的仓库根目录里**运行，回答问题、引用行号，还能实时画流程图。

一切都发生在本地。**代码不出你的电脑** —— 除了你原本就信任的 agent CLI 自己在做的 LLM 推理请求。

---

## 亮点

- **架构地图** —— 基于 tree-sitter 的跨文件依赖图，由 React Flow 力导向绘制。
- **模块画像** —— Claude 生成"这个模块做什么 / 对外接口 / 从哪里开始读"。
- **对话+代码图** —— agent 会输出 `<FLOW>`、`<TIMELINE>`、`<COMPARE>`、`<MENTAL_MODEL>` 等结构化块，前端渲染成可交互 UI。
- **任一节点都能深入** —— 点击某个概念 / 目录 / 数据流，触发一个聚焦的小型分析（代码走读 + 陷阱清单）。
- **收藏与回顾** —— 把流程图或整段回答按分支收藏到"收藏架"。
- **中英文界面 + 提示词** —— 在任何页面切换 English 和 简体中文；agent 的 system prompt 和输出都会跟着切换。
- **自带 agent 即可** —— 本工具**不管理任何 API 凭证**。你在本机装好 `claude` / `codex` / `opencode` 并登录，就能用。

---

## 截图

> 发布前请把下面的占位图换成你自己的截图。

| | |
|---|---|
| **首页** —— 右上角有中英文切换 ![](./docs/screenshots/landing.png) | **架构地图** ![](./docs/screenshots/architecture.png) |
| **数据流图** ![](./docs/screenshots/data-flow.png) | **对话内嵌流程图** ![](./docs/screenshots/chat.png) |
| **概念深度解读** ![](./docs/screenshots/deep-dive.png) | **同步时间线** ![](./docs/screenshots/sync.png) |

---

## 快速开始

### 前置条件

- **Python ≥ 3.11**，推荐用 [`uv`](https://docs.astral.sh/uv/) 或 `pip`。
- **Node.js ≥ 18** 及 `npm`。
- 至少装好一个 code-agent CLI 并已登录：

```bash
claude --version    # Claude Code
codex --version     # Codex
opencode --version  # OpenCode
```

Repo Assistant **不管理任何 API 凭证**。认证由 CLI 自己负责 —— 你想用哪个 agent，就装哪个、登哪个。

### 运行

```bash
# clone
git clone https://github.com/OWNER/REPO.git repo-assistant
cd repo-assistant

# 后台启动、重启、停止
./start.sh
./restart.sh
./stop.sh

# 前台模式（Ctrl+C 同时停止前后端）
./scripts/dev.sh

# 或者分开启动：
# ── 后端（端口 16767）
cd server && uv sync && uv run uvicorn app.main:app --reload --port 16767

# ── 前端（端口 26767，另开一个终端）
cd web && npm install && npm run dev
```

浏览器打开 <http://localhost:26767>，点击"添加仓库"，指向一个本地仓库即可。在首页可以随时把界面从 English 切到 简体中文。

后台日志写入 `.run/logs/backend.log` 和 `.run/logs/frontend.log`。脚本使用后端
端口 `16767` 和前端端口 `26767`。

---

## 工作原理

```
┌──────────────────────────────────┐
│  Web UI（Next.js 14 · React Flow）│
│  ── 全站语言可切换                 │
└────────────┬─────────────────────┘
             │  fetch / SSE
┌────────────▼─────────────────────┐
│  FastAPI 后端                      │
│  ─ analyzer：提示词 + 解析          │
│  ─ chat：    提示词 + 流式          │
│  ─ agents：  CLI 调度               │
│  ─ store：   SQLite                │
└────────────┬─────────────────────┘
             │  spawn（cwd = 你的仓库）
┌────────────▼─────────────────────┐
│  Code Agent CLI                   │
│  （claude / codex / opencode）     │
└──────────────────────────────────┘
```

后端根据用户选的语言渲染 prompt，把 agent CLI 拉起在你的仓库根目录，通过 SSE 流式转发 stdout，再从回复里解析出 `<FLOW>` / `<TIMELINE>` / `<COMPARE>` / `<EDIT>` / `<ANALYSIS>` 标签，交给前端渲染。

更多细节见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)。

---

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | Next.js 14 · React · Tailwind · shadcn/ui · React Flow |
| 后端 | Python 3.11 · FastAPI · Pydantic · SQLAlchemy |
| 存储 | SQLite（结构化）· LanceDB（向量，可选） |
| 代码解析 | tree-sitter |
| Git | GitPython |
| Agent 通道 | 子进程 + SSE |

---

## 项目结构

```
repo-assistant/
├── server/                    # FastAPI 后端
│   ├── app/
│   │   ├── api/               # HTTP + SSE 路由
│   │   ├── analyzer/          # 提示词 + tree-sitter + 解析
│   │   ├── chat/              # 聊天编排 + 历史
│   │   ├── agents/            # CLI 集成（claude / codex / opencode）
│   │   ├── audience.py        # 写作风格 preamble（en / zh）
│   │   ├── config/            # agents.yaml
│   │   └── store/             # SQLite 模型
│   └── pyproject.toml
├── web/                       # Next.js 前端
│   ├── app/                   # 页面（App Router）
│   ├── components/            # shadcn/ui + 业务组件
│   └── lib/
│       ├── api.ts             # 后端客户端
│       └── i18n.tsx           # 语言 context + 字典 + hook
├── docs/screenshots/          # ← 放你的截图
├── ARCHITECTURE.md
├── README.md
└── README.zh-CN.md
```

---

## 国际化

首页右上角（或每个仓库页面里那个更紧凑的切换按钮）用来切换语言。切换后：

- 通过 `web/lib/i18n.tsx` 里轻量的 `useT()` context 切换所有 UI 字符串。
- 更新浏览器标签页标题、`<html lang>`、meta description。
- 在每次 chat / analyze / deep-dive 调用里把 `locale` 传给后端，所以 **LLM 的 system prompt 和回答都会一起切换语言**。
- 持久化到 `localStorage`，下次访问不用重选。

默认是 **English**。想加第三种语言：在 `web/lib/i18n.tsx` 的 `DICT` map 里加一条，然后镜像 `server/app/analyzer/prompts.py`、`server/app/chat/prompts.py`、`server/app/analyzer/deep_dive_prompts.py`、`server/app/audience.py` 里的模板。

---

## 参与贡献

欢迎 Issue 和 PR。这是一个早期 MVP，最好上手的方向：

- **截图** —— 帮忙替换 `docs/screenshots/` 里的占位图。
- **新语言** —— 法语、日语、西语，你的用户在哪就上哪。
- **提示词调优** —— 更清晰的结构化输出规则、更多 `<TIMELINE>` / `<COMPARE>` 触发场景。
- **新 agent 适配** —— 任何输出流式 JSON 的 CLI（Aider、Gemini CLI 等）。
- **Bug 反馈** —— 附上截图和你在分析的仓库会帮助很大。

改动较大前请先开 Issue 对齐一下方向。

---

## 常见问题

**代码会离开我的电脑吗？**
Repo Assistant 服务是本地跑的。代码只会通过你自己配置的 agent CLI 发给它对应的 LLM 提供商。如果你把 `claude` 指向自建模型，就没有任何东西外发。

**装哪个 agent 好？**
装哪个都行。Claude Code 测得最多；Codex 和 OpenCode 各有优势和定价。你可以三个都配上，按对话切换。

**能分析私有 / monorepo 仓库吗？**
可以。分析器只读你指定的路径。

**能离线用吗？**
UI 和 Repo Assistant 服务是本地的，可以离线。但 agent CLI 需要它自己的模型访问网络。

---

## License

[MIT](./LICENSE)

---

<p align="center">
  如果 Repo Assistant 帮你省下了一个下午的读代码时间，欢迎 ⭐ Star 项目 —— 对我们帮助很大。
</p>
