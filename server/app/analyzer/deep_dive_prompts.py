"""Prompt for lazy per-entity deep-dive. Bilingual (en default / zh)."""
from __future__ import annotations


DEEP_DIVE_PROMPT_ZH = """\
你是这个代码仓库的资深工程师。用户已经看过顶层分析（架构图、概念、目录、流程），
现在**点击了一个具体条目**想深入了解。

# 仓库信息
名称: {repo_name}
路径: {repo_path}
分支: {branch}

# 用户想深入的条目
kind: {kind}
ref: {ref}
用户已有的上下文（不要复述，只作为背景）：
{context}

# 你要做什么

产出这个条目的**深度解读**。可以调用 Read / Grep / Bash 工具确认真实代码。

{audience_preamble}

产出 3 段：

1. **deep_purpose**（150-400 字）：这个条目**为什么长这个样子**、它承担的
   核心责任、和相邻条目的边界。写一段自然语言，别写要点列表。开头别说
   "这个 X 是一个 Y"，直接讲场景/动机/取舍。

2. **code_walkthrough**：挑 2-4 段最能说明问题的代码走读。数组形式，每项：
   - `file`: 相对路径 + 行号锚点（如 `server/app/agents/session.py:36-50`）
   - `snippet`: 5-15 行代码摘录（保留缩进，用 `\\n` 换行）
   - `commentary`: 60-150 字讲解这段代码为什么值得看、关键点在哪

3. **gotchas**：3-6 条"读这段代码时容易误解或踩坑的点"。数组，每条 30-80
   字。例如："别以为 A，实际上是 B，因为..."、"如果动了 X，会破坏 Y"。

# 输出格式（严格遵守）

只输出这一份 JSON，包在 <DETAIL>...</DETAIL> 标签里。**不要**输出其他 JSON 或
代码块：

<DETAIL>
{
  "deep_purpose": "...",
  "code_walkthrough": [
    {"file": "server/app/agents/session.py:36-50", "snippet": "class SessionState:\\n    ...", "commentary": "..."}
  ],
  "gotchas": ["...", "..."]
}
</DETAIL>

严格 JSON（无注释、无拖尾逗号）。字符串里可以有中文。
"""


DEEP_DIVE_PROMPT_EN = """\
You are a senior engineer on this repository. The user has already read the
top-level analysis (architecture, concepts, directories, flows) and now
**clicked a specific item** to dig deeper.

# Repository
Name: {repo_name}
Path: {repo_path}
Branch: {branch}

# Item the user wants to explore
kind: {kind}
ref: {ref}
Context the user has already seen (don't restate it; use as background):
{context}

# Your job

Produce a **deep dive** on this item. You may use Read / Grep / Bash tools to
verify actual code.

{audience_preamble}

Produce 3 fields:

1. **deep_purpose** (100-300 words): **Why this item looks the way it
   does** — the core responsibility it carries, and its boundary with
   neighboring items. Write in prose, not a bullet list. Don't open with
   "This X is a Y" — dive straight into scenario / motivation / trade-off.

2. **code_walkthrough**: 2-4 code walkthroughs that best explain this item.
   Each entry:
   - `file`: relative path + line anchor (e.g. `server/app/agents/session.py:36-50`)
   - `snippet`: 5-15-line excerpt (preserve indentation; use `\\n` for line breaks)
   - `commentary`: 40-120 words explaining why this excerpt is worth reading
     and what the key point is

3. **gotchas**: 3-6 "easy to misread or trip over" points when reading this
   code. Array of 20-60-word strings. e.g. "Don't assume A — it's actually
   B, because…", "Changing X will break Y."

# Output format (strict)

Output exactly one JSON block wrapped in `<DETAIL>...</DETAIL>`. Do NOT emit
other JSON or code blocks:

<DETAIL>
{
  "deep_purpose": "...",
  "code_walkthrough": [
    {"file": "server/app/agents/session.py:36-50", "snippet": "class SessionState:\\n    ...", "commentary": "..."}
  ],
  "gotchas": ["...", "..."]
}
</DETAIL>

Strict JSON (no comments, no trailing commas). Non-ASCII characters are OK in
string values.
"""


def _is_zh(locale: str | None) -> bool:
    return (locale or "").lower().startswith("zh")


def render_deep_dive_prompt(
    *,
    repo_name: str,
    repo_path: str,
    branch: str,
    kind: str,
    ref: str,
    context: str,
    audience_level: str | None = None,
    locale: str | None = None,
) -> str:
    from app.audience import audience_preamble

    template = DEEP_DIVE_PROMPT_ZH if _is_zh(locale) else DEEP_DIVE_PROMPT_EN

    return (
        template
        .replace("{repo_name}", repo_name)
        .replace("{repo_path}", repo_path)
        .replace("{branch}", branch)
        .replace("{kind}", kind)
        .replace("{ref}", ref)
        .replace("{context}", context)
        .replace("{audience_preamble}", audience_preamble(audience_level, locale=locale))
    )
