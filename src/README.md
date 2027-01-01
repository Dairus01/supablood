# Source layout

Blood code goes here, as laid out in docs/PLAN.md:

- `main.blood`: flags, open the database, start the server, print keys
- `config.blood`: port, data folder, JWT secret, keys
- `server.blood`: router for /rest/v1, /auth/v1, /realtime/v1, /storage/v1 and /
- `rest/`: query string parser, SQL builder, handlers
- `auth/`: users, password hashing, JWT tokens, handlers
- `policy/`: load policies.toml and add row level security filters
- `realtime/`: Phoenix channel frames and change events
- `storage/`: buckets as folders
- `dashboard/`: ui.web table viewer

Start with `blood new` in the repo root if `blood.toml` is missing, and pin the Blood version there.
