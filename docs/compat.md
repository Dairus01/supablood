# supabase-js compatibility

Status of each supabase-js v2 call against Supablood. A call is marked works only when `tests/compat` passes for it in CI.

Known gaps in calls that work: `select` takes plain column names only (no embedded tables or renames), `.not()` is parsed but not yet covered by the supabase-js tests.

| Area | Call | Status |
| --- | --- | --- |
| Database | `from(t).select()` | works |
| Database | `.eq() .neq() .gt() .gte() .lt() .lte()` | works |
| Database | `.like() .ilike() .in() .is()` | works |
| Database | `.order() .limit() .range()` | works |
| Database | `select('*', { count: 'exact' })` | works |
| Database | `.insert() .update() .upsert() .delete()` | works |
| Database | `.single() .maybeSingle()` | works |
| Database | `.rpc()` | not planned |
| Security | row level security from `policies.toml` | works |
| Auth | `auth.signUp()` | works |
| Auth | `auth.signInWithPassword()` | works |
| Auth | `auth.refreshSession()` | works |
| Auth | `auth.getUser()` | works |
| Auth | `auth.signOut()` | works |
| Auth | `auth.signInWithOAuth()`, magic links | not planned |
| Realtime | `channel().on('postgres_changes', ...)` | works, with row level security and filters |
| Storage | `storage.from(b).upload()` | works |
| Storage | `storage.from(b).download()` | works |
| Storage | `storage.from(b).list()` | works |
| Storage | `storage.from(b).remove()` | works |
| Storage | `storage.from(b).update()`, `getPublicUrl()` | works |
| Storage | `storage.createBucket()`, `getBucket()`, `listBuckets()`, `updateBucket()`, `emptyBucket()`, `deleteBucket()` | works |
| Storage | signed URLs, `move()`, `copy()`, image transforms | not yet |
| Functions | `functions.invoke()` | not planned |
