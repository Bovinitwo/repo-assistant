#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
RUN_DIR="$ROOT/.run"

signal_tree() {
  local signal=$1 pid=$2 child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do
    signal_tree "$signal" "$child"
  done
  kill "-$signal" "$pid" 2>/dev/null || true
}

tree_matches() {
  local pid=$1 expected=$2 child command
  command=$(ps -p "$pid" -o command= 2>/dev/null || true)
  [[ "$command" == *"$expected"* ]] && return 0
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do
    tree_matches "$child" "$expected" && return 0
  done
  return 1
}

stop_service() {
  local name=$1 pid_file=$2 expected=$3
  if [ ! -f "$pid_file" ]; then
    echo "[repo-assistant] $name is not running"
    return
  fi

  local pid
  pid=$(cat "$pid_file" 2>/dev/null || true)
  if [ -z "$pid" ] || ! kill -0 "$pid" 2>/dev/null; then
    echo "[repo-assistant] removing stale $name pid file"
    rm -f "$pid_file"
    return
  fi

  if ! tree_matches "$pid" "$expected"; then
    echo "[repo-assistant] refusing to stop pid $pid: its process tree is not $name" >&2
    rm -f "$pid_file"
    return
  fi

  echo "[repo-assistant] stopping $name (pid $pid)..."
  signal_tree TERM "$pid"
  local attempt
  for attempt in {1..30}; do
    if ! kill -0 "$pid" 2>/dev/null; then
      rm -f "$pid_file"
      echo "[repo-assistant] $name stopped"
      return
    fi
    sleep 0.1
  done
  signal_tree KILL "$pid"
  rm -f "$pid_file"
  echo "[repo-assistant] $name force-stopped"
}

stop_service frontend "$RUN_DIR/frontend.pid" "npm run dev"
stop_service backend "$RUN_DIR/backend.pid" "uv run uvicorn"
echo "[repo-assistant] all services stopped"
