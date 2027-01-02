#!/bin/bash
# Measures Supabase self hosted (the official Docker Compose setup) and Supablood on the
# same machine, one after the other, and prints a Markdown table. Needs docker, git, curl,
# wrk and a Supablood binary. Takes about 15 minutes, most of it downloading Supabase.
#   BIN=./supablood bash bench/compare.sh
set -euo pipefail
BIN=$(realpath "${BIN:-./supablood}")
WORK=$(mktemp -d)
OUT=${OUT:-$PWD/compare.md}
ms() { echo $(( ($(date +%s%N) - $1) / 1000000 )); }
mb() { awk '{printf "%.0f", $1/1048576}'; }
speed() { # name url apikey
  wrk -t2 -c16 -d10s --latency -H "apikey: $3" -H "Authorization: Bearer $3" "$2" |
    awk '/Requests\/sec/ {r=$2} /Non-2xx/ {bad=1} END {if (bad) print "failed"; else printf "%d", r}'
}

echo "== Supabase self hosted"
cd "$WORK"
git clone -q --depth 1 https://github.com/supabase/supabase sb
cd sb/docker
cp .env.example .env
# Fresh secrets, the way Supabase's own setup.sh makes them
sh utils/generate-keys.sh --update-env >/dev/null
SB_ANON=$(sed -n 's/^ANON_KEY=//p' .env)
# The pooler raises its open file limit on start, which CI runners only allow when Docker grants it
cat > docker-compose.override.yml <<'YML'
services:
  supavisor:
    ulimits:
      nofile:
        soft: 100000
        hard: 100000
YML
SB_COMMIT=$(git rev-parse --short HEAD)
docker compose pull -q
SB_SIZE=$(docker compose config --images | sort -u | xargs docker image inspect --format '{{.Size}}' | awk '{s+=$1} END {print s}' | mb)
# "Started" means every container reports healthy, which is what docker compose --wait checks
t=$(date +%s%N)
# The database pooler (supavisor) is left out: it needs a higher open file limit than
# GitHub's runners allow, and the HTTP APIs do not use it.
SERVICES=$(docker compose config --services | grep -v '^supavisor$' | tr '\n' ' ')
if ! docker compose up -d --wait --wait-timeout 600 $SERVICES >/dev/null 2>&1; then
  docker compose ps
  docker compose logs --tail 40 supavisor
  echo "Supabase did not become healthy within 10 minutes" >&2
  exit 1
fi
SB_START=$(ms "$t")
sleep 60
SB_CONTAINERS=$(docker compose ps -q | wc -l)
SB_MEM=$(docker stats --no-stream --format '{{.MemUsage}}' | awk '{v=$1; n=v+0; if (v ~ /GiB/) n*=1024; else if (v ~ /KiB/) n/=1024; s+=n} END {printf "%.0f", s}')
docker compose exec -T db psql -q -U postgres -d postgres <<'SQL'
CREATE TABLE public.posts (id int PRIMARY KEY, title text NOT NULL);
INSERT INTO public.posts SELECT g, 'Post ' || g FROM generate_series(1, 100000) g;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_posts ON public.posts FOR SELECT TO anon USING (id > 0);
GRANT SELECT ON public.posts TO anon;
NOTIFY pgrst, 'reload schema';
SQL
sleep 5
echo "  sample answer: $(curl -s -w ' (%{http_code})' "http://127.0.0.1:8000/rest/v1/posts?select=id,title&id=eq.50000" -H "apikey: $SB_ANON" -H "Authorization: Bearer $SB_ANON" | head -c 200)"
SB_ONE=$(speed one "http://127.0.0.1:8000/rest/v1/posts?select=id,title&id=eq.50000" "$SB_ANON")
SB_FIFTY=$(speed fifty "http://127.0.0.1:8000/rest/v1/posts?select=*&order=id&limit=50" "$SB_ANON")
docker compose down -v >/dev/null 2>&1

echo "== Supablood"
mkdir "$WORK/blood" && cd "$WORK/blood"
printf 'CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY, title TEXT NOT NULL);\n' > schema.sql
printf '[posts]\nselect = "id > 0"\n' > policies.toml
t=$(date +%s%N)
"$BIN" > server.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
until curl -fs "http://127.0.0.1:54321/rest/v1/" >/dev/null 2>&1; do sleep 0.005; done
BL_START=$(ms "$t")
BL_SIZE=$(stat -c %s "$BIN" | awk '{printf "%.1f", $1/1048576}')
BL_VERSION=$("$BIN" --version 2>/dev/null || sed -n 's/^supablood //p' server.log | head -1)
sleep 60
BL_MEM=$(awk '/VmRSS/ {printf "%.0f", $2/1024}' "/proc/$PID/status")
BL_ANON=$(sed -n 's/^anon key: //p' server.log)
BL_SERVICE=$(sed -n 's/^service_role key: //p' server.log)
for b in 0 1 2 3 4 5 6 7 8 9; do
  seq $((b * 10000 + 1)) $((b * 10000 + 10000)) | awk 'BEGIN{printf "["} {printf "%s{\"id\":%d,\"title\":\"Post %d\"}", (NR>1?",":""), $1, $1} END{print "]"}' |
    curl -fsS "http://127.0.0.1:54321/rest/v1/posts" -H "apikey: $BL_SERVICE" -H 'Content-Type: application/json' --data-binary @- >/dev/null
done
BL_ONE=$(speed one "http://127.0.0.1:54321/rest/v1/posts?select=id,title&id=eq.50000" "$BL_ANON")
BL_FIFTY=$(speed fifty "http://127.0.0.1:54321/rest/v1/posts?select=*&order=id&limit=50" "$BL_ANON")

CPU=$(lscpu | sed -n 's/^Model name: *//p' | head -1)
CORES=$(nproc)
RAM=$(free -g | awk '/Mem:/ {print $2}')
cat > "$OUT" <<MD
| | Supabase self hosted | Supablood |
| --- | --- | --- |
| Download | ${SB_SIZE} MB of Docker images | ${BL_SIZE} MB, one file |
| Containers or processes | ${SB_CONTAINERS} containers | 1 process |
| Start until ready | ${SB_START} ms until every container is healthy, images already downloaded | ${BL_START} ms until the first answer, new database |
| Memory when idle | ${SB_MEM} MB | ${BL_MEM} MB |
| One row by id, requests per second | ${SB_ONE} | ${BL_ONE} |
| 50 rows, requests per second | ${SB_FIFTY} | ${BL_FIFTY} |

Measured on ${CPU}, ${CORES} cores, ${RAM} GB of memory, $(date -u +'%d %B %Y'). Supabase is the official Docker Compose setup from supabase/supabase at commit ${SB_COMMIT}, with its default settings. Supablood is ${BL_VERSION}. Both used the anon key and an access rule on a table of 100,000 rows, with wrk at 16 connections for 10 seconds, requests going through Supabase's own API gateway. Memory is measured 60 seconds after start, before the speed test. Supabase's database pooler (supavisor) was left out because it cannot raise its open file limit on GitHub's runners, so Supabase's real totals are a little higher.
MD
cat "$OUT"
