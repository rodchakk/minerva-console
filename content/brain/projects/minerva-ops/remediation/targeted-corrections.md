# PR #354 targeted contract corrections

Source: orchestrator comment
<https://github.com/rodchakk/minerva-console/pull/354#issuecomment-7609524062>
on pinned head `23df6e91db4292bc9d80ab66c04e7ce5db2cf063`.

Scope: point corrections only. The approved Prototype V03 was read as the product
authority and was not modified. Historic migration provenance was not re-opened;
the accepted forward path remains a catalog-reconstructed, reproducible baseline
honestly labeled as reconstruction.

Approved prototype integrity evidence: `prototype-03-approved.html` has SHA-256
`4350159f96a2d8fce8bbd1261c6351b5fe5944336f974c69224dfe07275fac82` and
`git diff --exit-code` reports no change on this branch.

## 1. V03 capture semantics — resolved in the proposed contract

### Observation

Visit/discovery required one generic outcome and GPS coordinates, while omitting
V03 technology, receptivity, housing provenance, multi-achievements and optional
next action. Prospect create/update omitted current commercial observations.

### Correction

- Removed `outcome` from both visit commands; it is neither required nor allowed.
- Added one canonical `technologyStatus`: `no_system`, `existing_system`, `unknown`.
- Added `receptivity`: `good`, `neutral`, `poor`, `unknown`.
- Added optional `housingObservation` with count and explicit provenance
  (`operator_estimate`, `third_party_report`, `verified_source`, `unknown`).
- Added the four V03 achievements as a unique optional array: proposal delivered,
  contact obtained, meeting held and business card delivered.
- Added optional typed `nextAction`. Omission represents V03 “Not defined yet” and
  avoids persisting a sentinel.
- Replaced mandatory coordinates with discriminated `locationCapture`: captured,
  denied, unavailable or not requested. Only captured status requires `GeoSample`.
- Proposal-delivered achievement conditionally requires delivery evidence.
- Added technology, receptivity, housing, notes and next action to prospect
  create/update. Achievements remain visit/activity facts instead of a duplicated
  mutable prospect field.

### Evidence

- Positive fixtures: `valid-record-discovery-visit.json`,
  `valid-record-visit-proposal-delivery.json`, `valid-visit-no-location.json`.
- Negative fixture: `invalid-record-visit-missing-evidence.json`.
- Tests prove no mandatory/allowed `outcome`, unknown values, denied GPS, conditional
  evidence and V03 field round-trip into a closed visit projection.

## 2. Explicit atomic target completion — resolved in the proposed contract

### Observation

Visit commands could not explicitly complete a selected target with mission/target
revision protection, and no standalone completion command existed.

### Correction

- Added `complete_target` with subject, mission, target and both expected revisions.
- Added optional `targetCompletion` to both visit commands. `completeTarget` is the
  literal `true`; omission means do not complete the target.
- The server must verify target-to-mission and target-to-subject links after taking
  the authority lock.
- When present, subject/discovery, visit, target, mission route state, activity,
  typed changes and receipt succeed in one OPS transaction or all roll back.
- Target completion never closes, promotes, merges or changes lead/provisional
  commercial stage.

### Evidence

- Positive fixture: `valid-visit-atomic-target-completion.json`.
- Negative fixture: `invalid-target-completion-missing-revision.json`.
- The concurrency model emits lead, visit, target, mission and activity changes at
  one revision with ordered ordinals and the same durable receipt.

## 3. Typed reads and intelligence briefs — resolved in the proposed contract

### Observation

`SyncItem.data` accepted arbitrary objects, and brief approval had no version,
provenance, source creation or suggested/approved next-action workflow.

### Correction

- `SyncItem` is now a discriminated union of ten closed projections: mission,
  target, lead, provisional discovery, visit, proposal, follow-up, brief, photo and
  activity. Upsert changes contain a typed item; tombstones contain no arbitrary
  data object.
- Visit reads include every approved V03 fact, explicit no-location state, optional
  target completion and photo references.
- Direct mission, prospect, proposal, follow-up, visit and brief reads each return
  only their entity-specific closed page. Prospect pages are limited to the closed
  lead and provisional-discovery projections.
- Added `create_brief_version` with immutable version ID, subject, 280-character
  context, suggested action, provenance, optional superseded version and expected
  brief revision.
- `approve_brief` selects the exact version and explicitly accepts the suggestion,
  replaces it with a typed action, or approves no action.
- Brief reads return every version/provenance record plus the materialized approval
  and approved next action.

### Evidence

- `valid-brief-workflow.json` covers creation, provenance, suggestion, approval and
  read projection.
- Round-trip tests compare V03 command facts to required closed projection fields.
- Endpoint tests prove that each direct commercial list is wired to its matching
  entity page rather than the unrestricted cross-entity sync union.
- Redocly validates every referenced projection and command schema.

## 4. Receipt concurrency, checkpoints and bigint transport — resolved at model level

### Observation

A missing receipt row read before the authority lock was not locked; raw initial
watermarks were not scope-authenticated; JSON bigint transport and end-of-revision
checkpoint semantics were ambiguous.

### Correction

- The transaction acquires `sync_authority_state FOR UPDATE`, then mandatorily
  re-reads the actor/operation receipt before any mutable aggregate precondition.
- Concurrent same-hash duplicates replay the winner's receipt; changed-hash
  duplicates deterministically return `409`. A successful retry cannot fail on the
  revisions advanced by its own prior commit.
- Every changes request requires an HMAC checkpoint bound to environment, authority,
  actor, scope, DTO version and last fully applied revision. Raw
  `sinceRevision`/`sinceOrdinal` are rejected with resnapshot.
- Pages never split a revision. Page size may expand through the final ordinal,
  bounded by the 500-change command limit. A checkpoint advances only after the
  complete revision is applied.
- All authority/aggregate revisions use unsigned decimal strings in JSON and are
  capped server-side to signed PostgreSQL `bigint`.

### Evidence

- Negative fixture: `invalid-sync-raw-watermark.json`.
- Tests cover HMAC tampering/scope mismatch, decimal-string transport, concurrent
  same/different payloads, receipt-before-precondition replay, and multi-change
  revision page boundaries.

## Result and remaining gate

All four orchestrator observations are corrected in documentation, OpenAPI,
eleven fixtures and 26 passing hermetic model/contract tests. This is not a product
implementation or database proof. PostgreSQL transaction behavior, constraint/link
enforcement and client checkpoint/resnapshot behavior remain acceptance criteria
for a later synthetic `OPS-LAB-001`. The overall product verdict remains **NO-GO**
pending that lab, physical-device evidence, restore/durability proof and independent
certification.
