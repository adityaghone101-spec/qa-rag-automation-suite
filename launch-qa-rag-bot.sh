#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_ROOT="${1:-$SCRIPT_DIR}"

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js 22.5+ is required. Install from https://nodejs.org/"
  exit 1
fi

echo "Launching QA-RAG Setup Bot for: $TARGET_ROOT"
echo "Opening http://127.0.0.1:4310 (Press Ctrl+C to stop)"
(sleep 2 && (open "http://127.0.0.1:4310" 2>/dev/null || xdg-open "http://127.0.0.1:4310" 2>/dev/null || true)) &
exec node "$SCRIPT_DIR/bin/qa-rag.js" bot --root "$TARGET_ROOT" --port 4310
