<div align="center">

# 🩸 Supablood

**The Supabase APIs in one small file. No Docker. No Postgres.**

Keep `supabase-js`. Change 1 line. Written in [Blood](https://blood-lang.org).

</div>

> [!WARNING]
> **Early work in progress.** REST, email login, row level security, realtime and file storage work today and are tested with the real `supabase-js` on every push. Blood itself is pre alpha and its crypto is not audited. Do not use this for real user data.

## The idea

Self hosting Supabase means a Docker Compose file with many containers and gigabytes of memory.
Supablood answers the same HTTP APIs from one program and one SQLite file (using `bsqlite`, the SQLite written in Blood), so an app built with `supabase-js` can point at it by changing the URL.

```diff
-const supabase = createClient("https://xyz.supabase.co", "<your Supabase anon key>")
+const supabase = createClient("http://localhost:54321", "<anon key Supablood prints>")
```

## Quickstart

```sh
curl -fsSL https://raw.githubusercontent.com/Dairus01/supablood/main/install.sh | sh
./supablood
```

On first start it creates `supablood.db`, runs `schema.sql` if one is in the folder, then prints the URL, an `anon` key and a `service_role` key. Create your tables in `schema.sql` (see [examples/schema.sql](examples/schema.sql)) and your access rules in `policies.toml` (see below).

## Row level security

Rules live in `policies.toml`, next to `supablood.db`. Each rule is a SQL expression, and `auth.uid()` is the logged in user's id, or NULL when nobody is logged in:

```toml
# Each user sees and changes only their own todos.
[todos]
select = "user_id = auth.uid()"
insert = "user_id = auth.uid()"
update = "user_id = auth.uid()"
delete = "user_id = auth.uid()"

# Anyone can read notes, only logged in users can write them.
[notes]
select = "true"
insert = "auth.role() = 'authenticated'"
```

- A table or action with no rule is denied, like a Supabase table with row level security on and no policy.
- `all` covers every action that has no rule of its own.
- An insert or update that would leave a row breaking the rule, as it is stored, is undone and fails with error `42501`, and an upsert cannot overwrite a row the caller may not update.
- The `service_role` key skips every rule. Keep it on your server.
- Columns left out of an insert count as NULL when the rule is checked, so send the owner column yourself (for example `user_id`).

## Login limits

Too many tries get status `429` with a `Retry-After` header:

- 10 wrong passwords for one account from one visitor in 15 minutes, or 50 from everywhere.
- 30 logins and sign ups from one address in 5 minutes.

Supablood only listens on `127.0.0.1`, so it learns a visitor's address from the `X-Forwarded-For` header of your reverse proxy. Make sure the proxy sets it (in nginx: `proxy_set_header X-Forwarded-For $remote_addr;`). Without it the second limit is off, and all visitors share the 10 tries for an account.

## Realtime

Subscribe the normal supabase-js way. Open the page in two tabs and a change in one shows up in the other:

```js
supabase
  .channel("todos")
  .on("postgres_changes", { event: "*", schema: "public", table: "todos" }, (p) => console.log(p))
  .subscribe();
```

- Every table in `schema.sql` sends insert, update and delete events. SQLite triggers record each change, and the server sends it within a few milliseconds.
- Each subscriber only gets inserted and updated rows their `select` rule lets them see, the same rule REST uses. Delete events go to everyone who has a `select` rule for the table, with only the `id`, like Supabase.
- `filter: "column=eq.value"` works, and so do `neq`, `gt`, `gte`, `lt` and `lte`.
- Like Supabase's default, `old` on an update or delete holds only the `id`.

## Storage

Files live inside `supablood.db`, so your whole backend is still two files. Buckets are made with the `service_role` key, and files use the normal supabase-js calls:

```js
await supabase.storage.from("avatars").upload(`${user.id}/me.png`, file);
const { data } = await supabase.storage.from("avatars").download(`${user.id}/me.png`);
```

- Who may read and write files comes from a `[storage_objects]` section in `policies.toml`, with the columns `id`, `bucket_id`, `name` and `owner`. The example lets each user use a folder named after their user id.
- A public bucket serves files at `/storage/v1/object/public/<bucket>/<path>` with no key, so `getPublicUrl` works.
- Bucket size limits and allowed file types are checked. Uploads can be up to 50 MB.

## What is being built

- [x] REST, PostgREST style: `select`, `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `in`, `is`, `not`, `order`, `limit`, `offset`, `range`, `single`, `maybeSingle`, `count: 'exact'`, insert one or many, update, delete, upsert
- [x] Auth, GoTrue style: sign up, password login, refresh token, get user, log out, with JWTs shaped like Supabase's and Argon2id password hashes
- [x] `anon` and `service_role` keys
- [x] Row level security from `policies.toml`, using `auth.uid()` and `auth.role()`
- [x] Realtime: `postgres_changes` over WebSocket, on the same port, with row level security and `eq` style filters
- [x] Storage: buckets, upload, download, update, list and remove files, public buckets, with access rules from `policies.toml`
- [ ] A small dashboard to browse tables and users

Every supabase-js call and whether it works is tracked in [docs/compat.md](docs/compat.md). A feature is only ticked when the real `supabase-js` test in [tests/compat](tests/compat) passes.

## Not planned for now

Postgres wire protocol, SQL functions and RPC, edge functions, sending email, OAuth and magic link logins, full Postgres SQL.

## Size

The Linux x86-64 binary built by CI is about 5.5 MB, and that is the whole server: HTTP, WebSocket realtime, file storage, SQLite, JWTs, password hashing and row level security, with nothing else to install.

## Benchmarks

None yet. When they come, they will compare download size, number of processes, idle memory and time to first request against Supabase self hosted on the same machine, with the exact commands in [bench/README.md](bench/README.md).

## Build from source

You need Blood on Linux (x86-64 or arm64) or macOS on Apple Silicon. Blood on Windows is experimental, so on Windows use WSL2 with Ubuntu.

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/v0.0.30/tools/install/install.sh && sh install.sh --version 0.0.30
export PATH="$HOME/.blood/bin:$PATH"
git clone https://github.com/Dairus01/supablood && cd supablood
blood pkg lock
blood test
blood build -o supablood
cp examples/schema.sql schema.sql
cp examples/policies.toml policies.toml
./supablood
```

Then run the supabase-js tests against it:

```sh
cd tests/compat && npm install
SUPABLOOD_ANON_KEY=<the anon key it printed> SUPABLOOD_SERVICE_KEY=<the service_role key it printed> npm test
```

## Not affiliated with Supabase

Supablood is an unofficial project that aims to be compatible with the Supabase HTTP APIs. Supabase is a trademark of Supabase, Inc.

## License

MIT
