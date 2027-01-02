Login limits, so passwords cannot be guessed at full speed.

- 10 wrong passwords for one account from one visitor in 15 minutes, or 50 from everywhere
- 30 logins and sign ups from one address in 5 minutes
- Refused attempts get status `429` with a `Retry-After` header, and no longer slow the server down for others

**Behind a reverse proxy, make sure it sets `X-Forwarded-For`** (in nginx: `proxy_set_header X-Forwarded-For $remote_addr;`). Without it the address limit is off, and all visitors share the 10 tries for an account.

Still on v0.1.0? Update now: anyone with the public anon key can stop that version. See the v0.1.1 notes.

To update, stop the server, replace the program and start it again. Your `supablood.db` keeps working.

The Linux x86_64 build is tested with the real `supabase-js` client. The arm64 and Mac builds are checked to start and answer.

Install on Linux (x86_64 or arm64) or an Apple silicon Mac:

```sh
curl -fsSL https://raw.githubusercontent.com/Dairus01/supablood/main/install.sh | sh
./supablood
```

Blood is pre alpha and its crypto is not audited, so do not use this for real user data yet. Check a download against `SHA256SUMS`.
