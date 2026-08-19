# Repo Assistant

<p align="center">
  <strong>Understand any local git repository in minutes — architecture map, module portraits, and a code-aware chat that reads real files.</strong>
</p>

<p align="center">
  <a href="./README.md">English</a>
  ·
  <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="#quickstart"><img alt="license" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <a href="#quickstart"><img alt="python" src="https://img.shields.io/badge/python-3.11%2B-green.svg"></a>
  <a href="#quickstart"><img alt="node" src="https://img.shields.io/badge/node-%E2%89%A5%2018-green.svg"></a>
  <a href="#quickstart"><img alt="stars" src="https://img.shields.io/github/stars/OWNER/REPO?style=social"></a>
</p>

<!-- HERO SCREENSHOT — replace with a real screenshot before publishing -->
<p align="center">
  <img src="./docs/screenshots/hero.png" alt="Repo Assistant hero screenshot" width="820">
</p>

---

Repo Assistant is a **local-first** desktop-style web app for reading unfamiliar codebases. Point it at a git repository on your machine, and it will:

1. **Explain the architecture** — service domains, key concepts, directory map, and end-to-end data flows, all as interactive diagrams.
2. **Track iterations** — a two-click sync (`git fetch` → summarize new commits) so you never lose track of what changed.
3. **Chat with the code** — an agent (Claude Code, Codex, or OpenCode) runs *inside your repo* to answer questions, cite line numbers, and draw flow diagrams on the fly.

Everything runs on your machine. **No code leaves your laptop**, except for LLM inference calls that go through the agent CLI you already trust.

---

## Highlights

- **Architecture map** — cross-file dependency graph rendered with React Flow.
- **Module portraits** — Claude-generated descriptions of *what* each module does, *why* it matters, and *how* to start reading it.
- **Chat + code diagrams** — the agent can emit `<FLOW>`, `<TIMELINE>`, `<COMPARE>`, and `<MENTAL_MODEL>` blocks that render as interactive UI.
- **Deep-dive on any node** — click a concept / directory / flow to spawn a focused mini-analysis with code walkthroughs and gotchas.
- **Pin & recall** — save flow diagrams or full replies to a per-branch "favorites" shelf.
- **Bilingual UI + prompts** — switch between English and 简体中文 anywhere; the agent's system prompt and output track the UI language.
- **Bring your own agent** — no API keys needed. If `claude`, `codex`, or `opencode` work on your terminal, they work here. Configure them in `Agent settings`.

---

## Screenshots

> Replace these placeholders with your own screenshots before publishing.

| | |
|---|---|
| **Landing** — bilingual switch on the top-right ![](./docs/screenshots/landing.png) | **Architecture map** ![](./docs/screenshots/architecture.png) |
| **Data-flow diagram** ![](./docs/screenshots/data-flow.png) | **Chat with in-line flow diagram** ![](./docs/screenshots/chat.png) |
| **Deep dive on a concept** ![](./docs/screenshots/deep-dive.png) | **Sync timeline** ![](./docs/screenshots/sync.png) |

---

## Quickstart

### Prerequisites

- **Python ≥ 3.11** with [`uv`](https://docs.astral.sh/uv/) (fastest) or `pip`.
- **Node.js ≥ 18** with `npm`.
- At least one code-agent CLI installed and logged in:

```bash
claude --version    # Claude Code — https://docs.claude.com/en/docs/claude-code
codex --version     # Codex        — https://openai.com/codex
opencode --version  # OpenCode     — https://opencode.ai
```

Repo Assistant **does not manage API credentials**. Authentication is the CLI's job — install and log in with whichever agent you like.

### Run

```bash
# clone
git clone https://github.com/OWNER/REPO.git repo-assistant
cd repo-assistant

# background lifecycle
./start.sh
./restart.sh
./stop.sh

# foreground mode (Ctrl+C stops both services)
./scripts/dev.sh

# or start the two services yourself:
# ── backend (port 16767)
cd server && uv sync && uv run uvicorn app.main:app --reload --port 16767

# ── frontend (port 26767, another terminal)
cd web && npm install && npm run dev
```

Open <http://localhost:26767>, click **Add repo**, and point it at a local repository. On the landing page you can switch the UI language from English to 简体中文.

Background logs are written to `.run/logs/backend.log` and `.run/logs/frontend.log`.
The scripts use backend port `16767` and frontend port `26767`.

---

## How it works

```
┌─────────────────────────────────┐
│  Web UI (Next.js 14, React Flow)│
│  — locale-aware everywhere      │
└────────────┬────────────────────┘
             │  fetch / SSE
┌────────────▼────────────────────┐
│  FastAPI backend                │
│  ─ analyzer:  prompts + parsing │
│  ─ chat:      prompts + streams │
│  ─ agents:    CLI orchestration │
│  ─ store:     SQLite            │
└────────────┬────────────────────┘
             │  spawn (cwd = your repo)
┌────────────▼────────────────────┐
│  Code agent CLI                 │
│  (claude / codex / opencode)    │
└─────────────────────────────────┘
```

The backend renders a prompt in the user's chosen locale, spawns the configured agent CLI in the repo's working directory, streams stdout as SSE, parses structured `<FLOW>` / `<TIMELINE>` / `<COMPARE>` / `<EDIT>` / `<ANALYSIS>` tags out of the reply, and hands the pieces back to the UI.

More detail lives in [`ARCHITECTURE.md`](./ARCHITECTURE.md).

---

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 14 · React · Tailwind · shadcn/ui · React Flow |
| Backend | Python 3.11 · FastAPI · Pydantic · SQLAlchemy |
| Storage | SQLite (structured) · LanceDB (embeddings, optional) |
| Code parsing | tree-sitter |
| Git | GitPython |
| Agent transport | Subprocess + SSE stream |

---

## Project layout

```
repo-assistant/
├── server/                    # FastAPI backend
│   ├── app/
│   │   ├── api/               # HTTP + SSE routes
│   │   ├── analyzer/          # prompts + tree-sitter + parsing
│   │   ├── chat/              # chat orchestration + history
│   │   ├── agents/            # CLI integration (claude / codex / opencode)
│   │   ├── audience.py        # writing-style preamble (en / zh)
│   │   ├── config/            # agents.yaml
│   │   └── store/             # SQLite models
│   └── pyproject.toml
├── web/                       # Next.js frontend
│   ├── app/                   # pages (App Router)
│   ├── components/            # shadcn/ui + business components
│   └── lib/
│       ├── api.ts             # backend client
│       └── i18n.tsx           # locale context, dictionaries, hook
├── docs/screenshots/          # <— add your screenshots here
├── ARCHITECTURE.md
├── README.md
└── README.zh-CN.md
```

---

## Internationalization

Locale is chosen in the top-right of the landing page (or the compact toggle inside any repo view). It:

- Switches every UI string via a lightweight `useT()` context in `web/lib/i18n.tsx`.
- Updates the browser title, `<html lang>`, and meta description.
- Passes `locale` to the backend on every chat / analyze / deep-dive call, so the LLM's **system prompt and answer both switch language**.
- Persists to `localStorage` so returning users don't have to pick again.

Default is **English**. Adding a third language means adding one entry to the `DICT` map in `web/lib/i18n.tsx` and mirroring the prompt templates in `server/app/analyzer/prompts.py`, `server/app/chat/prompts.py`, `server/app/analyzer/deep_dive_prompts.py`, and `server/app/audience.py`.

---

## Contributing

Issues and PRs welcome. This is an early-stage MVP — the interesting places to help:

- **Screenshots** — replace the placeholders in `docs/screenshots/`.
- **New locales** — French, Japanese, Spanish, wherever your users are.
- **Prompt tuning** — better structured-output rules, more `<TIMELINE>` / `<COMPARE>` triggers.
- **New agent adapters** — any CLI that speaks streaming JSON (Aider, Gemini CLI, …).
- **Bug reports** — screenshots + the repo you were analyzing help enormously.

Please open an issue before starting a large change so we can align on shape.

---

## FAQ

**Does my code leave my machine?**
The Repo Assistant server is local. Your code is only sent to whichever LLM provider your agent CLI is configured to use. If you point `claude` at a self-hosted model, nothing external sees anything.

**Which agent should I install?**
Any one works. Claude Code is the most-tested. Codex and OpenCode have their own strengths (and pricing). You can configure all three and switch per-conversation.

**Can I analyze private / monorepo repositories?**
Yes. The analyzer reads only the paths you point it at.

**Does it work offline?**
The UI and Repo Assistant server work offline. The agent CLI needs whatever network access its own model requires.

---

## License

[MIT](./LICENSE)

---

<p align="center">
  If Repo Assistant saves you an afternoon of reading someone else's code, please consider ⭐ starring the repo — it really helps.
</p>
