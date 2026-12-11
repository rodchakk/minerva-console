# OPS-ARCH-002 Codex Agent Report

**Mission:** `OPS-ARCH-002`

**Assigned role:** architecture remediation implementer (documentation and contract evidence only)

**Assigned agent/model:** Codex

**Human merge owner:** Rudy

**Branch:** `codex/ops-arch-002`

**Base PR / commit:** `#353` / `54f2598bf99e864d25359085cb6671a85753c221`

**Evidence PR:** `#354` — <https://github.com/rodchakk/minerva-console/pull/354>

**Initial corrective contract commit:** `07c3ae1095414f6307035d721985b0b052f3e976`

**Evidence cut-off:** 2026-12-11 (America/Guatemala)

## Summary and verdict

Produced the corrective architecture package requested by the accepted
`MINERVA-OPS-ARCH-001` NO-GO. The package specifies a dedicated OPS authority,
exact bearer-only API boundary, action-level L01–L17 parity, provisional discovery
model, OpenAPI 3.1 contract, private photo saga, offline security boundary, cost
envelope, and a commit-ordered/idempotent synchronization protocol with synthetic
fixtures and a deterministic concurrency model.

**Verdict: NO-GO for product implementation.** The output is ready for independent
`OPS-ARCH-003` review and can scope a later synthetic `OPS-LAB-001`; it does not
replace those gates. Original migration provenance, isolated PostgreSQL/Auth/grant
proof, physical-device security and restore/durability evidence remain open.

No runtime/prototype/existing contract was modified. No provider resource was
provisioned, no hosted write or migration ran, no plan was purchased, and no branch
was merged.

## Targeted orchestrator correction

The follow-up review at
<https://github.com/rodchakk/minerva-console/pull/354#issuecomment-7609524062>
was resolved without reopening the full audit or migration-history search:

1. Restored approved V03 capture facts: canonical technology status, receptivity,
   housing provenance, optional multi-achievements/next action, no mandatory generic
   outcome, and captured/denied/unavailable/not-requested location states.
2. Added explicit `complete_target` and optional atomic visit target completion with
   subject/mission linkage and target/mission expected revisions; target completion
   never implicitly closes the lead.
3. Replaced unrestricted sync data with ten closed read projections and added a
   versioned/provenanced brief creation, suggested-action and approval workflow;
   each direct commercial list now returns only its entity-specific closed page.
4. Moved the mandatory receipt read under the authority lock before mutable
   preconditions; required HMAC scope checkpoints, decimal-string bigint revisions
   and full-revision page boundaries.

The resolution and fixture/test mapping is in
`content/brain/projects/minerva-ops/remediation/targeted-corrections.md`.
The approved Prototype V03 remained byte-for-byte outside the diff; its SHA-256 is
`4350159f96a2d8fce8bbd1261c6351b5fe5944336f974c69224dfe07275fac82`.

## Changed files

- created: `content/brain/projects/minerva-ops/remediation/README.md`
- created: `content/brain/projects/minerva-ops/remediation/architecture-decisions.md`
- created: `content/brain/projects/minerva-ops/remediation/authorization-contract.md`
- created: `content/brain/projects/minerva-ops/remediation/migration-provenance.md`
- created: `content/brain/projects/minerva-ops/remediation/action-parity-matrix.md`
- created: `content/brain/projects/minerva-ops/remediation/sync-protocol.md`
- created: `content/brain/projects/minerva-ops/remediation/storage-offline-infrastructure.md`
- created: `content/brain/projects/minerva-ops/remediation/resolution-matrix.md`
- created: `content/brain/projects/minerva-ops/remediation/targeted-corrections.md`
- created: `content/brain/projects/minerva-ops/remediation/openapi/ops-v1.openapi.json`
- created: `content/brain/projects/minerva-ops/remediation/openapi/redocly.yaml`
- created: eleven synthetic JSON fixtures under `remediation/openapi/fixtures/`
- created: `content/brain/projects/minerva-ops/remediation/tests/validate-contracts.mjs`
- created: this report
- modified: none outside the authorized new package/report
- deleted: none

## Verified facts

### Repository and current action evidence

- The independent branch was created from the exact updated PR head
  `54f2598bf99e864d25359085cb6671a85753c221`; the PR targeted `master` and was a
  clean draft when inspected.
- Eleven current Field action modules and their related auth, deployment boundary,
  registration, push and test surfaces were read. The L01–L17 table records current
  inputs, guards, effects, error/audit requirements and extraction gaps.
- Current Field writes mix Server Actions, request cookies, service-role/admin
  clients, direct table changes, RPCs, redirects and cache revalidation. They are
  not callable native services.
- Current registration-link recovery has no server-side Preview boundary.
- Resident recovery currently has two implementations with different client
  contexts. The native contract requires one request-scoped canonical path after
  isolated grant tests.

### Migration provenance

- Repository ENTRY migrations: 130; no local Supabase config and no commercial DDL.
- Read-only hosted ENTRY ledger: 432 entries. Comparison: 49 exact version/name
  matches, 124 name matches, 75 same-name/different-version matches, six repository
  names absent hosted, 307 hosted names absent repository, 383 hosted versions absent
  repository, and 81 repository versions absent hosted.
- Owner GitHub code search and local `D:\Dev` search did not recover the missing
  original SQL. Logs/baselines that contain names do not establish original DDL.
- Read-only Brain Neon inventory: seven commercial base tables, nine views, 167
  columns, 74 constraints, 13 indexes, one function and zero non-internal triggers.
  Deterministic catalog SHA-256:
  `b33dfb4db2692135d74d46f7975eed1e790a02f5cfdb41a55af0d2ac5804137f`.
- No commercial migration ledger was found. Commercial views/FKs/function depend on
  `memory`; catalog metadata cannot reconstruct original statement order or data
  migrations.
- Therefore original ENTRY and commercial migration provenance is **not recovered**.
  A catalog-reconstructed baseline is possible but cannot be mislabeled as original
  history.

### Contract evidence

- OpenAPI document: 3.1.0, 55 paths, 57 operations, 137 component schemas and 27
  explicit discriminated commercial command types.
- All API responses are modeled `no-store`; the only server prefix is
  `/api/ops/v1`; security is bearer-only.
- The sync design uses a transaction-held per-authority row lock, not a sequence,
  with fixed materialized snapshots, fixed-cycle high-water marks, lexicographic
  change order, permission-scope invalidation, 30-day supported offline duration,
  45-day change/tombstone retention and permanent V1 operation receipts.
- The deterministic model proved the specified late-commit, rollback, snapshot,
  pagination, same-hash replay and changed-payload conflict behaviors at the model
  level. It did not run PostgreSQL.

## Inferred / unverified

- A dedicated OPS PostgreSQL authority plus provider-owned private object storage is
  the lowest-coupling target. Neon Object Storage is the preferred lab candidate if
  an isolated free entitlement is later approved; Supabase in a dedicated project
  is the documented alternative. No provider selection is production-approved.
- Coarse serialization is acceptable for initial OPS write volume if transactions
  contain no network work; throughput and lock-wait behavior are unmeasured.
- The minimal synthetic L01–L17 schema can support early contract/grant spikes but
  cannot certify full ENTRY reconstruction.
- Current public price sheets suggest an eventual hosted floor involving hosting
  plus database/storage costs, but only measured workload units can support a budget.

## Unknowns and blockers

1. Original SQL/data migration history for the 307 hosted-only ENTRY names and the
   existing commercial schema.
2. Reproducible zero-to-schema build and catalog reconciliation in an isolated lab.
3. Exact reachable security-definer functions, grants, RLS and revoked-session
   behavior under bearer-only requests.
4. PostgreSQL-level concurrency proof of allocator/snapshot/receipt transactions.
5. Object-provider signing, byte sniffing/hash/EXIF cleanup and orphan recovery.
6. Physical iOS/Android SQLCipher, WAL/temp, backup exclusion, logout/outbox,
   background photo and map behavior.
7. A restore drill and paid-plan capability meeting the proposed 15-minute RPO and
   four-hour RTO.
8. Independent `OPS-ARCH-003` review.

## Commands and results

- `git rev-parse HEAD` at branch creation → exact base
  `54f2598bf99e864d25359085cb6671a85753c221`.
- `gh pr view 353 ...` → draft PR, expected head branch/OID, clean merge state.
- `rg --files supabase/migrations` and deterministic comparisons against the
  read-only hosted ledger → provenance counts above.
- Owner-wide `gh search code ...` and local `rg` source search → no missing original
  commercial/hosted migration SQL recovered.
- Read-only Supabase/Neon metadata/catalog operations → facts above; zero writes.
- `npm ci --ignore-scripts` → pass; local dependencies only. It warned that local
  Node `24.16.0` is below repository engine `>=24.22.1 <25`; npm audit reported two
  high and one critical dependency advisory. No automated dependency mutation ran.
- `node content/brain/projects/minerva-ops/remediation/tests/validate-contracts.mjs`
  → **pass, 26/26** after targeted correction.
- `npx --yes @redocly/cli@2.12.3 lint ... --config .../redocly.yaml`
  → **pass, valid OpenAPI, zero warnings/errors**.
- `git diff --exit-code -- .../prototypes/prototype-03-approved.html` → **pass**;
  SHA-256 remained
  `4350159f96a2d8fce8bbd1261c6351b5fe5944336f974c69224dfe07275fac82`.
- `node --test tests/*field*.test.mjs tests/*push*.test.mjs` after local install →
  **150 pass / 23 fail / 173 total**. The failures are present in the pinned runtime
  tree (invitation, People, registration and UI-copy assertions); this docs-only
  branch did not change their sources. They remain a separate baseline and were not
  hidden or weakened.
- `npm run brain:check-relations` → **pass**, 52 IDs / 108 references, no broken
  relations.
- `npm run brain:guardrails` → **fail**, one finding: generated
  `content/brain/loop/state/LOOP_STATE.md` is stale. Regenerating it would violate the
  exact OPS-ARCH-002 write scope, so it remains explicitly reported.
- `git diff --check` → **pass**.
- Docker client discovery started but Docker Desktop did not respond within the
  bounded check and was interrupted; no container/database test was claimed.

## Cost evidence (no purchase)

Public documentation retrieved at the evidence cut-off was used for planning:

- Neon pricing/branch/object storage: <https://neon.com/pricing> and
  <https://neon.com/docs/guides/object-storage>.
- Supabase pricing/storage/session/CLI currency: <https://supabase.com/pricing>,
  <https://supabase.com/docs/guides/storage/security/access-control>,
  <https://supabase.com/docs/guides/auth/sessions>, and
  <https://supabase.com/changelog.md>.
- Vercel environment isolation: <https://vercel.com/docs/environment-variables>.
- Google Maps pricing/key restrictions:
  <https://developers.google.com/maps/billing-and-pricing/pricing> and
  <https://developers.google.com/maps/api-security-best-practices>.

Prices/capabilities are time-sensitive and must be revalidated before approval.

## Resolution result

- **Specified:** C-03, C-04, H-01, H-02, H-03, H-07, L-01 (subject to independent
  acceptance and later implementation tests).
- **Partial:** C-01, C-02, C-05, H-04, M-01, M-03.
- **Open:** H-05 original provenance, H-06 physical-device proof, H-08 isolated
  grant/security-definer proof, M-02 restore/durability proof.

The full finding-by-finding rationale is in `remediation/resolution-matrix.md`.

## Next agent request

Assign a reviewer distinct from this author to `OPS-ARCH-003`. The reviewer should
verify the repository/provider evidence, challenge the authorization and sync
contracts, validate fixture/schema coverage, and issue a bounded GO/NO-GO. If and
only if the review accepts the design, scope `OPS-LAB-001` to synthetic local or
isolated resources with no production credentials. Do not begin product
implementation, production migration, paid provisioning or prototype changes from
this report.
