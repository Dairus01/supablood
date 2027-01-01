#!/bin/sh
# Measure Supablood on this machine. Supabase self hosted is measured separately
# with its own Docker Compose setup; see bench/README.md.
set -eu
BIN=${BIN:-./supablood}

echo "Binary size:"
ls -lh "$BIN"

start=$(date +%s%N)
"$BIN" >/tmp/supablood.log 2>&1 &
PID=$!
until curl -fsS http://localhost:54321/rest/v1/ >/dev/null 2>&1; do sleep 0.01; done
end=$(date +%s%N)
echo "Time to first request: $(( (end - start) / 1000000 )) ms"

sleep 2
echo "Idle memory (RSS):"
ps -o rss= -p "$PID" | awk '{printf "%.1f MB\n", $1/1024}'

kill "$PID"
