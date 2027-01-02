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

Not measured yet. A fair comparison needs Supabase self hosted on the same machine, and should say what Supabase does that Supablood does not: real Postgres with SQL functions, email and OAuth logins, edge functions, image transforms, and much more.
