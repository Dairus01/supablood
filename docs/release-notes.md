The calls most Supabase apps were still missing, and a dashboard.

- **Dashboard** at `http://localhost:54321/dashboard` for tables, users and files
- **Database:** related tables in one call (`select("*, comments(*)")`), `.or()`, renamed columns, JSON paths
- **Auth:** `updateUser()`, sign out of this, the other or all sessions, and `auth.admin` user calls
- **Storage:** signed URLs, `move`, `copy`, `info`, `exists`, `listV2`, and parts of files, so videos can seek
- **Realtime:** broadcast, presence and private channels

Fixes:

- A slow realtime client is no longer cut off as soon as its connection fills up, and a flood of messages can no longer fill the server's memory
- Uploaded HTML, SVG and XML files open in a sandbox, so they cannot run scripts as your site
- `Content-Range` is right when `range()` starts after the first row
- Inserts checked by an access rule no longer read the whole table: on 100,000 rows they went from 65 to 890 per second
- A file removal with a broken body, or text sent for a number key, gets status `400`, not `500`

**Two things change:** columns declared `JSON` now come back as JSON values instead of text, and a new password ends the user's other sessions.

To update, stop the server, replace the program and start it again. Your `supablood.db` keeps working.

The Linux x86_64 build is tested with the real `supabase-js` client. The arm64 and Mac builds are checked to start and answer.

Install on Linux (x86_64 or arm64) or an Apple silicon Mac:

```sh
curl -fsSL https://raw.githubusercontent.com/Dairus01/supablood/main/install.sh | sh
./supablood
```

Blood is pre alpha and its crypto is not audited, so do not use this for real user data yet. Check a download against `SHA256SUMS`.
