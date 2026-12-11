# OPS-LAB-001 synthetic PostgreSQL laboratory

This directory is an isolated experiment derived from the candidate contracts at
commit `b68b7c942dd595d4f7f258211784b6fcccf62e56`. It does not implement the product
and does not contain recovered historical DDL.

## Safety boundary

- The runner rejects provider/database/Vercel environment bindings before starting.
- It creates a new disposable PostgreSQL cluster in the operating-system temporary
  directory and binds it only to `127.0.0.1` on a random port.
- The cluster uses `trust` authentication only because it contains synthetic data,
  exists for one run, and is loopback-only. This is forbidden for a persistent or
  hosted environment.
- It never reads the installed PostgreSQL service data directory, accepts a remote
  database URL, invokes Docker, or uses ENTRY schema/migrations.
- The temporary cluster stops and is removed in `finally`. Set
  `OPS_LAB_KEEP_TEMP=1` only for local diagnosis; never use it with real data.

## Pinned engine and prerequisites

The executable evidence is pinned to PostgreSQL **17.10**
(`server_version_num=170010`) and uses only Node.js built-ins plus PostgreSQL client
tools. The runner searches `OPS_LAB_PG_BIN`, the observed native Windows install,
and common PostgreSQL 17 locations. It fails if the exact server version differs.

Run from the repository root:

```powershell
node content/brain/projects/minerva-ops/lab/run-lab.mjs
```

The observed machine had the Docker CLI but no Docker Desktop Linux daemon. The
lab therefore used `D:\PostgreSQL\17\bin` to initialize a separate cluster; it did
not connect to the already-running system cluster.

## Files

- `sql/001_reconstructed_baseline.sql` — reconstructed experimental schema,
  least-privilege roles/grants, authority transactions, snapshots and HMAC tokens.
- `run-lab.mjs` — disposable-cluster orchestration, real multi-connection tests,
  deterministic build comparison and local backup/restore drill.
- `evidence/ops-lab-001-postgresql-17.10.json` — recorded final execution result.

## Executable coverage

The runner proves, with separate `psql` processes where concurrency matters:

1. deterministic fresh schema builds and API denial of direct DML/role escalation;
2. PostgreSQL `READ COMMITTED` and lock/access/receipt/precondition ordering;
3. unnamed provisional discovery with denied location and no coordinates;
4. one-revision visit + target + mission + subject + activity + receipt commit;
5. rollback for stale revisions and mismatched subject/mission/target links;
6. late commit ordering and reuse of a rolled-back candidate revision;
7. identical-hash concurrent receipt replay and changed-hash conflict;
8. denial of receipt disclosure after revocation or scope change;
9. snapshot-before-command and command-before-snapshot fixed high-water marks;
10. permission serialization during snapshot creation and invalidation between pages;
11. authenticated base64url HMAC checkpoint/cursor pairing, fixed incremental HWM,
    whole-revision pages, tamper rejection and outbox-preserving resnapshot errors;
12. exact decimal-string transport above JavaScript's safe integer;
13. 31-day tombstone survival and deletion only beyond the 45-day floor; and
14. custom-format dump/restore with data, receipt, ownership and grant checks.

## Evidence boundary

Passing this runner is evidence for the reconstructed transaction protocol on one
local PostgreSQL 17.10 engine. It is not evidence for hosted Auth, provider grants,
key rotation, multi-region durability, production throughput, physical-device
offline behavior, SQLCipher, or production RPO/RTO. Those remain follow-on gates.
