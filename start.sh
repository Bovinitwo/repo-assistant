#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
RUN_DIR="$ROOT/.run"
LOG_DIR="$RUN_DIR/logs"
BACKEND_PID_FILE="$RUN_DIR/backend.pid"
FRONTEND_PID_FILE="$RUN_DIR/frontend.pid"
BACKEND_LOG="$LOG_DIR/backend.log"
FRONTEND_LOG="$LOG_DIR/frontend.log"
BACKEND_PORT="${BACKEND_PORT:-16767}"
FRONTEND_PORT="${FRONTEND_PORT:-26767}"

mkdir -p "$LOG_DIR"

is_running() {
  local pid_file=$1
  [ -f "$pid_file" ] || return 1
  local pid
  pid=$(cat "$pid_file" 2>/dev/null || true)
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null
}

port_is_listening() {
  lsof -ti tcp:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

other_next_for_this_project() {
  local pid cwd
  for pid in $(pgrep -f 'next dev|next-server' 2>/dev/null || true); do
    cwd=$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
    if [ "$cwd" = "$ROOT/web" ]; then
      return 0
    fi
  done
  return 1
}

if ! is_running "$FRONTEND_PID_FILE" && other_next_for_this_project; then
  echo "[repo-assistant] error: another Next.js instance is already using this project's web/.next cache" >&2
  echo "[repo-assistant] stop the existing instance before running ./start.sh" >&2
  exit 1
fi
if ! is_running "$BACKEND_PID_FILE" && port_is_listening "$BACKEND_PORT"; then
  echo "[repo-assistant] error: backend port $BACKEND_PORT is already in use" >&2
  exit 1
fi
if ! is_running "$FRONTEND_PID_FILE" && port_is_listening "$FRONTEND_PORT"; then
  echo "[repo-assistant] error: frontend port $FRONTEND_PORT is already in use" >&2
  exit 1
fi

if ! command -v uv >/dev/null 2>&1; then
  echo "[repo-assistant] error: uv is not installed" >&2
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "[repo-assistant] error: npm is not installed" >&2
  exit 1
fi

echo "[repo-assistant] syncing backend dependencies..."
(cd "$ROOT/server" && uv sync --quiet)
if [ ! -d "$ROOT/web/node_modules" ]; then
  echo "[repo-assistant] installing frontend dependencies..."
  (cd "$ROOT/web" && npm install --silent)
fi

if is_running "$BACKEND_PID_FILE"; then
  echo "[repo-assistant] backend already running (pid $(cat "$BACKEND_PID_FILE"))"
else
  rm -f "$BACKEND_PID_FILE"
  echo "[repo-assistant] starting backend on http://127.0.0.1:$BACKEND_PORT"
  (cd "$ROOT/server" && nohup uv run uvicorn app.main:app --reload --host 127.0.0.1 --port "$BACKEND_PORT" >>"$BACKEND_LOG" 2>&1 & echo $! >"$BACKEND_PID_FILE")
fi

if is_running "$FRONTEND_PID_FILE"; then
  echo "[repo-assistant] frontend already running (pid $(cat "$FRONTEND_PID_FILE"))"
else
  rm -f "$FRONTEND_PID_FILE"
  echo "[repo-assistant] starting frontend on http://127.0.0.1:$FRONTEND_PORT"
  (cd "$ROOT/web" && nohup npm run dev -- -p "$FRONTEND_PORT" >>"$FRONTEND_LOG" 2>&1 & echo $! >"$FRONTEND_PID_FILE")
fi

sleep 1
if ! is_running "$BACKEND_PID_FILE" || ! is_running "$FRONTEND_PID_FILE"; then
  echo "[repo-assistant] startup failed; check logs in $LOG_DIR" >&2
  "$ROOT/stop.sh" >/dev/null 2>&1 || true
  exit 1
fi

echo "[repo-assistant] started"
echo "  frontend: http://127.0.0.1:$FRONTEND_PORT"
echo "  backend:  http://127.0.0.1:$BACKEND_PORT"
echo "  logs:     $LOG_DIR"
