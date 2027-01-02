A security release. Please update: on v0.1.0, anyone with the public anon key can stop the server.

Security fixes:

- A badly formed realtime message no longer stops the server
- `auth.uid()` is NULL when nobody is logged in, so rules like `auth.uid() IS NOT NULL` keep the anon key out
- Rows are checked as they are stored, so a number sent as text cannot get around a rule

Other fixes:

- A failed `.single()` update or delete changes nothing
- `.eq()` finds text like `007`, and `.like()` respects case
- `upsert()` works on the primary key, and duplicates return 409
- `BOOLEAN` columns return `true` and `false`
- Changing `SUPABLOOD_JWT_SECRET` makes new API keys
- User metadata and identities are saved at sign up
- Folders with accents list correctly, and a file's ETag changes when the file does

To update, stop the server, replace the program and start it again. Your `supablood.db` keeps working. `BOOLEAN` columns used to come back as `1` and `0`, so check any code that relied on that.

The Linux x86_64 build is tested with the real `supabase-js` client. The arm64 and Mac builds are checked to start and answer.

Install on Linux (x86_64 or arm64) or an Apple silicon Mac:

```sh
curl -fsSL https://raw.githubusercontent.com/Dairus01/supablood/main/install.sh | sh
./supablood
```

Blood is pre alpha and its crypto is not audited, so do not use this for real user data yet. Check a download against `SHA256SUMS`.
