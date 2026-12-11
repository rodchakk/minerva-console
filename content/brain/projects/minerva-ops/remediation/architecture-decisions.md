# Corrective architecture decisions

These records turn the accepted response to `MINERVA-OPS-ARCH-001` into explicit
contracts. Every decision is provisional until an independent `OPS-ARCH-003`
review accepts it.

## ADR-001 — Dedicated OPS commercial authority (C-01, H-05)

**Decision.** OPS commercial data SHALL live in a dedicated PostgreSQL authority,
separate from the Minerva Core Brain database and from ENTRY. A commercial record
may retain an opaque `sourceSystem` and `sourceRef`, but SHALL NOT use a database
foreign key into Brain or ENTRY. Each authority owns its transactions, migrations,
backup policy and access role.

The current Neon `Minerva Core Brain` commercial catalog is evidence for a future
reconciliation input, not the production destination. Its rows and DDL SHALL NOT
be overwritten, promoted, or treated as a reproducible migration history.

**Rationale.** The current commercial views depend on `memory.inbox` and
`memory.fold`; sharing that authority would couple operational retention,
privilege and restore semantics to Brain memory.

**Verified.** Read-only Neon catalog evidence found seven `commercial` base
tables, nine views, one function, and cross-schema dependencies on `memory`.
Neither a commercial migration ledger nor original commercial DDL exists in the
pinned repository.

**Unknown / gate.** A dedicated project has not been provisioned and no schema has
been applied. Selection and durability are deferred to a cost-approved lab and
release review.

## ADR-002 — Hard environment and credential isolation (C-02)

**Decision.** Contract tests SHALL run without network credentials. Integration
tests SHALL use an isolated local or ephemeral environment containing only
synthetic data. The test process SHALL fail closed if any value matches a known
Production or Preview project reference, database host, service-role key, Vercel
environment binding, or non-loopback endpoint.

The future repository SHALL pin CLI versions and a local configuration. Because
Supabase CLI v3 defaults operations to local resources, any later read-only remote
reconciliation command MUST state `--remote` explicitly; destructive remote
commands are outside this package. New projects use `config.jsonc`; the current
repository has neither a `config.toml` nor `config.jsonc` baseline.

**Verified.** The Console repository holds 130 Supabase migration files, while the
read-only ENTRY ledger holds 432 entries with substantial version/name drift.
Shared Vercel variable metadata was observed in the prior review; it is evidence
of configuration coupling, not evidence that a write occurred.

**Unknown / gate.** Full ENTRY reconstruction and provider-level credential
canaries have not been proved. OPS-LAB-001 must publish redacted environment
fingerprints and a negative credential scan before any integration test.

## ADR-003 — Exact bearer-only API boundary (C-03, H-01)

**Decision.** Native clients may call only `/api/ops/v1` and descendants. The
route boundary SHALL accept `Authorization: Bearer <access-token>` only. It SHALL
not infer identity from cookies, follow redirect-based auth, or pre-authorize with
a service role. Each request constructs a new server-only Supabase user client
with that bearer token and verifies the user with `auth.getUser(token)` before
performing current membership and object checks in the same user context.

Handlers return JSON, including failures: `401` invalid/revoked identity, `403`
denied current permission/object, `409` revision or idempotency conflict, `410`
expired/invalid synchronization scope, `422` semantic validation, and `503`
authorization dependency unavailable. All responses SHALL send `Cache-Control:
no-store`.

**Decision.** V1 permissions are default deny. Only the currently verified
Field staff class (`source=superadmin`, `role=owner`) may be mapped to an explicit
OPS permission, one operation at a time. `OWNER/BUILDER/VIEWER` remains a future
proposal and grants no V1 access. Residents and guards are denied. Details are in
`authorization-contract.md`.

**Verified.** Current Server Actions mix cookie clients, service-role clients,
RPCs, direct writes, redirects and cache revalidation. They are not an API and
cannot be invoked from the native route.

**Unknown / gate.** Exact RPC grants and reachable security-definer functions
need isolated enumeration and adversarial tests. No production grant changes are
authorized.

## ADR-004 — Provisional discovery and factual capture (C-04, H-03)

**Decision.** An unnamed discovery is a first-class `provisionalDiscovery` with an
immutable UUID and nullable real-world identity fields. Targets, visits and photo
metadata use a discriminated `subjectRef` union:

```json
{ "kind": "lead", "leadId": "uuid" }
```

or:

```json
{ "kind": "provisionalDiscovery", "provisionalDiscoveryId": "uuid" }
```

`record_discovery_visit` atomically creates the provisional subject and its visit,
with or without a mission. It SHALL NOT invent a name, price, external identifier,
or lead. `promote_discovery_to_lead` is explicit, requires real identity selected
or entered by an authorized user, preserves immutable aliases/history, and never
auto-merges.

`record_visit` and `record_discovery_visit` preserve the approved V03 capture
semantics: one canonical technology status (`no_system`, `existing_system`, or
`unknown`), receptivity including `unknown`, optional housing count with provenance,
notes, zero-to-many typed achievements, an optional typed next action, and explicit
location status. There is no mandatory generic `outcome` and no duplicate system
question. Location may be captured with source/accuracy, denied, unavailable, or
not requested. Proposal-delivered achievement conditionally requires proposal
reference/delivery evidence. Corrections append history and do not rewrite the
original location sample.

Target completion is explicit. A visit may carry optional `targetCompletion` with
linked mission/target IDs and both expected revisions, or the client may use
`complete_target`. When requested, subject/discovery, visit, target, mission route
state, activity, changes and receipt commit atomically in OPS. Completing a route
target never implicitly closes, promotes, merges or changes the commercial stage of
the subject. Every existing aggregate changed supplies its expected revision.

Intelligence briefs are immutable versions with source provenance and a suggested
next action. Approval selects an exact version and explicitly accepts, replaces or
clears the suggestion. Typed read projections round-trip the captured V03 facts,
brief versions, provenance and approved action; sync never exposes an unrestricted
internal row object.

**Verified.** The old draft contract requires a lead-oriented model that cannot
represent unnamed/no-mission discoveries without fabricating identity. The new
OpenAPI command union and fixtures cover both subject variants.

**Unknown / gate.** Product vocabulary and merge stewardship require later UX/data
validation; the approved prototype is unchanged.

## ADR-005 — Serialized revisions and bounded synchronization (C-05)

**Decision.** Each data authority has one `sync_authority_state` row. Every
command transaction locks it with `SELECT ... FOR UPDATE`, performs all domain
writes, appends its durable receipt and ordered changes, increments the revision,
and commits while still holding the lock. A command that rolls back publishes no
revision. Multiple changes in one command share the revision and use an ordinal.
Ordering is lexicographic `(revision, ordinal)`.

Direct domain DML is unavailable to the API application role; all synchronized
writes must pass through this transaction boundary. A plain sequence or identity
is explicitly insufficient because allocation order is not commit order.

Snapshots are transactionally materialized under the same authority lock with a
fixed high-water mark and authorization-scope hash. Incremental pages bind a fixed
`throughRevision`; new commits are deferred to the next cycle. Scope changes,
retention expiry or cursor authentication failure return `410 RESNAPSHOT_REQUIRED`
without deleting the local outbox.

Operation identity is permanent for V1 on `(actorId, operationId)`. The hash is
SHA-256 over the validated RFC 8785/JCS command envelope. Same key and hash returns
the stored receipt; the same key with a different hash returns `409`.

The receipt is re-read only after acquiring the authority lock and before mutable
aggregate preconditions. A missing row observed before the lock is not treated as
locked evidence. Initial incremental sync requires a scope-bound HMAC checkpoint;
raw revision/ordinal watermarks are rejected. Pages never split a revision and
checkpoints advance only after its final ordinal. All `bigint` revisions cross JSON
as decimal strings, never numbers.

**Evidence level.** The concurrency model is locally simulated by
`tests/validate-contracts.mjs`. The database implementation and real concurrent
integration proof remain unknown. The full protocol is in `sync-protocol.md`.

## ADR-006 — Action parity is semantic, not transport parity (H-02, H-08)

**Decision.** Native endpoints SHALL call request-scoped typed services extracted
from current semantics where safe. They SHALL NOT call Next.js Server Actions.
Parity means inputs, guards, durable effects, error semantics, audit and tests are
accounted for at action level; it does not require copying redirects, `FormData`,
toasts or revalidation.

The L01–L17 mapping and gaps are normative in `action-parity-matrix.md`. Existing
tests are regression evidence, not proof of the new bearer API.

## ADR-007 — Private photo storage is a verified saga (H-04)

**Decision.** Photo bytes SHALL use a private bucket owned by the OPS environment.
Metadata intent, upload and finalize are separate steps. The server issues a short,
single-object upload capability; finalize verifies object existence, byte count,
declared and detected media type, SHA-256 and ownership before making metadata
visible. Failed/stale intents are cleaned asynchronously. Reads are short-lived and
object-scoped. EXIF is stripped or rejected according to the policy in
`storage-offline-infrastructure.md`.

There is no claimed atomicity between PostgreSQL and object storage.

## ADR-008 — Encrypted local state has explicit boundaries (H-06)

**Decision.** The native database SHALL be SQLCipher-compatible and keyed from
platform secure storage. Its namespace is `(environment, authProject, userId)`.
Backups exclude database, journal, photo cache and keys. Logout revokes network
session and locks local content but preserves the encrypted outbox until the same
user re-authenticates or explicitly chooses a destructive purge. A different user
can never open or upload that outbox.

**Unknown / gate.** iOS/Android plugin behavior, journal encryption, screen capture,
file protection and OS backup exclusions require physical-device tests.

## ADR-009 — No cross-authority atomicity (H-07)

ENTRY commands mutate ENTRY only. Commercial commands mutate OPS only. A workflow
that needs both emits an opaque reference and converges through independently
idempotent operations. UI may report partial completion and retry; it SHALL NOT
claim a distributed transaction.

## ADR-010 — Maps, reliability and test policy (M-01, M-02, M-03, L-01)

V1 uses native map display and captured coordinates only. It does not call paid
Places, Routes or geocoding APIs. Keys are environment-restricted by application,
bundle/package and API. Billing/key requirements are still operational gates even
when the mobile Maps SDK SKU has no usage charge.

Proposed production objectives, pending budget/provider confirmation:

- API availability SLO: 99.9% monthly, excluding planned maintenance.
- Command acknowledgement: p95 <= 1.5 s when online, excluding byte upload.
- Sync convergence after reconnect: p95 <= 60 s for 1,000 pending changes.
- Commercial RPO <= 15 minutes and RTO <= 4 hours.
- ENTRY RPO/RTO remain owned by ENTRY and cannot be silently redefined here.

OPS contract tests must be independently green. Pre-existing full-suite failures
remain visible and cannot be waived, hidden, or fixed by weakening assertions.
Restore drills and physical-device tests are release gates.
