#!/usr/bin/env bash
# Word timings → timeline (+ clip encode on NVENC) → soundtrack → GPU render. Run from the repo root.
set -euo pipefail
cd "$(dirname "$0")/../.."
PY=/d/ayuu/tts-venv/Scripts/python
step() { echo "[$(date +%T)] $*"; }

step "word timings";  $PY -u demo-film/edit/words.py | tail -1
step "timeline";      node demo-film/edit/build.mjs
step "soundtrack";    $PY -u demo-film/edit/mix.py | tail -3

step "stopping the demo stack to free memory for the render"
MSYS_NO_PATHCONV=1 wsl -e bash -lc 'cd /mnt/d/ayuu/yash/Banking-Backend-Application && STAFF_EMAIL_DOMAIN=banksphere.in docker compose -p banksphere-demo -f docker-compose.yml -f docker-compose.dev.yml stop' >/dev/null 2>&1 || true

step "render"
mkdir -p demo-film/out
cd demo-film/studio
B="$LOCALAPPDATA/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe"
npx remotion render src/index.ts BankSphere ../out/BankSphere-demo-film.mp4 \
  --gl=angle --browser-executable="$B" --concurrency="${CONC:-4}" \
  --codec=h264 --crf=17 --audio-codec=aac --audio-bitrate=320k --log=info 2>&1 | grep --line-buffered -E "Rendered|Encoded|Error|error" | awk 'NR%40==1 || /Error|error|Encoded/'
step "done"
