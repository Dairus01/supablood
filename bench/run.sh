#!/bin/sh
# Measures Supablood on this machine in about a minute. Needs curl, and wrk for the speed part.
#   BIN=./supablood PORT=54399 sh bench/run.sh
set -eu
BIN=$(realpath "${BIN:-./supablood}")
export PORT=${PORT:-54399}
URL=http://127.0.0.1:$PORT
DIR=$(mktemp -d)
cd "$DIR"
PID=
trap 'kill $PID 2>/dev/null || true; rm -rf "$DIR"' EXIT
cat > schema.sql <<'SQL'
CREATE TABLE IF NOT EXISTS authors(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, title TEXT NOT NULL, author_id INTEGER REFERENCES authors(id));
SQL
printf '[posts]\nselect = "id > 0"\ninsert = "true"\n[authors]\nselect = "true"\n' > policies.toml
rss() { awk '/VmRSS/ {printf "%.1f MB\n", $2/1024}' "/proc/$PID/status"; }

start=$(date +%s%N)
"$BIN" > server.log 2>&1 &
PID=$!
until curl -fsS "$URL/rest/v1/" >/dev/null 2>&1; do sleep 0.01; done
end=$(date +%s%N)
echo "program size:          $(stat -c %s "$BIN" | awk '{printf "%.1f MB", $1/1048576}')"
echo "start to first answer: $(( (end - start) / 1000000 )) ms, with a new database"
sleep 2
echo "memory when idle:      $(rss)"

ANON=$(sed -n 's/^anon key: //p' server.log)
KEY=$(sed -n 's/^service_role key: //p' server.log)
post() { curl -fsS "$URL/rest/v1/$1" -H "apikey: $KEY" -H 'Content-Type: application/json' --data-binary @- >/dev/null; }
seq 1 100 | awk 'BEGIN{printf "["} {printf "%s{\"id\":%d,\"name\":\"Author %d\"}", (NR>1?",":""), $1, $1} END{print "]"}' | post authors
t=$(date +%s%N)
for b in 0 1 2 3 4 5 6 7 8 9; do
  seq $((b * 10000 + 1)) $((b * 10000 + 10000)) | awk 'BEGIN{printf "["} {printf "%s{\"id\":%d,\"title\":\"Post %d\",\"author_id\":%d}", (NR>1?",":""), $1, $1, $1%100+1} END{print "]"}' | post posts
done
echo "insert 100,000 rows:   $(( ($(date +%s%N) - t) / 1000000 )) ms, in 10 requests"

command -v wrk >/dev/null || { echo "install wrk for the speed part"; exit 0; }
# Requests use the anon key, so the access rule is part of what is measured
run() {
  name=$1; shift
  wrk -t2 -c16 -d8s --latency -H "apikey: $ANON" "$@" | awk -v n="$name" '/50%/ {a=$2} /99%/ {b=$2} /Requests\/sec/ {r=$2} /Non-2xx/ {e=" FAILED: " $0} END {printf "%-22s %6d requests/s, half within %s, 99%% within %s%s\n", n, r, a, b, e}'
}
echo "16 connections, 100,000 posts:"
run "  one row by id" "$URL/rest/v1/posts?select=id,title&id=eq.50000"
run "  50 rows" "$URL/rest/v1/posts?select=*&order=id&limit=50"
run "  50 rows and authors" "$URL/rest/v1/posts?select=title,authors(name)&order=id&limit=50"
echo 'wrk.method = "POST"; wrk.headers["Content-Type"] = "application/json"; wrk.body = "{\"title\":\"new\",\"author_id\":1}"' > post.lua
run "  insert one row" -s post.lua "$URL/rest/v1/posts"
echo "memory after all that: $(rss)"
