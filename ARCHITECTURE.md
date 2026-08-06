# ARCHITECTURE

> **本文档的作用**
>
> 这是 Repo Assistant 的系统架构说明，同时服务于两类读者：
>
> - **人**：新贡献者读完这一页，能理解系统边界、数据流、关键设计决策。
> - **AI 助手**（Claude Code / Cursor / 其他 coding agent）：读完这一页，能在不阅读全部源码的前提下，回答"某个功能应该改哪一层""为什么用 A 而不是 B""增加新特性需要动哪些模块"这类结构性问题。
>
> 如果你正在给这个项目写代码，**先读完这个文档再动手**。如果你的改动会打破本文档描述的分层或约束，请同步更新本文档。

---

## 一、系统定位

Repo Assistant 解决三个具体问题：

1. **理解一个陌生仓库的架构**（一次性、深度分析）
2. **跟进一个熟悉仓库的迭代**（周期性、增量分析）
3. **在已理解的仓库上驱动 code agent 完成任务**（Claude Code / Codex / OpenCode 等 CLI）

它不是：
- ❌ 通用代码搜索工具（Sourcegraph 那种）
- ❌ 代码托管平台（GitHub/GitLab 那种）
- ❌ CI/CD 工具
- ❌ Agent 凭证/账号管理系统（认证由用户自己配好 CLI，本工具只调用命令）

它是一个"读代码 + 看变化 + 派 agent 干活"的本地工作台，服务单人使用。

---

## 二、总体架构

```
┌─────────────────────────────────────────────────────────────┐
│                     Web UI (Next.js)                        │
│  Repo · 架构地图 · 模块画像 · 同步面板 · 时间线 · Agent 面板 │
└─────────────────────────────────────────────────────────────┘
                             │  HTTP / JSON · SSE
┌─────────────────────────────────────────────────────────────┐
│                   API Layer (FastAPI)                       │
│           REST 路由 · SSE 流 · 请求校验 · 任务编排          │
└─────────────────────────────────────────────────────────────┘
      │              │              │                 │
      ▼              ▼              ▼                 ▼
┌───────────┐ ┌────────────┐ ┌───────────────┐ ┌──────────────┐
│Git Service│ │  Analyzer  │ │ Agent Service │ │   Storage    │
│───────────│ │────────────│ │───────────────│ │──────────────│
│ GitPython │ │tree-sitter │ │ subprocess    │ │ SQLite (元)  │
│ fetch/pull│ │多语言 AST  │ │ cwd = 本地    │ │ LanceDB (向) │
│ diff/log  │ │依赖抽取    │ │  代码仓库根   │ │              │
│ status    │ │Claude API  │ │ Claude Code   │ │              │
│ reset     │ │语义总结    │ │ Codex         │ │              │
│           │ │            │ │ OpenCode      │ │              │
└───────────┘ └────────────┘ └───────────────┘ └──────────────┘
```

**分层原则**：
- API 层只做"请求 → 服务调用 → 响应组装"，不含业务逻辑
- Git / Analyzer / Agent / Storage 四个服务彼此正交，通过服务对象注入依赖
- **LLM 分析**（Claude API 直连）**只**在 Analyzer 层
- **Agent 调用**（通过 CLI 子进程）**只**在 Agent Service 层，**不复用** Analyzer 的 Claude 连接
- **Agent 命令的工作目录（cwd）永远等于本地代码仓库根目录**（不使用 git worktree 隔离，见 §7.8）
- 本工具**不管理任何 API 凭证**：Agent 层依赖用户已在本机配好的 CLI（`claude` / `codex` / `opencode`）

---

## 三、技术栈选型理由

| 选型 | 为什么 |
|---|---|
| **FastAPI (Python)** | tree-sitter / GitPython / anthropic SDK 在 Python 生态最成熟；异步支持够用 |
| **tree-sitter** | 多语言 AST 事实标准，比 LSP 轻，比正则准，增量解析支持好 |
| **Claude API** | 语义总结/命名意图理解是本项目最关键的差异化能力 |
| **SQLite** | 单文件本地存储，零运维；查询能力足够支撑当前数据模型 |
| **LanceDB** | 嵌入式向量库，无需单独进程，比 Chroma 更轻 |
| **Next.js + shadcn/ui** | 前端首选组合，shadcn 组件可复制可改，不锁死 |
| **React Flow** | 力导向图与自定义节点渲染是刚需，React Flow 生态最成熟 |

**明确拒绝的选项**：
- ❌ 后端用 Node.js —— tree-sitter Node 绑定不如 Python 稳
- ❌ 数据库用 Postgres —— 单人本地工具用 Postgres 是过度设计
- ❌ 前端用 Vite 单页 —— Next.js 的 App Router + Server Actions 在本地开发体验更好

---

## 四、数据模型

SQLite 中的核心表（简化描述）：

```
repos
  id, name, path, default_branch,
  last_synced_at, last_synced_sha,
  created_at

files
  id, repo_id, path, lang,
  ast_summary,        -- tree-sitter 抽出的结构摘要（JSON）
  llm_description,    -- Claude 生成的文件说明（可为空，按需生成）
  last_analyzed_sha,  -- 上次分析时该文件所在的 commit
  updated_at

modules
  id, repo_id, name, path_prefix,
  file_ids,           -- 属于该模块的文件
  llm_description,    -- 模块画像："这块干什么/对外接口/关键抽象"
  updated_at

dependencies
  id, repo_id, from_file_id, to_file_id,
  kind                -- 'import' | 'call' | 'inherit'

sync_history        -- 迭代跟进的核心表，UI 时间线的数据源
  id, repo_id,
  from_sha, to_sha,
  changed_files,      -- JSON 数组
  commit_count,
  llm_summary,        -- 本次迭代的自然语言摘要
  source,             -- 'manual_sync' | 'agent_session'（agent 完成的变更也进时间线）
  agent_session_id,   -- 若来自 agent，指向 agent_sessions
  synced_at

agent_sessions      -- Agent 任务会话（每点一次"运行"是一条记录）
  id, repo_id,
  agent_id,           -- 'claude' | 'codex' | 'opencode' | 自定义 id
  task,               -- 用户输入的任务描述
  cwd,                -- 命令执行的工作目录，**永远等于 repos.path**（本地代码仓库根目录）
                      -- 冗余存储便于回溯（若用户改了 repo.path，历史记录仍准确）
  status,             -- 'running' | 'succeeded' | 'failed' | 'cancelled'
  base_sha,           -- 会话启动时的 HEAD（用于计算 diff、支持 discard 回滚）
  final_sha,          -- accept 后的新 HEAD（未 accept 时为空）
  started_at, ended_at

agent_events        -- Agent 执行过程的事件流（用于回放和审计）
  id, session_id, seq,
  type,               -- 'text' | 'tool_use' | 'tool_result' | 'diff' | 'finish' | 'error'
  payload,            -- JSON
  timestamp
```

LanceDB 中存**文件级 embedding**，用于"语义搜代码"场景（如"哪里处理登录"）。

**Agent 配置不存 DB**，走配置文件 `server/config/agents.yaml`（见 §5.4）。

---

## 五、核心工作流

### 5.1 添加一个 Repo（首次分析）

```
用户输入路径 → 校验是否 git 仓库
             → 建 repos 记录
             → 遍历所有文件，tree-sitter 解析 → 写 files 表
             → 抽取依赖 → 写 dependencies 表
             → 聚类推断模块 → 写 modules 表
             → （异步）Claude 批量生成 files.llm_description
             → 记录 last_synced_sha = HEAD
             → 返回 repo_id
```

首次分析是**全量**的，因此耗时最长。UI 上以流式进度展示。

### 5.2 同步与增量分析（两步走）

这是本项目的核心交互，**必须保持两步**（不要自动合并）：

```
[第一步] 用户点击"检查更新"
  → GET /repos/{id}/check-updates
  → 后端: git fetch (不 pull)
  → 计算 origin/{branch} 与 last_synced_sha 之间的 commit 差集
  → 返回: { new_commits: N, commits: [...], diverged: bool }

  UI 展示: "有 N 个新 commit，其中 X 修改了核心模块"
          [同步并分析] [仅拉取] [取消]

[第二步] 用户点击"同步并分析"
  → POST /repos/{id}/sync
  → 后端流程:
    1. git pull（快进合并；有冲突则失败并展示）
    2. diff last_synced_sha..HEAD --name-only → 变更文件列表
    3. 只对变更文件重跑 tree-sitter + 更新 files 表
    4. 重算受影响的 dependencies
    5. Claude 分析本次 commits → 生成 llm_summary
    6. 写入 sync_history 一条新记录
    7. 更新 repos.last_synced_at / last_synced_sha
  → 流式返回进度
  → UI 弹卡片展示本次迭代摘要
```

**关键设计约束**：
- **绝不自动同步**。所有拉取动作都由用户按钮触发。
- **增量优先**。除非用户显式触发"重新全量分析"，同步只处理变更文件。
- **可失败可重试**。同步中任何一步失败，`sync_history` 不写入，`last_synced_sha` 不更新，下次点同步可以从原点重来。

### 5.3 架构地图渲染

```
GET /repos/{id}/graph?level=module|file
  → 从 dependencies + modules/files 组装图结构
  → 返回 React Flow 可直接消费的 { nodes, edges }
```

节点大小 = 该文件/模块的 churn（`git log --numstat` 累计改动行数）→ 热点自然凸显。

### 5.4 Agent 工作流（Claude Code / Codex / OpenCode）

**核心哲学：本工具不管理任何 API 凭证**。用户必须先在本机把 `claude` / `codex` / `opencode` 这些 CLI 配好（登录、API key、订阅等），本工具只负责"用什么命令行调用它们"。

#### 5.4.1 Agent 配置（`server/config/agents.yaml`）

```yaml
agents:
  - id: claude
    display_name: Claude Code
    command: claude
    args: ["-p", "{task}", "--output-format", "stream-json", "--verbose"]
    parser: claude_stream_json

  - id: codex
    display_name: Codex
    command: codex
    args: ["exec", "{task}"]
    parser: codex_text

  - id: opencode
    display_name: OpenCode
    command: opencode
    args: ["run", "{task}"]
    parser: opencode_text
```

- 用户可通过 UI 修改 `command`（换绝对路径 / 指向 wrapper 脚本）和 `args`（加 `--model` 等参数）
- `parser` 与 agent 类型强绑定，**不允许**用户修改
- 用户可添加"自定义"条目，只要能指定 `command` + `args_template` + 选择一个内置 parser

#### 5.4.2 会话生命周期

**核心约束：命令的 `cwd` 永远等于本地代码仓库根目录**（`repos.path`）。不使用 git worktree 隔离，理由见 §7.8。

```
[启动]
POST /repos/{id}/agent-sessions
  body: { agent_id, task, context_options }
  →  1. 前置检查：git status 必须干净（无未提交/未追踪变更）
        - 不干净 → 返回 409，UI 提示"请先 commit 或 stash 你的变更"
     2. 在 repo 根目录生成 .repo-assistant/CONTEXT.md
        （含 ARCHITECTURE.md 摘要 + 涉及模块画像 + 相关文件 ast_summary）
     3. 写入 agent_sessions 记录，status=running, base_sha=当前 HEAD, cwd=repo.path
     4. 启动子进程:
          subprocess.Popen(command + args_with_task,
                           cwd=repo.path,          ← 本地代码仓库根目录
                           env=os.environ.copy())  ← 继承用户环境（凭证等）
     5. 返回 session_id

[流式观察]
GET /agent-sessions/{id}/stream   (SSE)
  → 后端持续读子进程 stdout，逐行喂给 parser
  → 每个 parser 输出的 Event 写入 agent_events 表，同时通过 SSE 推给前端
  → 用户可以在 IDE 里实时看到文件被修改（因为 agent 就在主工作区改文件）

[结束]
子进程退出 → 计算变更:
  - 退出码 0，git status 有变化 → status=succeeded（等待用户 accept/discard）
  - 退出码 0，git status 无变化 → status=succeeded（无 diff，直接结束）
  - 退出码非 0 → status=failed

[取消]
DELETE /agent-sessions/{id}
  → SIGTERM → 3s 未退出 → SIGKILL
  → 进程已产生的部分变更会残留在工作区，走"取消后 review"流程
    （UI 提示：agent 中途被终止，你有 X 个未提交变更，选择 accept 或 discard）

[采纳]
POST /agent-sessions/{id}/accept
  body: { commit_message: string }
  →  1. 执行 git add -A && git commit -m "{commit_message}"
        （commit message 由用户在 UI 上编辑，默认预填 agent 任务摘要）
     2. 读取新 HEAD → 写入 agent_sessions.final_sha
     3. 写入 sync_history:
          source='agent_session',
          agent_session_id=<id>,
          from_sha=base_sha,
          to_sha=final_sha,
          llm_summary=<会话的 finish event 里的总结>
     4. 清理 .repo-assistant/CONTEXT.md

[丢弃]
POST /agent-sessions/{id}/discard
  ⚠️ 破坏性操作，UI 必须二次确认
  →  1. 执行 git checkout . && git clean -fd
        （恢复到 base_sha 时的干净状态）
     2. 清理 .repo-assistant/CONTEXT.md
     3. 更新 agent_sessions.status='cancelled'（或加一个 'discarded' 状态）
```

**关键约束**：
- **强制干净工作区**：agent 启动前 `git status` 必须无任何变更，否则拒绝启动。这样 agent 结束后 `git diff` 就是纯 agent 产物，review 无歧义。
- **cwd = 本地代码仓库根**：agent 修改直接可见，用户在 IDE 里能实时看到；也符合这些 CLI 平常的使用方式。
- **必须两步走**：agent 完成 → 用户 review diff → 显式 accept/discard，与 §5.2 的同步哲学一致。
- **不自动 commit**：即使 accept，commit message 也由用户确认。这些 CLI 里有的会自己 commit，有的不会 —— 本工具的 accept 只做"如果还没 commit，就 commit"这一步。
- **discard 是破坏性的**：会执行 `git checkout . && git clean -fd`，UI 必须二次确认，且提示"未追踪的新文件也会被删除"。

#### 5.4.3 统一 Event Schema

所有 parser 归一化到同一个 Event schema（对齐 Claude Code 的 stream-json）：

```python
Event = 
  | { type: "text",        content: str }
  | { type: "tool_use",    tool: str, input: dict }
  | { type: "tool_result", tool: str, output: str, is_error: bool }
  | { type: "diff",        file: str, patch: str }       # 后端 diff worktree 生成
  | { type: "finish",      status: "ok" | "error", cost_usd?: float }
  | { type: "error",       message: str }
```

Claude Code 直接吃 JSON Lines；Codex / OpenCode 的 parser 做正则/启发式识别。

#### 5.4.4 Context 注入（跨 agent 统一机制）

**不依赖各家 CLI 的 system prompt 机制**（它们参数不统一）。做法：

1. 会话启动时在**本地代码仓库根目录**生成 `.repo-assistant/CONTEXT.md`
2. 将该文件路径追加到用户任务前缀：`请先阅读 .repo-assistant/CONTEXT.md 了解项目架构，然后：{task}`
3. `CONTEXT.md` 内容由用户在 UI 上勾选（架构摘要 / 特定模块画像 / 最近 sync 摘要）
4. 会话结束（accept/discard）时自动清理该文件；建议将 `.repo-assistant/` 加入项目 `.gitignore`

---

## 六、目录结构与职责

```
server/app/
├── api/                    # HTTP 层，薄
│   ├── repos.py            # /repos CRUD + /check-updates + /sync
│   ├── graph.py            # /graph, /modules, /files
│   └── agents.py           # /agent-sessions POST/GET/DELETE + SSE stream
├── git/                    # 所有 git 操作在这里
│   ├── service.py          # fetch/pull/diff/log/status/reset 的高层封装
│   └── models.py           # CommitInfo 等 dataclass
├── analyzer/               # 所有代码/语义分析在这里
│   ├── parser.py           # tree-sitter 封装
│   ├── deps.py             # 依赖抽取
│   ├── modules.py          # 模块聚类
│   └── llm.py              # Claude 调用（唯一 anthropic SDK 使用点）
├── agents/                 # Agent CLI 集成层
│   ├── config.py           # 读取 agents.yaml
│   ├── base.py             # AgentRunner 抽象 + 统一 Event schema
│   ├── runner.py           # 通用子进程执行器（三家共用）
│   ├── parsers/            # 输出解析器
│   │   ├── claude.py       # claude_stream_json parser
│   │   ├── codex.py        # codex_text parser
│   │   └── opencode.py     # opencode_text parser
│   ├── session.py          # SessionManager：进程注册表 + 生命周期（cwd=repo.path）
│   └── context.py          # 生成 .repo-assistant/CONTEXT.md
├── store/                  # 存储层
│   ├── db.py               # SQLite session/models（SQLAlchemy）
│   └── vectors.py          # LanceDB 封装
├── config/
│   └── agents.yaml         # Agent 命令行配置（用户可编辑）
└── main.py                 # FastAPI app + 依赖注入

web/
├── app/                    # Next.js App Router
│   ├── page.tsx            # Repo 列表
│   └── repos/[id]/         # Repo 详情（架构图/模块/时间线/agent 四个 tab）
├── components/
│   ├── ui/                 # shadcn 生成的原子组件
│   ├── graph/              # React Flow 定制节点
│   ├── sync/               # 同步面板（两步流程 UI）
│   └── agent/              # Agent 面板：任务输入 / 事件流 / diff review
└── lib/
    ├── api.ts              # 后端 API client
    ├── sse.ts              # SSE 订阅工具
    └── hooks/              # useRepos, useSyncStatus, useAgentSession 等
```

**新增功能时的定位速查**：

| 想加什么 | 改哪里 |
|---|---|
| 新增一种代码语言支持 | `analyzer/parser.py` 注册 tree-sitter grammar |
| 新增一种依赖类型 | `analyzer/deps.py` + `dependencies.kind` 枚举 |
| 修改同步流程 | `api/repos.py` 的 sync 端点 + `git/service.py` |
| 修改架构图渲染 | `web/components/graph/` |
| 新增 LLM prompt | `analyzer/llm.py`，**不要**在 API 层直接调 Claude |
| **新增一个 code agent** | 在 `agents.yaml` 加条目；如输出格式新，加 `agents/parsers/xxx.py` |
| **修改 agent 会话生命周期** | `agents/session.py` + `api/agents.py` |
| **修改 Context 注入内容** | `agents/context.py`（只改这里，不改 runner） |

---

## 七、关键设计决策与权衡

### 7.1 为什么不自动同步

自动 poll git 有三个问题：本地开发环境常关机、拉取会污染工作区、对私有仓库需常驻凭证。**手动同步 + 显式二次确认**是最省心的模型，也让"这次同步花了多少 token"变得可预测。

### 7.2 为什么静态分析先行、LLM 按需触发

- **静态分析**（tree-sitter）：确定性、免费、快，适合做基础事实层（哪些文件依赖哪些文件）。
- **LLM 分析**（Claude）：昂贵、有延迟、有幻觉，只用于"语义层"（这个模块干什么）。

首次添加 repo 时对**每个文件**跑 tree-sitter，但**只对模块级**跑 LLM，文件级 `llm_description` 采用**懒加载**——用户点开某个文件才生成。

### 7.3 为什么 sync_history 是独立表而不是从 git log 现算

- `sync_history` 记录的是**用户视角**的迭代节奏（每次点同步 = 一个节点），不是 git 的 commit 节奏
- 存了 `llm_summary`，重放时无需重算
- UI 时间线可以直接 SQL 查询，不用每次跑 `git log`

### 7.4 关于并发与任务队列

**当前不引入 Celery / RQ / arq**。单用户单机场景下：
- 短任务（<5s）：直接同步返回
- 长任务（首次分析、同步、agent 会话）：FastAPI `BackgroundTasks` + 状态查询端点 + SSE 流

若后续要跑跨 repo 批量分析，再引入 arq（redis-based）。

### 7.5 为什么 agent 走 CLI 子进程，而不是各家 SDK

三家 agent 都有 Python/TS SDK（Claude Agent SDK、openai-agents、Kilo/OpenCode SDK），但：

1. **SDK 版本差异大，接口不统一** —— 每家事件模型不同，我们仍需要一个归一层，SDK 只是把 subprocess 换成 python 对象
2. **CLI 是每家的一等公民** —— 功能最全、更新最勤、认证已由用户配好
3. **凭证问题不用碰** —— 用户跑通了 `claude`，我们也就跑通了；SDK 集成需要从 UI 收集 API key，是本项目明确拒绝的范围
4. **可扩展性最好** —— 任何"能从命令行跑"的东西都能接入（用户自己的脚本、未来新出的 agent）

代价是 stdout 解析需要三个 parser，但每个 <50 行，且**只依赖各家 CLI 稳定的公开输出**（stream-json / exec 模式），不脆弱。

### 7.6 为什么不管理 API 凭证

- **本地工具存 API key 是安全反模式** —— SQLite 明文/弱加密都不合格
- **用户必然已经配好 CLI 才会安装本工具** —— 重复配置徒增摩擦
- **责任边界清晰** —— 认证问题永远指向"你的 CLI 能不能跑"，不是本工具的 bug

### 7.7 为什么 agent 变更也进 sync_history

`sync_history` 是"这个 repo 迭代节奏"的唯一事实源。人工 commit 和 agent 生成的 commit 在结果上是等价的（都是 git 历史的一部分），差别只在 `source` 字段。这样：

- 时间线 UI 一个数据源，agent/人工混合展示
- "本周变更"这类摘要能同时覆盖两类来源
- 未来做"agent 贡献占比"统计天然免费

### 7.8 为什么 agent 直接在本地代码仓库根目录执行，不用 git worktree

一开始考虑过 worktree 隔离（每个会话独占一个 worktree），但对**单人本地工具**过度：

1. **符合 CLI 平常的使用方式** —— `claude` / `codex` / `opencode` 设计上就是在项目根目录跑的。放到 worktree 里改文件，用户在 IDE 里看不到实时变化，体验割裂。
2. **单人单机不需要并行** —— 真实使用中不会同时跑 3 个 agent 在同一个 repo 上。串行执行 + 干净工作区检查已经够用。
3. **Review 更自然** —— agent 完成后，用户直接在 IDE 的 Source Control 面板里看 diff 就行，不需要额外一个"apply patch to main branch"步骤。
4. **失败恢复简单** —— `git checkout . && git clean -fd` 一行到位，比 worktree 的 apply/rebase 更透明。
5. **CLI 生成的文件权限/路径都自然正确** —— 无需处理 worktree 与主工作区间的符号链接、hook 差异等边缘情况。

代价是**必须强制干净工作区**：agent 启动前 `git status` 有任何未提交/未追踪变更，直接拒绝启动。UI 上友好提示"请先 commit 或 stash 你的变更"。

**未来演进空间**：如果确实出现"想并行跑多个 agent"的场景，可以再引入 worktree 作为**可选**模式（配置项开关），但默认仍走直接执行。

---

## 八、AI 助手工作指引

如果你是一个 AI 助手（Claude Code / Cursor / 其他 agent）正在给本项目写代码：

1. **先读本文档**。改动前理解分层原则和数据模型。
2. **尊重分层**：
   - LLM 直连（Anthropic SDK）只在 `analyzer/llm.py`
   - git 操作只在 `git/service.py`
   - agent CLI 调用只在 `agents/` 目录下，**不要**在 analyzer 或 api 层 subprocess.Popen 一个 `claude`
   - UI 不直连任何 LLM 或 agent CLI
3. **同步逻辑改动要慎重**：`sync_history` 表的写入时机、`last_synced_sha` 的更新时机是事务边界，改错会导致下次同步 diff 错乱。
4. **不要引入自动化触发器**（cron、fs watcher、webhook）—— 这是明确的产品决策，见 §7.1。
5. **不要引入 API 凭证管理**（不加 key 输入框、不加 encrypted_credentials 表）—— 明确决策，见 §7.6。若某功能确实需要 LLM 且不适合走 Agent CLI，走 `analyzer/llm.py` 的 `ANTHROPIC_API_KEY` 环境变量。
6. **Agent 会话的 `cwd` 必须等于 `repos.path`**：即本地代码仓库根目录。**不要**引入 git worktree、临时目录、`/tmp` 之类的隔离层。理由见 §7.8。
7. **Agent 启动前必须校验 `git status` 干净**：任何未提交/未追踪变更都要拒绝启动，返回 409。
8. **Agent 变更必须两步走**：agent 完成 → 用户 review diff → 显式 accept（写 sync_history）或 discard（`git checkout . && git clean -fd`），不自动 apply。
9. **改动完成后更新本文档**：如果你新增了一层、修改了数据模型、变更了核心流程、加了新决策，请同步修订对应章节。
