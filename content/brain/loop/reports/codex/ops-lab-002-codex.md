# OPS-LAB-002 Codex Agent Report

**Mission:** `OPS-LAB-002`

**Role:** bounded persistence and sync laboratory implementer

**Branch:** `codex/ops-lab-002`

**Exact base:** `5e426f5ad8b3be21cc65bd3489c81e980aa2f118`

**Write scope:** `content/brain/projects/minerva-ops/lab/**` and this report only

**Evidence date:** 2026-12-13 (America/Guatemala)

## Result

**Bounded laboratory result: PASS — 22/22 executable PostgreSQL tests.** The
unmodified OPS-LAB-001 baseline first passed 16/16 on the same native PostgreSQL
17.10 installation. The final run passed those regressions plus six new
adversarial groups.

This is implementation evidence for a disposable synthetic laboratory, not an
independent review, hosted Auth/provider proof, physical-device proof, production
certification or merge authorization. No provider credentials, real data, paid
services or hosted resources were used.

## Corrective implementation

- Added `retention_floor_revision` to each authority. Cleanup acquires the
  authority row exclusively, deletes only a complete expired revision prefix and
  advances the floor in the same transaction.
- Change reads acquire a shared authority-row lock, verify the signed checkpoint
  against the durable floor before paging and return
  `RESNAPSHOT_REQUIRED preserveOutbox=true` below that floor.
- Page generation and cleanup therefore cannot observe a partially purged page.
  A real two-connection test held a read during `pg_sleep`, observed cleanup
  blocked on a PostgreSQL lock and then verified the reader received the tombstone
  before cleanup advanced the floor.
- Added explicit per-object grants. Two restricted actors received disjoint
  snapshots; only the owning actor received its tombstone; the other actor safely
  advanced through a filtered revision without receiving the object ID. A
  cross-object command failed with a nonenumerating `OBJECT_SCOPE_DENIED`.
- Added a synthetic request adapter that accepts actor/authority only from a
  trusted server session, rejects identity fields in the request body, validates
  the supported OpenAPI command shape and computes SHA-256 internally over the
  RFC 8785/JCS canonical validated envelope.
- Added a V03 visit path and closed projections for mission, target, lead,
  provisional discovery, visit and activity. Executable assertions compare every
  emitted projection key and required field with the approved OpenAPI document.
- Replaced experimental sync tokens with identified three-part HMAC envelopes.
  `kid`, `iat` and `exp` are checked against synthetic key validity/signing/
  verification windows and a synthetic clock. Tests cover overlap, retirement,
  expiry, unknown keys and signature tampering.

## Blocker resolution matrix

| Required objective | Resolution | Executable evidence | Status |
| --- | --- | --- | --- |
| Silent loss after history purge | Durable authority floor checked before any page advances | Purged tombstone + old checkpoint returns `CHECKPOINT_BELOW_RETENTION_FLOOR` | Resolved in lab |
| Durable retention floor | Floor stored on `sync_authority_state` and updated with cleanup | Floor changed `0 -> 1` in the same transaction that removed the tombstone | Resolved in lab |
| Old checkpoints resnapshot | Checkpoint revision must be at or above the floor | `RESNAPSHOT_REQUIRED preserveOutbox=true` negative test | Resolved in lab |
| Cleanup/page concurrency | Shared page lock versus exclusive cleanup lock | Separate connections; cleanup observed waiting on PostgreSQL `Lock` | Resolved in lab |
| Whole-revision cleanup | Cleanup selects an expired revision prefix by each revision's maximum timestamp | Four of five old rows caused no deletion; all five old rows deleted together | Resolved in lab |
| Per-object isolation | Explicit `(authority, actor, entity type, entity id)` grants filter snapshots and changes | Two actors, disjoint snapshots, one private tombstone and one nonenumerating denial | Resolved in lab |
| Server identity and JCS hash | Trusted session supplies identity; validated envelope is canonicalized and hashed internally | Reordered keys replay the same hash; body identity is rejected; receipt stores the server actor/hash | Resolved synthetically |
| OpenAPI/V03 projections | Typed closed data and OpenAPI-shaped change wrappers | Five emitted upserts checked against approved schema properties/required fields | Resolved in lab |
| Checkpoint lifetime/rotation | `kid`, `iat`, `exp`, signing and verification windows | Old/new overlap, old-key retirement, token expiry and unknown-key failures | Resolved synthetically |
| Real PostgreSQL adversarial execution | Native disposable PostgreSQL 17.10 cluster | 22/22 final run; custom-format dump/restore retained ACL/ownership | Resolved locally |

## Commands and evidence

- `node content/brain/projects/minerva-ops/lab/run-lab.mjs` on the exact base before
  changes: **16 passed, 0 failed**.
- Final same command after remediation: **22 passed, 0 failed**.
- `node --check` for the runner and adapter: pass.
- `git diff --check`: pass.
- Machine-readable evidence:
  `content/brain/projects/minerva-ops/lab/evidence/ops-lab-002-postgresql-17.10.json`.
- Corrective SQL SHA-256:
  `5d6fd6be4c569d264596a4bf8e2d13ee02f372d63b4503d5720de89eddc67c4e`.
- Runner SHA-256:
  `f9d89f27faccb1864fe82b678f86c09d125ccae508e3a3f1fdd63cd29767307a`.
- Adapter SHA-256:
  `63fdcabc9714a8b28e2eea9dee9e087c4c535f79034704fedafc6c9b3d71c892`.

## Pilot advancement verdict

| Package | Verdict | Boundary |
| --- | --- | --- |
| Isolated native shell/MISSIONS UI with synthetic fixtures | **GO** | May continue without network, Auth, real data or persistence claims. |
| Pure domain types, OpenAPI client types and local outbox/resnapshot behavior | **GO** | May implement and test in isolation against synthetic fixtures. |
| Server/domain/sync persistence implementation in isolated local or approved non-production infrastructure | **GO to implementation** | This lab removes the identified pre-implementation protocol blockers; it does not certify hosting. |
| Hosted end-to-end functional field pilot | **NO-GO yet** | Requires approved hosted non-production database/Auth, trusted identity mapping, provider grants, managed key custody/rotation and failure-closed integration tests. |
| Physical mobile pilot | **NO-GO yet** | Requires real iOS/Android SQLCipher, backup/WAL/temp exclusion, logout/outbox, background sync/photo/map and network interruption tests. |
| Production or release | **NO-GO** | Requires independent review, load/soak/fault tests, hosted backup/PITR restore evidence, RPO/RTO acceptance and release authorization. |

The persistence and synchronization design can therefore move into an isolated
implementation package while UI/domain work proceeds in parallel. A functional
field pilot cannot be declared until the hosted trust boundary and physical-device
gates above are completed.

## Explicit remaining external blockers

1. Hosted Auth proof that maps a validated session to the server-derived actor and
   authority and fails closed for revoked/expired sessions.
2. Approved non-production PostgreSQL/provider environment with least-privilege
   grants, pool/proxy transaction behavior and managed key custody/rotation.
3. Hosted load, cancellation, crash, failover, backup/PITR and restore drills; the
   local custom-format restore is not an RPO/RTO claim.
4. Physical iOS/Android offline, encryption, outbox preservation, account switch,
   background sync, media and map/navigation evidence.
5. Independent review. This report is authored by the implementing Codex context
   and is not independent sign-off.

No ENTRY, production, mobile application, approved contract, CI or hosted service
was modified. No branch was merged.
