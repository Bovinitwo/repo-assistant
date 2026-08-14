"""Prompt templates for the repo analyzer.

Bilingual: `render_analysis_prompt(..., locale='en'|'zh')` picks the
system-prompt language. Default is English so open-source contributors
get English-language architecture output by default.
"""
from __future__ import annotations


SECTIONS = ("overview", "domains", "concepts", "directories", "flows")


# ────────────────────────── Chinese templates ─────────────────────────────

PREAMBLE_ZH = """\
你是这个代码仓库的资深架构师。请完成下面的只读分析任务，
**不要**修改任何文件、不要执行 git 命令、不要安装依赖，只做静态阅读和归纳。

# 仓库信息
名称: {repo_name}
路径: {repo_path}
默认分支: {default_branch}

{audience_preamble}

# 分析任务
"""


TASK_OVERVIEW_ZH = """\
## 任务：5 分钟入门总纲

写一张"新人 5 分钟能读懂"的总纲，位于所有 section 之上。
这一部分是**帮读者建立坐标系**的，不是罗列细节。

产出：
- pitch: **一句话讲清楚这个 repo 是什么**（15-40 字，用类比或口语化描述都行，
  如 "让你在浏览器里操控 Claude Code / Codex 这类命令行 agent 分析代码仓库"）
- core_narrative: **一段场景叙事**（150-350 字），讲一个具体主线场景的全流程。
  从用户/外部输入的第一个动作开始，一直讲到最终产物落地。用具体名字（真实的
  函数/表/端点名），别用"某模块""某服务"这种空话。目标是读者读完这段就有个
  完整的心智回路。
- mental_model: 3-5 句话，每句一个"必须先建立的心智模型"。例如：
  · "本 repo 本质是……"
  · "核心抽象是……和……"
  · "特殊/反直觉的一点是……"
- reading_order: 5 个字符串数组，**新人推荐的 5 步阅读顺序**。每步形如
  "先读 X（原因）"，如 "先读 server/app/main.py 看整个 FastAPI 应用怎么起
  来"。这是给读者的**具体行动清单**。
- one_gotcha: 1-2 个新手容易踩的坑或反直觉之处（如 "别以为 agent 会话是持久
  的——它跑完就没了，只有 events 会持久化"）。字符串数组，每条 20-60 字。
"""


TASK_DOMAINS_ZH = """\
## 任务：服务领域架构图

浏览 repo 结构（顶层目录、包结构、README、关键配置文件），识别 3-10 个
**服务领域 / 关键模块**。领域粒度介于「文件」和「整个 repo」之间，通常
一个领域对应一个功能子系统。

对每个领域产出：
- id: 短标识（英文 snake_case，如 `api`、`agent_engine`）
- name: 中文名（如「API 层」、「Agent 引擎」）
- purpose: 一句话职责（**用具体场景开头**，如 "接收 HTTP 请求，把它转成 agent
  session 或分析任务；不做业务判断"）
- layer: 分层标签，从这些里选：`接入层` | `业务层` | `基础设施`
- paths: 该领域对应的目录 glob 列表（如 `["server/app/api/**"]`）
- key_files: 3-5 个代表性文件的相对路径
- analogy: **用一句熟悉的类比**（如 "相当于 Rails 的 controller 层" /
  "类似 systemd 的进程管理器" / "像 Redis 的 pub/sub 频道分发"）
- entry_point: 想理解这个领域，**从这 1 个文件读起**（相对路径）
- if_removed: 如果去掉这个领域，系统会怎样（1 句，突显它的边界价值）

再产出领域之间的依赖关系（边）：
- from: 上游领域 id
- to: 下游领域 id
- kind: `uses` | `orchestrates` | `implements` | `depends_on`
- reason: 一句话为什么
"""


TASK_CONCEPTS_ZH = """\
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
- purpose: 一句话说明（说清楚**它承担什么责任**，别只说"是一个 X 类"）
- fields: 关键字段名列表（可空）
- relations: [{ "to": 另一个概念名, "kind": "belongs_to" | "has_many" | "uses" | "extends" }]（可空）
- why_key: 一句话说明**为什么关键**（如 "所有分析结果都归属它，没它整条链就断了"，
  别只说 "它是核心的" 这种废话）
- analogy: 一句类比（如 "相当于 Node.js 的 EventEmitter"、"类似数据库里的
  meta 表"）；不易类比时可留空字符串
- without_it: 如果没有这个概念，系统会怎样（1 句，能凸显它的边界）
- vs: 如果和某个相邻概念容易混淆，写"vs XxxYyy: 区别在 …"（可空）
- code_snippet: 3-8 行**典型使用/构造**的代码摘录（用 markdown 代码块格式，
  保留原缩进）；用 `\\n` 分隔换行；不容易给出简短代码时可留空字符串
"""


TASK_DIRECTORIES_ZH = """\
## 任务：关键目录结构

识别项目里 **10-25 个**关键目录（可跨深度：既包含顶层大目录如 `server/app/`，也包含
下面的功能子目录如 `server/app/api/`、`server/app/agents/parsers/`）。忽略
`node_modules/`、`.venv/`、`build/`、`__pycache__/`、`.next/` 等构建/缓存目录。

对每个产出：
- path: 相对仓库根的目录路径，**必须以斜杠 `/` 结尾**（如 `server/app/api/`）
- name: 目录最后一段（如 `api`）
- role: 简短标签（3-8 字，如 `接入层`、`数据模型`、`前端组件`、`Agent 集成`）
- purpose: 一句话概述（10-25 字）
- problem_solved: 这个目录**解决什么问题**（而不是"放什么文件"）。80-200 字，
  从"如果没这个目录会怎样"或"这一层的抽象为什么必要"入手。
- mental_model: 一句心智模型（如 "把 CLI 子进程封装成一个可订阅的 event 流"、
  "REST 端点的薄壳，业务在 service 层"）
- upstream: 相对仓库根的路径数组，列出**依赖这个目录的**上游位置，可空
- downstream: 相对仓库根的路径数组，列出这个目录**依赖的**下游位置，可空
- typical_edits: 3-6 条"想加/改 X 就动这里"的常见编辑场景，字符串数组。
  每条形如 `"新增一个 HTTP 端点 → 在 api/repos.py 加 @router 装饰的函数"`
- files: 该目录里 3-6 个代表性文件，每项是对象 `{ "name": "repos.py", "summary": "一句话说明这个文件干什么" }`
"""


TASK_FLOWS_ZH = """\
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
    - kind: 从 `input` | `process` | `storage` | `output` 里选
    - label: 简短显示名（8-16 字，如 `Git 服务`、`sync_history 表`）
    - detail: 一句话说明这个节点在流程里承担什么（20-60 字）
    - decides: **这一步做了什么关键决策/判断**；纯"透传"节点留空。
- edges: 有向边数组，每条边：
    - from: 源节点 id
    - to: 目标节点 id
    - data: **这条边上传输的数据是什么**（10-30 字）
"""


OUTPUT_RULES_ZH = """\
**规则**：
- 严格 JSON（不允许注释、拖尾逗号）
- 中文允许出现在字符串值里
- 不要在标签外再放任何 JSON 或 markdown 代码块
- 如某个字段无内容，用空数组或空字符串，不要用 null
- **只输出被要求的 section 键**，未要求的 section 键不要出现在 JSON 里
"""

OUTPUT_HEADER_ZH = "# 输出格式（严格遵守）\n\n分析完成后，把结果**只用一次**用如下标签包起来输出：\n\n"


# ────────────────────────── English templates ─────────────────────────────

PREAMBLE_EN = """\
You are a senior architect on this repository. Perform the read-only analysis
task below. **Do NOT** modify files, run git commands, or install
dependencies — only read and synthesize.

# Repository
Name: {repo_name}
Path: {repo_path}
Default branch: {default_branch}

{audience_preamble}

# Analysis tasks
"""


TASK_OVERVIEW_EN = """\
## Task: 5-Minute Onboarding

Write a "newcomer can grasp in 5 minutes" overview, sitting above every
other section. Its job is to **establish a coordinate system**, not to
enumerate details.

Produce:
- pitch: **A one-sentence description of what this repo is** (10-25 words).
  An analogy or conversational phrasing is fine —
  e.g. "Drive command-line agents like Claude Code / Codex from your browser
  to analyze code repositories."
- core_narrative: **One narrative paragraph (100-300 words)** telling one
  concrete end-to-end scenario. Start with the first external input (user
  click, cron tick, webhook, whatever) and go all the way to the final
  artifact. Use *real names* (real function / table / endpoint names) — don't
  say "some module" or "a service." The reader should walk away with a
  complete mental loop.
- mental_model: 3-5 sentences, each capturing one **must-hold mental model**.
  For example:
  · "This repo is essentially …"
  · "The core abstractions are … and …"
  · "One thing that surprises people is …"
- reading_order: An array of 5 strings, a **5-step recommended reading
  order for a newcomer**. Each step should read like "Start with X (why)."
  e.g. "Start with server/app/main.py to see how the FastAPI app boots."
  This is a concrete action list.
- one_gotcha: 1-2 counter-intuitive traps a newcomer might fall into
  (e.g. "Don't assume agent sessions persist — the subprocess dies at exit;
  only the events table is durable."). Array of 15-45-word strings.
"""


TASK_DOMAINS_EN = """\
## Task: Service-Domain Architecture

Skim the repo structure (top-level directories, package layout, README, key
config files) and identify **3-10 service domains / key modules**. A domain
sits between "single file" and "the whole repo" — typically one functional
subsystem.

For each domain, produce:
- id: short identifier (English snake_case, e.g. `api`, `agent_engine`)
- name: display name in Title Case (e.g. "API Layer", "Agent Engine")
- purpose: one-sentence responsibility, **starting with a concrete scenario**
  (e.g. "Receives HTTP requests and turns them into agent sessions or
  analysis jobs; no business logic.")
- layer: pick from `access layer` | `business layer` | `infrastructure`
- paths: array of directory globs (e.g. `["server/app/api/**"]`)
- key_files: 3-5 representative file paths (relative to repo root)
- analogy: **one familiar analogy** (e.g. "Like a Rails controller layer",
  "Similar to systemd's process manager", "Like Redis pub/sub channel
  dispatch")
- entry_point: **the single file to read first** to understand this domain
- if_removed: what would happen if this domain vanished (1 sentence,
  spotlighting its edge value)

Then produce the dependency edges between domains:
- from: upstream domain id
- to: downstream domain id
- kind: `uses` | `orchestrates` | `implements` | `depends_on`
- reason: one-sentence rationale
"""


TASK_CONCEPTS_EN = """\
## Task: Key Internal Concepts

Identify **5-15 core abstractions / entities / interfaces / enums** in the
repo. Selection criteria:
- Referenced widely (high fan-in)
- Appears in public APIs or data models
- Something a reader **must understand first** to read the system

For each concept, produce:
- name: original CamelCase name (e.g. `AgentSession`)
- zh_name: (optional) Chinese short name (2-8 chars) — helpful for zh readers
- kind: pick from `Entity` | `Interface` | `ValueObject` | `Enum` | `Service`
- file: relative path where it's defined
- line: line number (best-effort estimate)
- purpose: one-sentence description of **what responsibility it carries** —
  never merely "is an X class"
- fields: array of key field names (may be empty)
- relations: array of `{"to": "OtherConcept", "kind": "belongs_to" | "has_many" | "uses" | "extends"}` (may be empty)
- why_key: one sentence explaining **why it matters** (e.g. "All analysis
  results belong to it; remove it and the whole chain breaks." — not "it's
  central")
- analogy: one-sentence analogy (e.g. "Like Node.js's EventEmitter", "Similar
  to a database meta table"); empty string if no natural fit
- without_it: what the system would look like if this concept didn't exist
  (one sentence, sharpening its boundary)
- vs: if easily confused with a neighboring concept, write "vs YyyZzz:
  differs in ..." (may be empty)
- code_snippet: 3-8 lines showing **typical use / construction** (markdown
  code block, preserved indentation); use `\\n` for line breaks; empty
  string if a short snippet is hard to give
"""


TASK_DIRECTORIES_EN = """\
## Task: Key Directory Map

Identify **10-25 key directories** (mix of depths — top-level dirs like
`server/app/` and functional sub-dirs like `server/app/api/`,
`server/app/agents/parsers/`). Skip build/cache directories like
`node_modules/`, `.venv/`, `build/`, `__pycache__/`, `.next/`.

For each directory, produce:
- path: repo-relative path **ending with `/`** (e.g. `server/app/api/`)
- name: last segment (e.g. `api`)
- role: short tag (3-6 words, e.g. `access layer`, `data model`,
  `frontend components`, `agent integration`)
- purpose: one-sentence summary (5-15 words)
- problem_solved: **what problem this directory solves** (not what files it
  holds). 50-180 words. Frame it as "what would go wrong without this
  directory" or "why this layer of abstraction is necessary."
- mental_model: one-sentence mental model (e.g. "Wraps CLI subprocesses as a
  subscribable event stream", "Thin shell over REST endpoints — business
  logic lives in the service layer")
- upstream: array of repo-relative paths that **depend on** this directory
  (may be empty)
- downstream: array of repo-relative paths this directory **depends on**
  (may be empty)
- typical_edits: 3-6 concrete "if you want to add/change X, edit here"
  entries. e.g. `"Add an HTTP endpoint → add an @router-decorated function in api/repos.py"`
- files: 3-6 representative files, each `{"name": "repos.py", "summary": "one-sentence description of what this file does"}`
"""


TASK_FLOWS_EN = """\
## Task: Key Data Flows

Identify **3-8 end-to-end key data flows** in this repo (business or
technical scenarios). For each flow, describe where the data enters, what
processing happens, and where it lands. Aim for **5-12 nodes per flow**.

Selection criteria:
- Cover the reader's most important paths (e.g. "request in → processed → stored / returned")
- Prefer flows that cross module boundaries (more interesting than an API
  call that returns in-line)
- Cover different trigger types (user action, scheduled job, external
  callback, message event, ...)

For each flow, produce:
- id: short identifier (English snake_case, e.g. `sync_flow`)
- name: display name (e.g. "Manual sync with iteration summary")
- purpose: 1-2 sentence description of what this flow does and why it
  matters
- nodes: array of nodes, each with:
    - id: unique id within this flow (e.g. `user`, `api`, `git_service`)
    - kind: one of `input` | `process` | `storage` | `output`
    - label: short display name (2-6 words, e.g. `Git service`, `sync_history table`)
    - detail: one-sentence description of this node's job in the flow
    - decides: **the key decision or check this step makes**; empty string for
      pure pass-through nodes.
- edges: array of directed edges, each with:
    - from: source node id
    - to: target node id
    - data: **what data flows on this edge** (5-15 words)
"""


OUTPUT_RULES_EN = """\
**Rules:**
- Strict JSON (no comments, no trailing commas).
- Non-ASCII characters are OK inside string values.
- Do NOT wrap the tagged block in another JSON or markdown code block.
- If a field has no value, use an empty array or empty string — not null.
- **Only emit the section keys that were requested**; other section keys must not appear in the JSON.
"""

OUTPUT_HEADER_EN = "# Output format (strict)\n\nAfter analysis, emit the result **exactly once** wrapped in the following tag:\n\n"


# ────────────────────────── Example JSON per section ──────────────────────

EXAMPLE_OVERVIEW = """\
  "overview": {
    "pitch": "...",
    "core_narrative": "...",
    "mental_model": ["...", "..."],
    "reading_order": ["Start with ... (why)", "..."],
    "one_gotcha": ["..."]
  }\
"""


EXAMPLE_DOMAINS = """\
  "domains": [
    {"id": "...", "name": "...", "purpose": "...", "layer": "...",
     "paths": ["..."], "key_files": ["..."],
     "analogy": "Like ...", "entry_point": "path/to/file.py",
     "if_removed": "..."}
  ],
  "edges": [
    {"from": "...", "to": "...", "kind": "uses", "reason": "..."}
  ]\
"""

EXAMPLE_CONCEPTS = """\
  "concepts": [
    {"name": "...", "zh_name": "...", "kind": "Entity", "file": "...", "line": 42,
     "purpose": "...", "fields": ["..."],
     "relations": [{"to": "...", "kind": "has_many"}],
     "why_key": "...", "analogy": "Like ...",
     "without_it": "...", "vs": "vs YyyZzz: ...", "code_snippet": "..."}
  ]\
"""

EXAMPLE_DIRECTORIES = """\
  "directories": [
    {"path": "server/app/api/", "name": "api", "role": "access layer",
      "purpose": "HTTP routing and SSE orchestration",
      "problem_solved": "Decouples HTTP semantics from business impl ...",
      "mental_model": "Thin shell over REST endpoints; logic lives in service layer",
      "upstream": ["web/lib/api.ts"],
      "downstream": ["server/app/git/", "server/app/agents/"],
      "typical_edits": ["Add endpoint → new @router function", "Change SSE events → adjust gen() yield logic"],
      "files": [
        {"name": "repos.py", "summary": "Repo CRUD + sync endpoints"},
        {"name": "agents.py", "summary": "Agent session lifecycle + SSE stream"}
      ]}
  ]\
"""

EXAMPLE_FLOWS = """\
  "flows": [
    {"id": "sync_flow", "name": "Manual sync with iteration summary",
      "purpose": "User triggers git pull; produces changed_files and llm_summary written to sync_history.",
      "nodes": [
        {"id": "user", "kind": "input",   "label": "User",    "detail": "Clicks Sync & Analyze on the sync panel", "decides": ""},
        {"id": "api",  "kind": "process", "label": "POST /repos/:id/sync", "detail": "Access layer; orchestrates git + analysis + persistence", "decides": "Short-circuits if last_synced_sha is unchanged"},
        {"id": "sync_history", "kind": "storage", "label": "sync_history table", "detail": "Persists from_sha, to_sha, changed_files, summary", "decides": ""}
      ],
      "edges": [
        {"from": "user", "to": "api", "data": "repo_id"},
        {"from": "api",  "to": "sync_history", "data": "from_sha→to_sha + changed_files + summary"}
      ]
    }
  ]\
"""


# ────────────────────────── Assembly ──────────────────────────────────────

_TASK_BY_SECTION_ZH: dict[str, str] = {
    "overview": TASK_OVERVIEW_ZH,
    "domains": TASK_DOMAINS_ZH,
    "concepts": TASK_CONCEPTS_ZH,
    "directories": TASK_DIRECTORIES_ZH,
    "flows": TASK_FLOWS_ZH,
}

_TASK_BY_SECTION_EN: dict[str, str] = {
    "overview": TASK_OVERVIEW_EN,
    "domains": TASK_DOMAINS_EN,
    "concepts": TASK_CONCEPTS_EN,
    "directories": TASK_DIRECTORIES_EN,
    "flows": TASK_FLOWS_EN,
}

_EXAMPLE_BY_SECTION: dict[str, str] = {
    "overview": EXAMPLE_OVERVIEW,
    "domains": EXAMPLE_DOMAINS,
    "concepts": EXAMPLE_CONCEPTS,
    "directories": EXAMPLE_DIRECTORIES,
    "flows": EXAMPLE_FLOWS,
}


def _is_zh(locale: str | None) -> bool:
    return (locale or "").lower().startswith("zh")


def render_analysis_prompt(
    *,
    repo_name: str,
    repo_path: str,
    default_branch: str,
    sections: list[str] | None = None,
    audience_level: str | None = None,
    locale: str | None = None,
) -> str:
    """Render an analysis prompt for the given sections and locale.

    - `sections=None` → all sections
    - `sections=["concepts"]` → only regenerate concepts
    - `locale='zh'` → Chinese prompt; otherwise English (default)
    """
    from app.audience import audience_preamble

    zh = _is_zh(locale)
    preamble_tpl = PREAMBLE_ZH if zh else PREAMBLE_EN
    task_by_section = _TASK_BY_SECTION_ZH if zh else _TASK_BY_SECTION_EN
    output_rules = OUTPUT_RULES_ZH if zh else OUTPUT_RULES_EN
    output_header = OUTPUT_HEADER_ZH if zh else OUTPUT_HEADER_EN

    ordered = [s for s in SECTIONS if (sections is None or s in sections)]
    if not ordered:
        ordered = list(SECTIONS)

    preamble = (
        preamble_tpl
        .replace("{repo_name}", repo_name)
        .replace("{repo_path}", repo_path)
        .replace("{default_branch}", default_branch)
        .replace("{audience_preamble}", audience_preamble(audience_level, locale=locale))
    )

    tasks_text = "\n".join(task_by_section[s] for s in ordered)
    output_body = ",\n".join(_EXAMPLE_BY_SECTION[s] for s in ordered)

    output_block = (
        output_header
        + "<ANALYSIS>\n"
        + "{\n"
        + output_body
        + "\n}\n"
        + "</ANALYSIS>\n\n"
        + output_rules
    )

    return preamble + "\n" + tasks_text + "\n" + output_block
