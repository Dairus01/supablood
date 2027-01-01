# supabase-js compatibility

Status of each supabase-js v2 call against Supablood. A call is marked works only when `tests/compat` passes for it.

| Area | Call | Status |
| --- | --- | --- |
| Database | `from(t).select()` | not yet |
| Database | `.eq() .neq() .gt() .gte() .lt() .lte()` | not yet |
| Database | `.like() .ilike() .in() .is()` | not yet |
| Database | `.order() .limit() .range()` | not yet |
| Database | `select('*', { count: 'exact' })` | not yet |
| Database | `.insert() .update() .upsert() .delete()` | not yet |
| Database | `.single() .maybeSingle()` | not yet |
| Database | `.rpc()` | not planned |
| Auth | `auth.signUp()` | not yet |
| Auth | `auth.signInWithPassword()` | not yet |
| Auth | `auth.refreshSession()` | not yet |
| Auth | `auth.getUser()` | not yet |
| Auth | `auth.signOut()` | not yet |
| Auth | `auth.signInWithOAuth()`, magic links | not planned |
| Realtime | `channel().on('postgres_changes', ...)` | not yet |
| Storage | `storage.from(b).upload()` | not yet |
| Storage | `storage.from(b).download()` | not yet |
| Storage | `storage.from(b).list()` | not yet |
| Storage | `storage.from(b).remove()` | not yet |
| Functions | `functions.invoke()` | not planned |
