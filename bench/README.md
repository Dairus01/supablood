# Benchmarks

Run `BIN=./supablood sh bench/run.sh` to measure your own machine. It takes about a minute, uses a temporary folder, and needs `curl` and `wrk`.

## Supablood 0.2.0, 2 January 2027

A laptop with an Intel Core i7-8650U, running Ubuntu 24.04 in WSL2 with 8 GB of memory. Built with Blood 0.0.30. The load generator ran on the same machine.

| What | Result |
| --- | --- |
| Program size | 5.9 MB |
| Processes | 1 |
| Start to first answer, new database | 78 ms |
| Memory when idle | 8.6 MB |
| Memory after the tests below | 39.5 MB |
| Insert 100,000 rows in 10 requests | 5.1 s |

With 16 connections, a table of 100,000 rows, the `anon` key and an access rule on the table:

| Request | Per second | Half within | 99% within |
| --- | --- | --- | --- |
| One row by id | 4,272 | 3 ms | 16 ms |
| 50 rows | 3,058 | 5 ms | 11 ms |
| 50 rows, each with its author | 1,234 | 11 ms | 29 ms |
| Insert one row | 894 | 16 ms | 51 ms |

Supablood handles one request at a time on one CPU core, so more cores do not raise these numbers.

## Compared with Supabase

Run by [compare.sh](compare.sh) in the `compare` GitHub Actions workflow, on one GitHub runner: 4 cores of an AMD EPYC 7763, 15 GB of memory, Ubuntu 24.04, 2 January 2027. Supabase is the official Docker Compose setup from supabase/supabase at commit eebd1f8a, with fresh keys from its own `utils/generate-keys.sh` and every other setting left at the default. Supablood is the 0.2.0 release as `install.sh` downloads it. They ran one after the other, never at the same time.

| | Supabase self hosted | Supablood |
| --- | --- | --- |
| Download | 6,101 MB of Docker images | 5.9 MB, one file |
| Containers or processes | 10 containers | 1 process |
| Start until ready | 17,010 ms until every container is healthy | 20 ms until the first answer |
| Memory when idle, 60 s after start | 844 MB | 9 MB |
| One row by id, requests per second | 2,455 | 9,040 |
| 50 rows, requests per second | 2,160 | 5,880 |

- Both served a table of 100,000 rows to the anon key with an access rule (`id > 0`), measured with wrk at 16 connections for 10 seconds. Supabase's requests went through its own API gateway, as an app's would.
- The download is the size of Supabase's images on disk after `docker compose pull`. Supabase's start time is with the images already downloaded.
- Supabase's database pooler (supavisor) was left out, because it cannot raise its open file limit on GitHub's runners and the HTTP APIs do not use it. With it, Supabase has 11 containers and a little more memory.
- Supabase does much more than Supablood: real Postgres with SQL functions, email and OAuth logins, edge functions, image resizing, and a full Studio. This compares what both do.
