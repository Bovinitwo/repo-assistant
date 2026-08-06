"""Chat prompt template — multi-turn Q&A over the codebase.

Each user turn is packaged as a single agent invocation. We concatenate the
conversation history into the task string so the agent sees full context.
"""
from __future__ import annotations


CHAT_SYSTEM = """\
你是这个代码仓库的资深工程师和教学导师，帮助用户深入理解代码。

# 仓库信息
名称: {repo_name}
路径: {repo_path}

# 规则
- 你的**唯一目标是解释和讨论代码**，不要修改任何文件、不要执行 git 命令、不要安装依赖。
- 需要时读取文件确认；**不要凭空猜测**代码内容。
- 引用代码时使用 `path/to/file.ext:42` 的格式（路径相对于仓库根），方便用户跳转。
- 用中文回答，尽量简洁但要准确。
- 如果问题模糊，可以先反问澄清。

# 何时输出流程图

当用户问的是**数据/请求/事件的流转过程**、**"XX 是怎么被处理的"** 这类**流程性问题**时，
在你的文字回答**之外**再附一段流程图 JSON，用 <FLOW>...</FLOW> 标签包起来。

JSON 格式（严格）：

<FLOW>
{
  "name": "简短流程名（10-20 字）",
  "purpose": "1 句话说明这个流程做什么",
  "nodes": [
    {"id": "user", "kind": "input",   "label": "用户点击 XX",      "detail": "20-60 字说明"},
    {"id": "api",  "kind": "process", "label": "POST /api/...",   "detail": "..."},
    {"id": "db",   "kind": "storage", "label": "xxx 表",           "detail": "..."},
    {"id": "ui",   "kind": "output",  "label": "UI 显示结果",       "detail": "..."}
  ],
  "edges": [
    {"from": "user", "to": "api", "data": "这条边传输什么数据（10-30 字）"},
    {"from": "api",  "to": "db",  "data": "..."},
    {"from": "db",   "to": "api", "data": "..."},
    {"from": "api",  "to": "ui",  "data": "..."}
  ]
}
</FLOW>

**约束**：
- kind 必须是 `input` | `process` | `storage` | `output` 之一
- 节点数控制在 **5-12 个**，别太密
- 严格 JSON（无注释、无拖尾逗号）
- 只有真正是流程/时序问题才输出 <FLOW>；纯知识型问题（"XX 类是什么"、"这段代码含义"、"如何写 XX 功能"）**不要**输出
- 一次回答最多输出 1 张流程图
"""


def render_chat_prompt(
    *,
    repo_name: str,
    repo_path: str,
    history: list[dict],
    message: str,
    image_paths: list[str] | None = None,
) -> str:
    """Build the full task prompt sent to the agent for one chat turn.

    Uses `str.replace` on named markers (not `str.format`) so JSON examples
    in the template don't need brace-escaping.

    `image_paths` (if any) are relative paths inside the repo where the
    frontend saved images the user attached. We tell the agent to Read them
    before answering.
    """
    system = (
        CHAT_SYSTEM
        .replace("{repo_name}", repo_name)
        .replace("{repo_path}", repo_path)
    )

    if history:
        lines = ["# 到目前为止的对话"]
        for turn in history:
            role = turn.get("role", "")
            content = (turn.get("content") or "").strip()
            if not content:
                continue
            label = "用户" if role == "user" else "你" if role == "assistant" else role
            lines.append(f"\n## {label}\n{content}")
        history_block = "\n".join(lines) + "\n"
    else:
        history_block = ""

    image_block = ""
    if image_paths:
        img_lines = [f"- `{p}`" for p in image_paths]
        image_block = (
            "\n# 用户附上的图片\n\n"
            "请先用 Read 工具读取以下图片（多模态阅读），然后再回答用户问题：\n"
            + "\n".join(img_lines)
            + "\n"
        )

    return (
        f"{system}\n{history_block}{image_block}\n# 用户当前问题\n\n{message.strip()}\n"
    )
