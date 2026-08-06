"""Prompt templates for the repo analyzer.

The prompt is composed from a common preamble + one or more "task blocks",
allowing the frontend to trigger a partial re-analysis (e.g. only regenerate
`concepts` without redoing `domains` / `directories` / `flows`).

Each analysis run writes exactly the sections it was asked for; the
`latest_analysis` endpoint composes the current UI state by picking the most
recent non-null value for each section across all analyses of the branch.
"""
from __future__ import annotations


SECTIONS = ("domains", "concepts", "directories", "flows")


PREAMBLE = """\
你是这个代码仓库的资深架构师。请完成下面的只读分析任务，
**不要**修改任何文件、不要执行 git 命令、不要安装依赖，只做静态阅读和归纳。

# 仓库信息
名称: {repo_name}
路径: {repo_path}
默认分支: {default_branch}

# 分析任务
"""


TASK_DOMAINS = """\
## 任务：服务领域架构图

浏览 repo 结构（顶层目录、包结构、README、关键配置文件），识别 3-10 个
**服务领域 / 关键模块**。领域粒度介于「文件」和「整个 repo」之间，通常
一个领域对应一个功能子系统。

对每个领域产出：
- id: 短标识（英文 snake_case，如 `api`、`agent_engine`）
- name: 中文名（如「API 层」、「Agent 引擎」）
- purpose: 一句话职责描述
- layer: 分层标签，从这些里选：`接入层` | `业务层` | `基础设施`
- paths: 该领域对应的目录 glob 列表（如 `["server/app/api/**"]`）
- key_files: 3-5 个代表性文件的相对路径

再产出领域之间的依赖关系（边）：
- from: 上游领域 id
- to: 下游领域 id
- kind: `uses` | `orchestrates` | `implements` | `depends_on`
- reason: 一句话为什么
"""


TASK_CONCEPTS = """\
## 任务：服务内部关键概念

识别本 repo 的 **5-15 个** 核心抽象/实体/接口/枚举。判断标准：
- 被多处引用（fan-in 高）
- 出现在公开 API 或数据模型中
- 是"读懂这个系统必须先理解"的名词

对每个产出：
- name: 名称（保留原始 CamelCase，如 `AgentSession`）
- zh_name: **中文名**（2-8 字，如 `Agent 会话`、`同步历史`、`分析结果`）—— 便于母语读者一眼理解概念含义
- kind: 从这些里选：`Entity` | `Interface` | `ValueObject` | `Enum` | `Service`
- file: 定义所在文件的相对路径
- line: 定义所在行号（尽力估算）
- purpose: 一句话说明
- fields: 关键字段名列表（可空）
- relations: [{ "to": 另一个概念名, "kind": "belongs_to" | "has_many" | "uses" | "extends" }]（可空）
- why_key: 一句话说明为什么是"关键"概念
"""


TASK_DIRECTORIES = """\
## 任务：关键目录结构

识别项目里 **10-25 个**关键目录（可跨深度：既包含顶层大目录如 `server/app/`，也包含
下面的功能子目录如 `server/app/api/`、`server/app/agents/parsers/`）。忽略
`node_modules/`、`.venv/`、`build/`、`__pycache__/`、`.next/` 等构建/缓存目录。

对每个产出：
- path: 相对仓库根的目录路径，**必须以斜杠 `/` 结尾**（如 `server/app/api/`）
- name: 目录最后一段（如 `api`）
- role: 简短标签（3-8 字，如 `接入层`、`数据模型`、`前端组件`、`Agent 集成`）
- purpose: 一句话概述（10-25 字）
- description: **1-3 段详细说明**（80-300 字）。讲清楚：
  · 这个目录里放什么类型的代码
  · 它承担的核心职责和边界（不做什么）
  · 如果读者想理解它，从哪个文件开始入手
- upstream: 相对仓库根的路径数组，列出**依赖这个目录的**上游位置（如 `["web/lib/api.ts"]`），
  没有则空数组
- downstream: 相对仓库根的路径数组，列出这个目录**依赖的**下游位置，没有则空数组
- typical_edits: 3-6 条"想加/改 X 就动这里"的常见编辑场景，字符串数组。
  每条形如 `"新增一个 HTTP 端点 → 在 api/repos.py 加 @router 装饰的函数"`
- files: 该目录里 3-6 个代表性文件，每项是对象 `{ "name": "repos.py", "summary": "一句话说明这个文件干什么" }`
"""


TASK_FLOWS = """\
## 任务：关键数据流

识别本 repo 里 **3-8 条端到端的关键数据流**（业务/技术场景），说明每条流里数据
从哪来、经过什么处理、最后落到哪里。粒度控制在**每条流 5-12 个节点**。

选取标准：
- 覆盖读者最关心的主线（如"请求进来 → 处理 → 落库/返回"）
- 优先覆盖跨模块的数据流转（比 API 内部一步到位更值得画）
- 涵盖不同类型的触发方式（用户操作、定时任务、外部回调、消息事件等）

每条流产出：
- id: 短标识（英文 snake_case，如 `sync_flow`）
- name: 中文名（如 "手动同步与迭代摘要"）
- purpose: 1-2 句话说明这条流做什么、为什么重要
- nodes: 节点数组，每个节点：
    - id: 节点在本流程内的唯一 id（如 `user`、`api`、`git_service`）
    - kind: 从 `input` | `process` | `storage` | `output` 里选：
        · input: 外部输入源（用户操作、外部 API 回调、定时任务触发、消息队列）
        · process: 内部处理步骤（服务函数、模块、CLI 调用等）
        · storage: 数据落地位置（DB 表、文件、缓存、消息队列 topic）
        · output: 外部输出（HTTP 响应、UI 展示、外部消息通知、日志）
    - label: 简短显示名（8-16 字，如 `Git 服务`、`sync_history 表`）
    - detail: 一句话说明这个节点在流程里承担什么（20-60 字）
- edges: 有向边数组，每条边：
    - from: 源节点 id
    - to: 目标节点 id
    - data: **这条边上传输的数据是什么**（10-30 字，如 `repo_id + agent_id`、
      `from_sha, to_sha, changed_files[], commits[]`、`stream-json 事件流`）
"""


# Example JSON snippets for the output template — one per section
EXAMPLE_DOMAINS = """\
  "domains": [
    {"id": "...", "name": "...", "purpose": "...", "layer": "...", "paths": ["..."], "key_files": ["..."]}
  ],
  "edges": [
    {"from": "...", "to": "...", "kind": "uses", "reason": "..."}
  ]\
"""

EXAMPLE_CONCEPTS = """\
  "concepts": [
    {"name": "...", "zh_name": "...", "kind": "Entity", "file": "...", "line": 42, "purpose": "...",
      "fields": ["..."], "relations": [{"to": "...", "kind": "has_many"}], "why_key": "..."}
  ]\
"""

EXAMPLE_DIRECTORIES = """\
  "directories": [
    {"path": "server/app/api/", "name": "api", "role": "接入层",
      "purpose": "HTTP 路由与 SSE 编排",
      "description": "所有对外的 REST 端点定义在这里……",
      "upstream": ["web/lib/api.ts"],
      "downstream": ["server/app/git/", "server/app/agents/"],
      "typical_edits": ["新增端点 → 加 @router 函数", "修改 SSE 事件 → gen() yield 逻辑"],
      "files": [
        {"name": "repos.py", "summary": "Repo CRUD + 同步端点"},
        {"name": "agents.py", "summary": "Agent 会话生命周期 + SSE 流"}
      ]}
  ]\
"""

EXAMPLE_FLOWS = """\
  "flows": [
    {"id": "sync_flow", "name": "手动同步与迭代摘要",
      "purpose": "用户手动触发 git pull，产出 changed_files 与 llm_summary，写入 sync_history 表",
      "nodes": [
        {"id": "user", "kind": "input",   "label": "用户",    "detail": "在同步面板点击「同步并分析」"},
        {"id": "api",  "kind": "process", "label": "POST /repos/{id}/sync", "detail": "接入层，编排 git+分析+落库"},
        {"id": "sync_history", "kind": "storage", "label": "sync_history 表", "detail": "存 from_sha、to_sha、changed_files、summary"}
      ],
      "edges": [
        {"from": "user", "to": "api", "data": "repo_id"},
        {"from": "api",  "to": "sync_history", "data": "from_sha→to_sha + changed_files + summary"}
      ]
    }
  ]\
"""


_TASK_BY_SECTION: dict[str, str] = {
    "domains": TASK_DOMAINS,
    "concepts": TASK_CONCEPTS,
    "directories": TASK_DIRECTORIES,
    "flows": TASK_FLOWS,
}

_EXAMPLE_BY_SECTION: dict[str, str] = {
    "domains": EXAMPLE_DOMAINS,
    "concepts": EXAMPLE_CONCEPTS,
    "directories": EXAMPLE_DIRECTORIES,
    "flows": EXAMPLE_FLOWS,
}


OUTPUT_RULES = """\
**规则**：
- 严格 JSON（不允许注释、拖尾逗号）
- 中文允许出现在字符串值里
- 不要在标签外再放任何 JSON 或 markdown 代码块
- 如某个字段无内容，用空数组或空字符串，不要用 null
- **只输出被要求的 section 键**，未要求的 section 键不要出现在 JSON 里
"""


def render_analysis_prompt(
    *,
    repo_name: str,
    repo_path: str,
    default_branch: str,
    sections: list[str] | None = None,
) -> str:
    """Render an analysis prompt for the given sections.

    - `sections=None` → run all four tasks (default full analysis)
    - `sections=["concepts"]` → only regenerate concepts
    - Invalid sections are silently ignored
    """
    ordered = [s for s in SECTIONS if (sections is None or s in sections)]
    if not ordered:
        ordered = list(SECTIONS)

    preamble = (
        PREAMBLE
        .replace("{repo_name}", repo_name)
        .replace("{repo_path}", repo_path)
        .replace("{default_branch}", default_branch)
    )

    tasks_text = "\n".join(_TASK_BY_SECTION[s] for s in ordered)
    output_body = ",\n".join(_EXAMPLE_BY_SECTION[s] for s in ordered)

    output_block = (
        "# 输出格式（严格遵守）\n\n"
        "分析完成后，把结果**只用一次**用如下标签包起来输出：\n\n"
        "<ANALYSIS>\n"
        "{\n"
        + output_body
        + "\n}\n"
        "</ANALYSIS>\n\n"
        + OUTPUT_RULES
    )

    return preamble + "\n" + tasks_text + "\n" + output_block
