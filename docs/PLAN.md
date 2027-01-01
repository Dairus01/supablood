# Supablood build plan

The plan this repo is built from. Agents working on this repo should follow it.

## 1. What Supablood does (scope for tonight)

Must have (the demo fails without these):

1. **REST API (PostgREST style).** `GET/POST/PATCH/DELETE /rest/v1/<table>` with `select=`, `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `in`, `is`, `order`, `limit`, `offset`, `Prefer: return=representation`, `count=exact`. Stored in bsqlite.
2. **Auth (GoTrue style).** `POST /auth/v1/signup`, `POST /auth/v1/token?grant_type=password`, `grant_type=refresh_token`, `GET /auth/v1/user`, `POST /auth/v1/logout`. Passwords hashed with a slow hash from `std.crypto` (argon2 or scrypt if present, otherwise PBKDF2). JWTs signed with HS256 using the `jwt` package, same claim shape as Supabase (`sub`, `role`, `aud`, `exp`).
3. **API keys.** On first start, print an `anon` key and a `service_role` key, just like Supabase does.
4. **Row level security, simple version.** A small `policies.toml` with rules like `todos: select, update, delete where user_id = auth.uid()`. This is what makes it feel like Supabase, not a toy.
5. **One command to run:** `./supablood` creates `supablood.db`, prints the URL and keys.
6. **Works with the real supabase-js client.** This is the whole pitch. Test it with the official package.

Should have (do these if time allows, in this order):

7. **Realtime.** WebSocket at `/realtime/v1/websocket` speaking enough of the Phoenix channel protocol for `supabase.channel(...).on('postgres_changes', ...)`. Big demo value: two browser tabs updating live.
8. **Storage.** `/storage/v1/object/<bucket>/<path>` upload, download, list, delete, saved to a folder on disk.
9. **Dashboard.** A tiny table viewer at `/` built with `ui.web`: list tables, browse rows, see users.

Leave out tonight and say so in the README: Postgres wire protocol, SQL functions and RPC, edge functions, email sending, OAuth logins, magic links, migrations tooling, full Postgres SQL. Honesty here protects you from the "it does not do the same thing" crowd.

## 2. File layout

```
supablood/
  README.md
  LICENSE                  (MIT)
  blood.toml               (package file from `blood new`, pin the Blood version)
  install.sh               (downloads the right binary from GitHub Releases)
  src/
    main.blood             (reads flags and env, opens db, starts server, prints keys)
    config.blood           (port, data folder, JWT secret, keys)
    server.blood           (router: /rest/v1, /auth/v1, /realtime/v1, /storage/v1, /)
    rest/
      parse.blood          (turn query strings like ?age=gt.18&order=name.asc into a plan)
      sql.blood            (turn the plan into safe parameterized SQL for bsqlite)
      handler.blood        (GET, POST, PATCH, DELETE, Prefer headers, count)
    auth/
      users.blood          (users table, password hashing)
      tokens.blood         (JWT sign and verify, refresh tokens)
      handler.blood        (signup, token, user, logout)
    policy/
      load.blood           (read policies.toml)
      apply.blood          (add WHERE clauses for auth.uid())
    realtime/
      phoenix.blood        (join, leave, heartbeat, broadcast frames)
      changes.blood        (publish insert, update, delete events after each write)
    storage/
      handler.blood        (buckets as folders, upload, download, list, delete)
    dashboard/
      app.blood            (ui.web table viewer)
  tests/
    rest_tests.blood       (property tests for the filter parser)
    auth_tests.blood
    policy_tests.blood
  examples/
    todo-app/              (plain HTML plus supabase-js from a CDN, the demo app)
  bench/
    README.md              (exact machine, commands, numbers)
    run.sh                 (starts Supabase self host with Docker and Supablood, measures both)
  docs/
    compat.md              (table: every supabase-js call, works or not yet)
    demo.gif
```

## 3. Steps for tonight

Times are rough. You are on Windows, and Blood on Windows is experimental, so build on Linux.

**Step 0. Set up (30 minutes)**

1. Open WSL2 with Ubuntu 24.04 (or a cheap Linux cloud box). Blood needs Clang 16 or newer and a Haswell or newer CPU. If your CPU is older, set `BLOOD_CPU=generic`.
2. Install Blood:

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
blood new supablood && cd supablood && blood test && blood run
```

3. Read `skills/blood/SKILL.md` from the Blood repo into your coding agent's context. The community says this file is why agents write good Blood.
4. Install Node, then `npm i @supabase/supabase-js` in a scratch folder for testing.

**Step 1. Give the agent the spec (15 minutes)**

Paste this into Claude Code (Opus 5.6) from inside the project folder:

```text
Read skills/blood/SKILL.md from github.com/anomalyco/blood first and follow it.
Build "supablood": a single Blood binary that answers the Supabase HTTP APIs so an unchanged supabase-js v2 client works against it.
Storage: bsqlite, one file supablood.db. No Docker, no Postgres, no outside services.
Build in this order, with blood tests for each part before moving on:
1. /rest/v1 PostgREST subset: select, eq, neq, gt, gte, lt, lte, like, ilike, in, is, order, limit, offset, Prefer return=representation, count=exact. Parameterized SQL only.
2. /auth/v1 GoTrue subset: signup, token (password and refresh_token), user, logout. HS256 JWT with Supabase claim shape. Print anon and service_role keys on first start.
3. Simple row level security from policies.toml using auth.uid().
4. /realtime/v1/websocket Phoenix channel subset for postgres_changes insert, update, delete.
5. /storage/v1 object upload, download, list, delete to a local folder.
6. A small ui.web dashboard at / to browse tables and users.
Follow the file layout in docs/PLAN.md. Keep a docs/compat.md table of every supabase-js call and whether it works.
Never claim a feature works until a test against real supabase-js passes.
```

Save section 4 of this plan as `docs/PLAN.md` in the repo first, so the agent can follow it.

**Step 2. REST plus auth (about 2 hours)**

- Run several agent sessions in parallel on separate folders if you can (REST, auth, policies). Blood's fast checks make this workable.
- Write one Node test script that uses real supabase-js to sign up, log in, insert a todo, read it back, filter it and delete it. This script is your truth. Run it after every change.

**Step 3. Row level security plus the demo app (1 hour)**

- `examples/todo-app/index.html`: a plain page that loads supabase-js from a CDN, with login and a todo list. The only line that differs from a normal Supabase app is the URL.

**Step 4. Realtime (1 to 2 hours, stretch)**

- Two browser tabs, same todo list, a change in one appears in the other. This is the clip people will share.

**Step 5. Storage and dashboard (1 hour, stretch)**

**Step 6. Build releases (30 minutes)**

- Build release binaries for Linux x86-64, Linux arm64 and macOS Apple Silicon (ask a friend with a Mac, or use a GitHub Actions macOS runner). Attach them to a GitHub Release `v0.1.0`.
- `install.sh` downloads the right one. Test the one line install on a clean machine.

**Step 7. Honest benchmark (1 hour)**

- On the same machine, start official Supabase self host (Docker Compose) and Supablood. Measure: download size, number of processes or containers, idle memory, time from start to first answer, requests per second on a simple select with `oha` or `wrk`.
- Write the exact machine, OS, versions and commands in `bench/README.md`. Say clearly what Supabase does that Supablood does not. Do not claim "faster than Postgres"; the fair story is size, memory and setup time.

**Step 8. README, video, launch (1 to 2 hours)**

