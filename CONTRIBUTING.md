# Contributing to Supablood

Thanks for helping. The most useful thing you can do is try your own supabase-js app against Supablood and open an issue for the first call that does not work, with the call and what you expected.

## Working on the code

1. Install Blood 0.0.30 and build Supablood as the README's "Build from source" section shows.
2. `blood test` runs the unit tests.
3. With Supablood running on `examples/schema.sql` and `examples/policies.toml`, `cd tests/compat && npm install && npm test` runs the real supabase-js against it. Set `SUPABLOOD_ANON_KEY` and `SUPABLOOD_SERVICE_KEY` to the keys it prints.

CI runs all of this on every push, so a pull request shows whether it passes.

## What makes a good pull request

- One feature or fix, with a supabase-js test in `tests/compat` that fails before and passes after.
- A line in `docs/compat.md` when a supabase-js call starts working.
- Honest docs: if something only half works, say what is missing.

## Good places to start

- A supabase-js call marked "not yet" in [docs/compat.md](docs/compat.md)
- More examples in `examples/`, such as a chat app using broadcast and presence
- Benchmarks on other machines, run with `bench/run.sh` or `bench/compare.sh`
