# supabase-js compatibility

Status of each supabase-js v2 call against Supablood. A call is marked works only when `tests/compat` passes for it in CI.

Known gaps in calls that work:

- Embedded tables follow foreign keys of one column. Spreads (`...table`), sorting parents by an embedded column, sums and averages are not supported. `comments(count)` is.
- An embed from a table to itself works from the foreign key column only: `parent:parent_id(name)`.
- `updateUser` changes an email at once, because no email is sent to confirm it.
- Broadcasts are not stored, so there is no replay.

Columns declared `JSON` come back as the value they hold. Columns declared `BOOLEAN` come back as `true` and `false`; `INTEGER` columns come back as numbers.

| Area | Call | Status |
| --- | --- | --- |
| Database | `from(t).select()` | works |
| Database | `.eq() .neq() .gt() .gte() .lt() .lte()` | works |
| Database | `.like() .ilike() .in() .is() .not()` | works |
| Database | `.order() .limit() .range()` | works |
| Database | `select('*', { count: 'exact' })` | works |
| Database | `.insert() .update() .upsert() .delete()` | works |
| Database | `.or()`, renamed columns, JSON paths, casts | works |
| Database | embedded tables, `!inner`, filters and limits on them | works |
| Database | `.single() .maybeSingle()` | works |
| Database | `.rpc()` | not planned |
| Security | row level security from `policies.toml` | works |
| Auth | `auth.signUp()` | works |
| Auth | `auth.signInWithPassword()` | works |
| Auth | `auth.refreshSession()` | works |
| Auth | `auth.getUser()` | works |
| Auth | `auth.signOut()`, with every `scope` | works |
| Auth | `auth.updateUser()` | works |
| Auth | `auth.admin`: `createUser`, `listUsers`, `getUserById`, `updateUserById`, `deleteUser` | works |
| Auth | password reset and confirmation emails | not planned |
| Auth | `auth.signInWithOAuth()`, magic links | not planned |
| Realtime | `channel().on('postgres_changes', ...)` | works, with row level security and filters |
| Realtime | broadcast, also with `httpSend()` | works |
| Realtime | presence | works |
| Realtime | private channels | works, with rules from `policies.toml` |
| Storage | `storage.from(b).upload()` | works |
| Storage | `storage.from(b).download()` | works |
| Storage | `storage.from(b).list()` | works |
| Storage | `storage.from(b).remove()` | works |
| Storage | `storage.from(b).update()`, `getPublicUrl()` | works |
| Storage | `storage.createBucket()`, `getBucket()`, `listBuckets()`, `updateBucket()`, `emptyBucket()`, `deleteBucket()` | works |
| Storage | `createSignedUrl()`, `createSignedUrls()`, `createSignedUploadUrl()`, `uploadToSignedUrl()` | works |
| Storage | `move()`, `copy()`, `info()`, `exists()`, `listV2()` | works |
| Storage | image transforms, custom file metadata | not yet |
| Functions | `functions.invoke()` | not planned |
