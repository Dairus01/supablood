# Benchmarks

No numbers yet. When they are measured, this file will list:

- The machine: CPU, memory, OS and version
- Blood version and Supabase self hosted version (from the official Docker Compose setup)
- Exactly what was measured and the command for each:
  - Download size
  - Number of processes or containers
  - Idle memory after start
  - Time from start to the first successful request
  - Requests per second for a simple `select` with a filter
- What Supabase does that Supablood does not, so the comparison stays fair

Run `bench/run.sh` to reproduce.
