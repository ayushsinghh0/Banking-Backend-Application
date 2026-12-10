#!/usr/bin/env bash
# Renders the film in chunks (each retried on failure, finished chunks kept), joins them losslessly and
# adds the soundtrack. Run from anywhere:  bash demo-film/edit/render.sh
set -uo pipefail
cd "$(dirname "$0")/../studio"
B="$LOCALAPPDATA/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe"
FFMPEG=${FFMPEG:-D:/ayuu/tts-venv/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe}
TOTAL=$(node -e "console.log(require('./src/timeline.json').total)")
CHUNK=${CHUNK:-2400}
OUT=../out
PARTS=$OUT/parts
mkdir -p "$PARTS"
[ "${FRESH:-0}" = 1 ] && rm -f "$PARTS"/*.mp4
: > "$PARTS/list.txt"

i=0
for ((s = 0; s < TOTAL; s += CHUNK)); do
  e=$((s + CHUNK - 1)); [ $e -ge $TOTAL ] && e=$((TOTAL - 1))
  part=$(printf "%s/p%02d.mp4" "$PARTS" $i)
  echo "file '$(printf "p%02d.mp4" $i)'" >> "$PARTS/list.txt"
  if [ ! -s "$part" ]; then
    ok=0
    for conc in 3 3 2 1; do
      echo "[$(date +%T)] chunk $i frames $s-$e (concurrency $conc)"
      if npx remotion render src/index.ts BankSphere "$part.tmp.mp4" --frames=$s-$e --muted --gl=angle \
        --browser-executable="$B" --concurrency=$conc --offthreadvideo-cache-size-in-bytes=1500000000 \
        --codec=h264 --crf=16 --log=error > "$PARTS/chunk$i.log" 2>&1 && [ -s "$part.tmp.mp4" ]; then
        mv "$part.tmp.mp4" "$part"; ok=1; break
      fi
      echo "[$(date +%T)] chunk $i failed: $(tr '\r' '\n' < "$PARTS/chunk$i.log" | grep -E 'No frame|rendering frame' | head -1 | cut -c1-160)"
    done
    [ $ok = 1 ] || { echo "[$(date +%T)] GAVE UP on chunk $i"; exit 1; }
  fi
  i=$((i + 1))
done

echo "[$(date +%T)] joining $i chunks and adding the soundtrack"
"$FFMPEG" -y -loglevel error -f concat -safe 0 -i "$PARTS/list.txt" -i public/soundtrack.wav \
  -map 0:v -map 1:a -c:v copy -c:a aac -b:a 320k -shortest -movflags +faststart "$OUT/BankSphere-demo-film.mp4"
echo "[$(date +%T)] FILM READY $(ls -la "$OUT/BankSphere-demo-film.mp4" | awk '{print $5}') bytes"
