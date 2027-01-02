<div align="center">

# 🩸 Supablood

**The Supabase APIs in one 6 MB file. No Docker. No Postgres.**

Keep `supabase-js`. Change 1 line. Written in [Blood](https://blood-lang.org).

[![ci](https://github.com/Dairus01/supablood/actions/workflows/ci.yml/badge.svg)](https://github.com/Dairus01/supablood/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/Dairus01/supablood?color=e11d48)](https://github.com/Dairus01/supablood/releases/latest)
[![license](https://img.shields.io/badge/license-MIT-e11d48)](LICENSE)

<img src="docs/assets/demo.gif" alt="A todo app made with supabase-js running on Supablood, open in two tabs that update each other live" width="860">

</div>

> [!WARNING]
> **Early work in progress.** Everything below is tested with the real `supabase-js` on every push, but Blood itself is pre alpha and its crypto is not audited. Keep backups, put HTTPS in front, and do not use it for real user data yet.

## Why

Self hosting Supabase means a Docker Compose file with a dozen containers and gigabytes of memory. Supablood answers the same HTTP APIs from one program and one SQLite file, so an app built with `supabase-js` works after you change one line.

| | Supabase self hosted | Supablood |
| --- | --- | --- |
| Download | 6.1 GB of Docker images | **5.9 MB**, one file |
| Containers or processes | 10 containers | **1 process** |
| Start until ready | 17 s | **20 ms** |
| Memory when idle | 844 MB | **9 MB** |
| One row by id | 2,455 requests/s | 9,040 requests/s |
| 50 rows | 2,160 requests/s | 5,880 requests/s |

<sub>Both measured one after the other on the same GitHub Actions machine (4 cores, AMD EPYC 7763, 15 GB) on 2 January 2027: Supabase's official Docker Compose setup with its defaults against the Supablood 0.2.0 release, the anon key and an access rule on a table of 100,000 rows, wrk at 16 connections. Supabase's start time is with its images already downloaded, and its database pooler was left out because it cannot start on GitHub's runners. Anyone can rerun it: [bench/compare.sh](bench/compare.sh).</sub>

Supablood is not Postgres: there are no SQL functions, no email or OAuth logins, no edge functions and no image resizing. The full list of what works is in [docs/compat.md](docs/compat.md), and how the numbers were measured is in [bench/README.md](bench/README.md).

## Quickstart

```sh
curl -fsSL https://raw.githubusercontent.com/Dairus01/supablood/main/install.sh | sh
./supablood
```

That is the whole install, on Linux (x86_64 or arm64) and Apple silicon Macs. On Windows, use WSL2. On first start Supablood creates `supablood.db`, runs `schema.sql` if one is in the folder, and prints the URL, an `anon` key and a `service_role` key. Open `http://localhost:54321/dashboard` to see your tables, users and files.

If Supablood saves you a Docker setup, a ⭐ helps other people find it.

## Switch by changing 1 line

```diff
-const supabase = createClient("https://xyz.supabase.co", "<your Supabase anon key>")
+const supabase = createClient("http://localhost:54321", "<anon key Supablood prints>")
```

Create your tables in `schema.sql` (see [examples/schema.sql](examples/schema.sql)) and your access rules in `policies.toml` (see below).

## Try the demo

The todo app in the GIF is [examples/todo-app/index.html](examples/todo-app/index.html), a plain page that uses `supabase-js` from a CDN.

```sh
cp examples/schema.sql examples/policies.toml .
./supablood
```

Then open `examples/todo-app/index.html` in two browser tabs, paste the `anon` key, sign up in one tab, log in with the same account in the other, and add todos.

## What works

- **Database:** PostgREST style filters, `or`, ordering, ranges, counts, upsert, related tables through foreign keys
- **Auth:** email and password sign up and login, refresh tokens, update user, log out, `auth.admin` user calls, login limits
- **Row level security:** rules in `policies.toml` with `auth.uid()` and `auth.role()`
- **Realtime:** `postgres_changes`, broadcast and presence over WebSocket, on the same port
- **Storage:** buckets, uploads, downloads, public files, signed URLs, move and copy
- **Dashboard:** browse and edit tables, users and files at `/dashboard`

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

## Related tables

Foreign keys in `schema.sql` link tables, so one call can fetch rows with what belongs to them:

```js
await supabase.from("posts").select("title, author:authors(name), comments(body), tags(name)");
await supabase.from("posts").select("*, comments!inner(body)").eq("comments.body", "hello");
await supabase.from("posts").select("*").or("title.eq.first,author_id.is.null");
```

Each table's own `select` rule applies inside the answer too. When two foreign keys link the same tables, name the column: `people!author_id(name)`.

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

Broadcast and presence work too, for chat, cursors and who is online. A normal channel is open to everyone with the `anon` key. A private one (`config: { private: true }`) follows a `[realtime_messages]` section in `policies.toml`, where `select` means receive and `insert` means send:

```toml
[realtime_messages]
select = "auth.uid() IS NOT NULL"
insert = "topic = 'user-' || auth.uid()"
```

## Storage

Files live inside `supablood.db`, so your whole backend is still two files. Buckets are made with the `service_role` key, and files use the normal supabase-js calls:

```js
await supabase.storage.from("avatars").upload(`${user.id}/me.png`, file);
const { data } = await supabase.storage.from("avatars").download(`${user.id}/me.png`);
```

- Who may read and write files comes from a `[storage_objects]` section in `policies.toml`, with the columns `id`, `bucket_id`, `name` and `owner`. The example lets each user use a folder named after their user id.
- A public bucket serves files at `/storage/v1/object/public/<bucket>/<path>` with no key, so `getPublicUrl` works.
- `createSignedUrl` and `createSignedUploadUrl` make links that work without a key, for one file, until they expire.
- HTML, SVG and XML files are sent in a sandbox, so a file someone uploads cannot run scripts as your site.
- Bucket size limits and allowed file types are checked. Uploads can be up to 50 MB.

## Dashboard

`/dashboard` asks for the `service_role` key, keeps it in that browser tab only, and then lets you browse, filter, add, edit and delete rows, users and files. It uses the same APIs as your app.

## What is being built

- [x] REST, PostgREST style: `select`, `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `in`, `is`, `not`, `or`, `order`, `limit`, `offset`, `range`, `single`, `maybeSingle`, `count: 'exact'`, insert one or many, update, delete, upsert, related tables, renamed columns, JSON paths
- [x] Auth, GoTrue style: sign up, password login, refresh token, get and update user, log out of one or all sessions, `auth.admin` user calls, with JWTs shaped like Supabase's and Argon2id password hashes
- [x] `anon` and `service_role` keys
- [x] Row level security from `policies.toml`, using `auth.uid()` and `auth.role()`
- [x] Realtime: `postgres_changes` over WebSocket, on the same port, with row level security and `eq` style filters, broadcast, presence and private channels
- [x] Storage: buckets, upload, download, update, move, copy, list and remove files, signed URLs, public buckets, with access rules from `policies.toml`
- [x] A dashboard for tables, users and files

Every supabase-js call and whether it works is tracked in [docs/compat.md](docs/compat.md). A feature is only ticked when the real `supabase-js` test in [tests/compat](tests/compat) passes.

## Not planned for now

Postgres wire protocol, SQL functions and RPC, edge functions, sending email, OAuth and magic link logins, full Postgres SQL.

## Size

The Linux x86-64 binary built by CI is about 6 MB, and that is the whole server: HTTP, WebSocket realtime, file storage, the dashboard, SQLite, JWTs, password hashing and row level security, with nothing else to install.

## Benchmarks

The comparison with Supabase is at the top. On a 2017 laptop on its own, Supablood starts in 78 ms, uses 8.6 MB of memory when idle, and does about 4,200 single row reads and 890 inserts per second with access rules on. Details, and the scripts to measure your own machine, are in [bench/README.md](bench/README.md).

## Good to know

- After a power cut the last few writes can be missing, because Supablood does not wait for the disk on every write. Stopping or restarting the program loses nothing.
- Add an index in `schema.sql` for foreign keys you fetch related rows by, such as `CREATE INDEX IF NOT EXISTS comments_post ON comments(post_id);`.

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
