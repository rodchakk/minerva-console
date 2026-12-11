# OPS-LAB-001 Codex Agent Report

**Mission:** `OPS-LAB-001`

**Role:** synthetic architecture laboratory implementer

**Branch:** `codex/ops-lab-001`

**Exact base:** `b68b7c942dd595d4f7f258211784b6fcccf62e56`

**Write scope:** `content/brain/projects/minerva-ops/lab/**` and this report only

**Evidence date:** 2026-12-11 (America/Guatemala)

## Result

**Bounded laboratory result: PASS — 16/16 executable PostgreSQL tests.**

**Product verdict remains NO-GO.** This is experimental local evidence for the
candidate transaction/synchronization architecture, not an independent
certification, hosted-provider proof, product implementation, or authorization to
merge. `OPS-ARCH-003` remains required before product implementation.

No production/Preview credentials were present or used. No remote database was
contacted, no provider resource was written, no paid service was provisioned, no
ENTRY/runtime/CI/prototype/previous contract was changed, and no branch was merged.

## Verified facts

### Engine and isolation

- Docker CLI discovery succeeded, but `docker version` failed because the Docker
  Desktop Linux API pipe did not exist. No image was downloaded or container run.
- Native PostgreSQL 17.10 binaries were available at `D:\PostgreSQL\17\bin`.
- The runner initialized its own disposable cluster under the OS temporary
  directory, listened only on `127.0.0.1` at a random port and removed it after the
  run. It did not connect to the installed PostgreSQL service cluster.
- A fail-closed environment scan found zero nonempty database/provider/Vercel
  bindings. Child processes received only loopback connection parameters.
- The runner requires `server_version_num=170010`; another version fails before
  evidence is accepted.

### Reconstructed baseline and authorization

- The SQL is explicitly labeled reconstructed experimental DDL, not original or
  historical migration provenance.
- Fresh application to two independent databases produced identical normalized
  schema dumps.
- `ops_lab_owner`, `ops_lab_migrator` and `ops_lab_api` are distinct roles. The API
  login can execute only five declared service functions; direct SELECT/INSERT and
  `SET ROLE ops_lab_owner` failed as expected.
- Database/schema/table/function PUBLIC defaults are revoked. Foreign keys used by
  the write path have supporting indexes.
- Current authorization is row-locked and checked before an earlier receipt may be
  returned. A revoked actor receives `PERMISSION_DENIED`; a changed scope receives
  `RESNAPSHOT_REQUIRED ... preserveOutbox=true`, even with the same actor,
  operation and hash.
- With current scope unchanged, an accepted retry replayed the stored receipt even
  though the submitted aggregate revision was stale, demonstrating that mutable
  preconditions were not re-run.

### Transactions and concurrency

- The disposable server reported `read committed` as the default isolation level.
- Introspection and concurrent execution verified the order: authority row
  `FOR UPDATE`, current access, receipt re-read, then mutable aggregate checks.
- All interleavings used separate `psql` processes/connections and deliberate
  `pg_sleep` gates observed through `pg_stat_activity`.
- A late first transaction received revision N and the waiter N+1. A rolled-back
  candidate published no receipt/change and the waiter reused revision N.
- Concurrent identical operation/hash calls produced one visit and one durable
  receipt; both returned the identical response. A changed-hash waiter received
  `IDEMPOTENCY_CONFLICT` and produced no second effect.
- Explicit visit + target completion updated subject, visit, target, mission and
  activity, then published five ordered changes and one receipt at a single
  authority revision. The lead remained open.
- Stale subject revision and mismatched target/mission/subject linkage both rolled
  back without revision, receipt or change publication.
- An unnamed provisional discovery with location denied persisted a null name and
  null latitude/longitude without fabricated identity or coordinates.

### Synchronization

- Snapshot materialization holds the authority lock and an access-row share lock.
  Snapshot-before-command excluded the waiter; command-before-snapshot included it.
- A concurrent scope update waited for snapshot materialization, then invalidated
  its pages. A scope update between snapshot pages and between change pages caused
  an outbox-preserving resnapshot error.
- Checkpoints/cursors are base64url HMAC envelopes bound to authority, actor, scope,
  DTO version and full revisions. Tampering and mismatched checkpoint/cursor pairs
  were rejected.
- Incremental cycles fixed their through-revision. A later commit was excluded from
  the current cycle and included in the next. A limit landing inside a five-change
  revision expanded through its last ordinal.
- Revision `9007199254740992` was stored as PostgreSQL `bigint` and returned as a
  JSON string without JavaScript precision loss.
- A tombstone at 31 days survived cleanup; at 46 days it was removed. Its permanent
  operation receipt remained.

### Recovery

- `pg_dump --format=custom` and `pg_restore --exit-on-error` completed locally.
- Restored authority/aggregate/receipt/change/snapshot counts and revision sums
  matched the source digest.
- The restored `submit_visit` function remained owned by `ops_lab_owner`, and the
  API login still could not read receipt rows directly.
- The final recovery test took 805 ms for this tiny synthetic dataset. This is only
  a functional restore proof and does not establish hosted RPO or RTO.

## Commands and actual results

- `docker version --format '{{.Server.Version}}'` → failed: Docker Desktop Linux
  API pipe absent.
- `postgres --version` / `psql --version` → PostgreSQL 17.10.
- `node content/brain/projects/minerva-ops/lab/run-lab.mjs`:
  - first infrastructure attempt was interrupted after `pg_ctl` inherited an open
    pipe; startup was changed to ignored stdio;
  - next attempt exposed an invalid `createdb -d` harness argument; corrected;
  - first full execution: 13/15, with two test-preparation defects (FK setup order
    and SQL operator precedence); both corrected;
  - subsequent execution: 15/15;
  - final hardened execution after base64url tokens, page-scope and role escalation
    checks: **16/16 pass, 0 fail**.
- Final baseline SHA-256:
  `184e5faa23afbf16f6ed7812db091be7787b489a812910f3543d18d5f5c38c1e`.
- Final runner SHA-256:
  `f00c616fd2c086f7cb5c09bd0371dbbaf9df68b5f0874b2a2f19287c39b4079f`.
- `node --check .../run-lab.mjs` and evidence JSON parsing → pass.
- `npm run brain:check-relations` → pass, 52 IDs / 108 references.
- `git diff --check` and allowed-path inspection → pass.
- `npm run brain:guardrails` → one pre-existing/generated-state failure:
  `content/brain/loop/state/LOOP_STATE.md` is stale. Updating it is outside the
  orchestrator's exact write scope and was not performed.

Machine-readable final evidence is in
`content/brain/projects/minerva-ops/lab/evidence/ops-lab-001-postgresql-17.10.json`.

## Inferences, not certifications

- The coarse authority lock is internally consistent for the tested V1 protocol,
  but its production throughput and lock-wait envelope are not measured.
- Local PostgreSQL behavior supports the proposed receipt and fixed-HWM design.
  Provider connection pools, proxies, failover and serverless transaction behavior
  may change operational characteristics and require separate proof.
- The reconstructed schema is sufficient for the tested commercial transaction
  core; it is not a claim that every future OPS projection or command has final DDL.

## Remaining blockers and follow-on gates

1. Independent `OPS-ARCH-003` review of this code and evidence.
2. Hosted provider/Auth proof for token validation, revoked sessions, canonical
   scope resolution, grants, security-definer reachability and failure-closed modes.
3. Provider-grade key storage/rotation and authenticated-token overlap-window tests.
4. Load/soak/fault testing of authority-lock contention, connection pooling,
   cancellation, crash recovery and maximum 500-change revisions.
5. Hosted backup/PITR/restore drills on an approved plan before any RPO/RTO claim.
6. Physical iOS/Android SQLCipher, WAL/temp/backup exclusion, logout/outbox,
   background sync/photo and map evidence.
7. Full client checkpoint/resnapshot/rebase implementation and destructive-purge UX.
8. Final provider selection, cost approval and isolated non-production provisioning.
