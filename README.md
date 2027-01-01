<div align="center">

# 🩸 Supablood

**The Supabase APIs in one small file. No Docker. No Postgres.**

Keep `supabase-js`. Change 1 line. Written in [Blood](https://blood-lang.org).

</div>

> [!WARNING]
> **Work in progress.** This repo is the starting point. Nothing below works yet; the checklist shows what is being built. Blood itself is pre alpha and its crypto is not audited. Do not use this for real user data.

## The idea

Self hosting Supabase means a Docker Compose file with many containers and gigabytes of memory.
Supablood answers the same HTTP APIs from one program and one SQLite file (using `bsqlite`, the SQLite written in Blood), so an app built with `supabase-js` can point at it by changing the URL.

```diff
-const supabase = createClient("https://xyz.supabase.co", "<your Supabase anon key>")
+const supabase = createClient("http://localhost:54321", "<anon key Supablood prints>")
```

## Quickstart (once the first release is out)

```sh
curl -fsSL https://raw.githubusercontent.com/Dairus01/supablood/main/install.sh | sh
./supablood
```

On first start it creates `supablood.db`, then prints the URL, an `anon` key and a `service_role` key.

## What is being built

- [ ] REST, PostgREST style: `select`, `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `in`, `is`, `order`, `limit`, `offset`, `Prefer: return=representation`, `count=exact`
- [ ] Auth, GoTrue style: sign up, password login, refresh token, get user, log out, with JWTs shaped like Supabase's
- [ ] `anon` and `service_role` keys
- [ ] Simple row level security from `policies.toml`, using `auth.uid()`
- [ ] Realtime: `postgres_changes` over WebSocket
- [ ] Storage: upload, download, list and delete files in buckets
- [ ] A small dashboard to browse tables and users

Every supabase-js call and whether it works is tracked in [docs/compat.md](docs/compat.md). A feature is only ticked when the real `supabase-js` test in [tests/compat](tests/compat) passes.

## Not planned for now

Postgres wire protocol, SQL functions and RPC, edge functions, sending email, OAuth and magic link logins, full Postgres SQL.

## Benchmarks

None yet. When they come, they will compare download size, number of processes, idle memory and time to first request against Supabase self hosted on the same machine, with the exact commands in [bench/README.md](bench/README.md).

## Build from source

You need Blood on Linux (x86-64 or arm64) or macOS on Apple Silicon. Blood on Windows is experimental, so on Windows use WSL2 with Ubuntu.

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
git clone https://github.com/Dairus01/supablood && cd supablood
blood test
blood run
```

## Not affiliated with Supabase

Supablood is an unofficial project that aims to be compatible with the Supabase HTTP APIs. Supabase is a trademark of Supabase, Inc.

## License

MIT
