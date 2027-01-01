<div align="center">

# 🩸 Supablood

**The Supabase APIs in one small file. No Docker. No Postgres.**

Keep `supabase-js`. Change 1 line. Written in [Blood](https://blood-lang.org).

</div>

> [!WARNING]
> **Early work in progress.** REST and email login work today and are tested with the real `supabase-js` on every push. Row level security is not built yet, so anyone with the anon key can read and write every table. Blood itself is pre alpha and its crypto is not audited. Do not use this for real user data.

## The idea

Self hosting Supabase means a Docker Compose file with many containers and gigabytes of memory.
Supablood answers the same HTTP APIs from one program and one SQLite file (using `bsqlite`, the SQLite written in Blood), so an app built with `supabase-js` can point at it by changing the URL.

```diff
-const supabase = createClient("https://xyz.supabase.co", "<your Supabase anon key>")
+const supabase = createClient("http://localhost:54321", "<anon key Supablood prints>")
```

## Quickstart (once the first release is out)

Until then, build it from source (see below).

```sh
curl -fsSL https://raw.githubusercontent.com/Dairus01/supablood/main/install.sh | sh
./supablood
```

On first start it creates `supablood.db`, runs `schema.sql` if one is in the folder, then prints the URL, an `anon` key and a `service_role` key. Create your tables in `schema.sql` (see [examples/schema.sql](examples/schema.sql)).

## What is being built

- [x] REST, PostgREST style: `select`, `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `in`, `is`, `not`, `order`, `limit`, `offset`, `range`, `single`, `maybeSingle`, `count: 'exact'`, insert one or many, update, delete, upsert
- [x] Auth, GoTrue style: sign up, password login, refresh token, get user, log out, with JWTs shaped like Supabase's and Argon2id password hashes
- [x] `anon` and `service_role` keys
- [ ] Simple row level security from `policies.toml`, using `auth.uid()`
- [ ] Realtime: `postgres_changes` over WebSocket
- [ ] Storage: upload, download, list and delete files in buckets
- [ ] A small dashboard to browse tables and users

Every supabase-js call and whether it works is tracked in [docs/compat.md](docs/compat.md). A feature is only ticked when the real `supabase-js` test in [tests/compat](tests/compat) passes.

## Not planned for now

Postgres wire protocol, SQL functions and RPC, edge functions, sending email, OAuth and magic link logins, full Postgres SQL.

## Size

The Linux x86-64 binary built by CI is about 5.5 MB, and that is the whole server: HTTP, SQLite, JWTs and password hashing, with nothing else to install.

## Benchmarks

None yet. When they come, they will compare download size, number of processes, idle memory and time to first request against Supabase self hosted on the same machine, with the exact commands in [bench/README.md](bench/README.md).

## Build from source

You need Blood on Linux (x86-64 or arm64) or macOS on Apple Silicon. Blood on Windows is experimental, so on Windows use WSL2 with Ubuntu.

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
git clone https://github.com/Dairus01/supablood && cd supablood
blood pkg lock
blood test
blood build -o supablood
cp examples/schema.sql schema.sql
./supablood
```

Then run the supabase-js tests against it:

```sh
cd tests/compat && npm install
SUPABLOOD_ANON_KEY=<the anon key it printed> npm test
```

## Not affiliated with Supabase

Supablood is an unofficial project that aims to be compatible with the Supabase HTTP APIs. Supabase is a trademark of Supabase, Inc.

## License

MIT
