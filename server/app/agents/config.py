"""Agent config loader (reads/writes agents.yaml).

Each agent has a single shell command string with `{task}` as a placeholder.
The command is executed via /bin/sh, so shell features (source, pipes, &&,
env vars, aliases) all work. The `{task}` placeholder is shell-escaped by
the runner before substitution.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict
from functools import lru_cache
from pathlib import Path

import yaml

from app.settings import AGENTS_CONFIG_PATH


@dataclass
class AgentConfig:
    id: str
    display_name: str
    command: str          # full shell command with {task} placeholder
    parser: str


@lru_cache(maxsize=1)
def load_agents(path: Path = AGENTS_CONFIG_PATH) -> dict[str, AgentConfig]:
    if not path.exists():
        return {}
    data = yaml.safe_load(path.read_text()) or {}
    result: dict[str, AgentConfig] = {}
    for item in data.get("agents", []):
        cfg = _normalize(item)
        result[cfg.id] = cfg
    return result


def _normalize(item: dict) -> AgentConfig:
    """Accept both the new (command: str) and old (command + args list) schemas."""
    cmd = item.get("command", "")
    args = item.get("args")
    if isinstance(args, list) and args:
        # legacy schema — join command + args, quoting values that need it
        parts = [cmd] + [_shq(a) for a in args]
        cmd = " ".join(parts)
    return AgentConfig(
        id=item["id"],
        display_name=item.get("display_name", item["id"]),
        command=cmd,
        parser=item.get("parser", "text"),
    )


def _shq(s: str) -> str:
    # {task} is a placeholder — never quote it, let the runner handle escaping
    if s == "{task}":
        return s
    if s and all(c.isalnum() or c in "-_.=:/@" for c in s):
        return s
    return "'" + s.replace("'", "'\"'\"'") + "'"


def save_agents(agents: dict[str, AgentConfig], path: Path = AGENTS_CONFIG_PATH) -> None:
    """Write config back to disk and invalidate the cache."""
    payload = {"agents": [asdict(a) for a in agents.values()]}
    if path.exists():
        existing = yaml.safe_load(path.read_text()) or {}
        default_agent_id = existing.get("default_agent_id")
        if default_agent_id in agents:
            payload["default_agent_id"] = default_agent_id
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(payload, allow_unicode=True, sort_keys=False))
    load_agents.cache_clear()


def update_agent(agent_id: str, command: str) -> AgentConfig:
    agents = dict(load_agents())
    if agent_id not in agents:
        raise KeyError(agent_id)
    old = agents[agent_id]
    updated = AgentConfig(
        id=old.id,
        display_name=old.display_name,
        command=command,
        parser=old.parser,  # parser is locked to agent type
    )
    agents[agent_id] = updated
    save_agents(agents)
    return updated


def get_agent(agent_id: str) -> AgentConfig | None:
    return load_agents().get(agent_id)


def list_agents() -> list[AgentConfig]:
    return list(load_agents().values())


def get_default_agent_id(path: Path = AGENTS_CONFIG_PATH) -> str | None:
    agents = load_agents(path)
    if not agents:
        return None
    data = yaml.safe_load(path.read_text()) if path.exists() else {}
    configured = (data or {}).get("default_agent_id")
    return configured if configured in agents else next(iter(agents))


def set_default_agent(agent_id: str, path: Path = AGENTS_CONFIG_PATH) -> str:
    agents = load_agents(path)
    if agent_id not in agents:
        raise KeyError(agent_id)
    payload = {
        "default_agent_id": agent_id,
        "agents": [asdict(agent) for agent in agents.values()],
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(payload, allow_unicode=True, sort_keys=False))
    load_agents.cache_clear()
    return agent_id
