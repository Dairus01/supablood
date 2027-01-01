The first Supablood release: the Supabase APIs in one 5.5 MB program written in Blood.

- REST in the PostgREST style, with filters, ordering, ranges, upsert and counts
- Email and password login with JWTs and refresh tokens
- Row level security from `policies.toml`
- Realtime `postgres_changes` over WebSocket
- File storage with buckets, public files and access rules

Every build is tested with the real `supabase-js` client.

Install on Linux (x86_64 or arm64) or an Apple silicon Mac:

```sh
curl -fsSL https://raw.githubusercontent.com/Dairus01/supablood/main/install.sh | sh
./supablood
```

Blood is pre alpha and its crypto is not audited, so do not use this for real user data yet. Check a download against `SHA256SUMS`.
