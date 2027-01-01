# Prompt for the coding agent

Run this from the repo root. It is the prompt used to build Supablood.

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
Follow the file layout in docs/PLAN.md. Keep docs/compat.md up to date for every supabase-js call.
Never claim a feature works until the test in tests/compat passes against real supabase-js.
```
