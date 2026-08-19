# Default Agent Design

## Goal

Choose one global default code agent on the Agent settings page and use it automatically throughout repository workflows, without showing agent switchers inside repository pages.

## Persistence and API

Store `default_agent_id` next to the existing `agents` list in `agents.yaml`. Reading the default validates that the referenced agent still exists and falls back deterministically to the first configured agent. The agents API marks the default agent and exposes a small endpoint to change it.

## UI behavior

Agent settings renders a “Set as default / Current default” action on every card. Repository chat, architecture analysis, deep dives, and the execution panel load the same default from `GET /api/agents`; their agent switcher controls are removed. Existing analysis/session provenance continues to display which agent produced historical output.

If no agent is configured, existing disabled-button behavior remains. Failed default updates surface an error on the settings page.

## Scope

The default is application-global, not per repository or browser. CLI commands, parsers, session records, and historical conversations are unchanged.
