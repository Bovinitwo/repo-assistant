#!/usr/bin/env bash
# 同时启动前后端。Ctrl+C 停止两个进程。
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

BACKEND_PORT=16767
FRONTEND_PORT=26767

free_port() {
  local port=$1
  local pids
  pids=$(lsof -ti tcp:"$port" 2>/dev/null || true)
  if [ -n "$pids" ]; then
    echo "[repo-assistant] 端口 $port 被占用（pid: $pids），先释放..."
    echo "$pids" | xargs kill -9 2>/dev/null || true
    sleep 0.5
  fi
}

free_port "$BACKEND_PORT"
free_port "$FRONTEND_PORT"

echo "[repo-assistant] 后端依赖同步..."
(cd server && uv sync --quiet)

if [ ! -d web/node_modules ]; then
  echo "[repo-assistant] 前端依赖安装..."
  (cd web && npm install --silent)
fi

echo "[repo-assistant] 启动后端 :$BACKEND_PORT"
(cd server && uv run uvicorn app.main:app --reload --host 127.0.0.1 --port "$BACKEND_PORT") &
BACKEND_PID=$!

echo "[repo-assistant] 启动前端 :$FRONTEND_PORT"
(cd web && npm run dev) &
FRONTEND_PID=$!

cleanup() {
  echo
  echo "[repo-assistant] 关闭..."
  kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true
  # 兜底：再按端口清理一次，防止 uvicorn / next 派生的子进程残留
  free_port "$BACKEND_PORT"
  free_port "$FRONTEND_PORT"
  wait 2>/dev/null || true
  exit 0
}
trap cleanup INT TERM

wait
