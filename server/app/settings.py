"""Application settings."""
from __future__ import annotations

import os
from pathlib import Path

# 项目根：server/app/settings.py → server/ → repo-assistant/
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
SERVER_ROOT = Path(__file__).resolve().parent.parent

DATA_DIR = Path(os.getenv("REPO_ASSISTANT_DATA", PROJECT_ROOT / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "app.db"
DB_URL = f"sqlite:///{DB_PATH}"

AGENTS_CONFIG_PATH = SERVER_ROOT / "app" / "config" / "agents.yaml"

CORS_ORIGINS = [
    "http://localhost:26767",
    "http://127.0.0.1:26767",
]
