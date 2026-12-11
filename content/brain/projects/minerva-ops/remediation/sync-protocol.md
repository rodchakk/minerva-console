# OPS synchronization protocol V1

Status: proposed contract with a locally tested concurrency model; no database
implementation exists.

## 1. Guarantees and non-guarantees

For one OPS commercial authority, V1 guarantees:

- durable command receipts and changes are committed atomically with domain writes;
- published revision order equals commit order;
- retrying an accepted operation returns the same receipt;
- a fixed snapshot and fixed incremental cycle cannot skip a committed change;
- authorization-scope changes invalidate old snapshots/cursors;
- tombstones survive long enough for the supported offline period; and
- resnapshot never discards the client outbox.

V1 does not guarantee ordering across OPS and ENTRY, atomicity with object storage,
delivery exactly once over the network, or conflict-free automatic merging.

## 2. Normative server records

Names are logical; final SQL is a lab deliverable.

### `sync_authority_state`

Exactly one row per authority/environment:

- `authority_id`
- `current_revision bigint`, initially zero
- `updated_at`

This row is the serialization lock. The API role cannot update domain tables,
receipts or changes except through the command transaction service.

### `operation_receipts`

- primary key `(actor_id, operation_id)`; retained permanently in V1
- validated-envelope SHA-256 `request_hash`
- `command_type`, accepted/rejected outcome, stable response body
- allocated revision (nullable only for a deterministic pre-write rejection)
- actor, session reference, scope hash, correlation ID and timestamps

Sensitive command values are redacted from stored response/audit data.

### `sync_changes`

- primary key `(revision, ordinal)`
- aggregate type/id, aggregate revision, change type (`upsert` or `delete`)
- authorization projection tags used for filtering/invalidation
- typed DTO or tombstone; never raw internal row shape
- command operation ID and committed time

All changes produced by one command share its authority revision. `ordinal` starts
at zero and is stable. A command may emit at most 500 changes in V1, so a page can
include one complete revision without an unbounded response.

PostgreSQL revisions are `bigint`, but every HTTP/JSON revision is transported as
an unsigned decimal string (`"0"` through `"9223372036854775807"`). JSON numbers
are rejected. This avoids JavaScript safe-integer loss and applies to expected,
receipt, aggregate, snapshot, page and checkpoint revisions. Ordinals are bounded
integers from 0 through 499.

### `sync_snapshots` and `sync_snapshot_items`

A snapshot stores its fixed `high_water_revision`, actor, authorization `scope_hash`,
expiry, DTO contract version and materialized authorized items. Pages read only
these items, not live domain tables.

## 3. Command acceptance and commit-order allocator

The server validates JSON before hashing:

1. reject duplicate JSON object keys and non-JSON numeric values;
2. validate the exact command schema, including no unknown properties;
3. do not coerce types or materialize omitted defaults;
4. canonicalize the validated full envelope with RFC 8785/JCS; and
5. compute SHA-256 bytes and encode lowercase hexadecimal.

The transaction protocol is:

```text
verify bearer identity, current operation eligibility and request envelope
BEGIN
  SELECT current_revision FROM sync_authority_state
    WHERE authority_id = :authority FOR UPDATE
  -- the exclusive authority lock is held until COMMIT/ROLLBACK

  -- mandatory re-read under the authority lock; no mutable precondition ran yet
  SELECT * FROM operation_receipts
    WHERE actor_id = :actor AND operation_id = :operation
  if receipt exists:
    same request_hash -> return stored response after ROLLBACK/read-only exit
    different hash    -> 409 IDEMPOTENCY_CONFLICT

  verify current object scope and all mutable aggregate preconditions
  next_revision = current_revision + 1
  perform all domain writes
  append ordered sync_changes at next_revision
  insert permanent operation_receipt
  update sync_authority_state to next_revision
COMMIT
return the stored receipt
```

An optional receipt lookup before `BEGIN` may be used only as a cache hint and is
never authoritative: a nonexistent row cannot be locked. The mandatory lookup is
after acquiring the authority lock and before mutable aggregate preconditions. Two
concurrent first submissions therefore serialize: the winner commits its permanent
receipt; the waiter then sees that receipt and either replays it for the same hash
or returns `409` for a changed payload. A successful retry does not fail because a
target/mission revision advanced as part of its own already-committed operation.
The receipt unique key remains defense in depth.

The authority lock is deliberately coarse for V1. Transaction B cannot allocate
while A holds the lock. If A commits, its revision precedes B. If A rolls back, its
candidate revision is unpublished and B reuses the next integer. Therefore
revision order is commit order. A plain `nextval()` would not provide this property.

Keep the locked transaction short: no remote API, object upload, email, push or
unbounded computation occurs inside it. Those use an outbox/saga after commit.

## 4. Optimistic concurrency

Every existing aggregate changed by a command supplies `expectedRevision`. The
server compares it after acquiring the authority lock and returns
`409 REVISION_CONFLICT` with current aggregate reference/revision when authorized.

- A create uses a client-generated UUID and fails on an existing identifier.
- A target reorder supplies the mission expected revision plus the complete ordered
  list; the mission is the aggregate owner of ordering.
- A visit that changes a subject also supplies the subject expected revision.
- `complete_target` supplies mission and target expected revisions and verifies the
  target belongs to that mission and references the same `subjectRef`.
- A visit's optional `targetCompletion` does the same explicitly. When selected,
  discovery/subject, visit, target, mission route state, activity, typed changes and
  receipt commit in one authority transaction. Any failure rolls all of them back.
  Completing a target never closes, promotes or changes the commercial stage of its
  lead/provisional subject.
- Automatic last-write-wins is forbidden for factual, proposal, target-order and
  identity mutations.

## 5. Snapshot protocol

`POST /sync/snapshots` runs one database transaction:

1. verify current access and calculate `scope_hash` from canonical current
   authorization facts (environment, actor, effective permissions and scope IDs);
2. lock `sync_authority_state`;
3. read its `current_revision` as high-water mark `H`;
4. materialize every currently authorized DTO/tombstone into snapshot item rows;
5. create the snapshot header with `H`, scope hash, contract version and expiry;
6. commit and release the authority lock.

Commands cannot commit while materialization holds the lock, so the snapshot is a
consistent state through `H`. HTTP pages can span transactions safely because they
read immutable materialized rows. V1 does not export a PostgreSQL MVCC snapshot
across requests.

Snapshot pages use a server-authenticated opaque cursor and stable item ordering.
Intermediate pages return no checkpoint. The final page returns an authenticated,
scope-bound checkpoint for the fully applied revision `H`; there is no ordinal in
the durable checkpoint. Snapshot TTL is 24 hours; clients may create a new snapshot
after expiry.

## 6. Incremental changes protocol

Every `GET /changes` requires the last HMAC-authenticated `checkpoint`. The server
does not accept raw `sinceRevision`/`sinceOrdinal`, including on the first request.
The checkpoint is bound to environment, authority, actor, authorization scope and
DTO version, and carries the last **fully applied revision** `R`. A missing,
tampered, mismatched or expired checkpoint returns `410 RESNAPSHOT_REQUIRED`.

The first request verifies the checkpoint and reads the current revision as fixed
`throughRevision=H`. Every page in that cycle selects:

```text
revision > R AND revision <= H
```

in `(revision, ordinal)` order. A page never splits a revision: `limit` is a target
size, and the server includes every ordinal of its final revision (bounded to 500
changes per command). Each successfully applied page returns a new authenticated
checkpoint for `pageEndRevision`; if the client crashes mid-page it retains the
prior checkpoint and safely reapplies the whole revision. The continuation cursor
retains fixed `H` and the page position. Commits above `H` wait for the next cycle.
After the final page, the checkpoint advances to `H` even if scope filtering yielded
no visible changes. This is the only unambiguous end-of-revision watermark.

Every response re-resolves current authorization and recomputes the scope hash.
Mismatch, invalid cursor authentication, DTO contract incompatibility or a starting
watermark below retention returns `410` with:

```json
{
  "error": {
    "code": "RESNAPSHOT_REQUIRED",
    "message": "Create and apply a new authorized snapshot.",
    "correlationId": "uuid",
    "details": {
      "preserveOutbox": true,
      "purgeReadModels": ["missions", "prospects", "proposals", "followups", "photos"]
    }
  }
}
```

The client purges unauthorized/read-model material only after locking it, creates
and applies a fresh snapshot, then rebases or surfaces pending outbox conflicts. It
never silently drops an operation.

## 7. Cursor envelope

The client sees an opaque base64url value authenticated by a server-only HMAC key.
Snapshot/change cursors and durable checkpoints are distinct opaque HMAC envelopes.
Decoded, server-only fields include:

- cursor and DTO contract versions;
- environment and authority identifiers;
- actor identifier and authorization scope hash;
- snapshot identifier, when paging a snapshot;
- start-after full revision, page-end full revision and fixed `throughRevision` for
  change paging; cursors may additionally carry an internal ordinal position, but
  that position is never a durable client checkpoint;
- page ordering key for snapshot paging;
- issued/expiry timestamps and key ID.

The server validates all fields against the authenticated actor and deployment.
Cursor/checkpoint contents are not authorization evidence; current access is
re-resolved for every page. HMAC keys rotate with an overlap window no shorter than
the supported offline duration for checkpoints and snapshot TTL for cursors. An
unverifiable checkpoint/cursor requires resnapshot with the outbox preserved.

## 8. Offline and retention policy

- Supported offline duration: **30 days**.
- Changes and tombstones: **45 days minimum** after commit/deletion.
- Materialized snapshot: **24 hours**.
- Accepted operation keys/receipts: **permanent for V1**.
- Client outbox: until same-user acknowledgement or explicit destructive purge.

After 30 days the app remains able to authenticate and upload/reconcile its outbox,
but must expect resnapshot and manual conflicts; it cannot claim seamless supported
offline convergence. Server retention must never be shortened below 45 days without
a client compatibility and release review.

## 9. Failure/concurrency cases that must pass in OPS-LAB-001

| Case | Required observation |
| --- | --- |
| A allocates work, B waits, A commits late | A gets revision N; B gets N+1; pages see both in that order |
| A locks then rolls back; B commits | No change/receipt for A; B gets N; no hole is required |
| Snapshot starts while command waits | Snapshot H excludes the waiting command; next changes cycle includes it |
| Command commits before snapshot obtains lock | Snapshot H and items include the command |
| New commits during multi-page changes | All are > fixed H and appear only next cycle |
| Same operation/hash concurrently | One write; both responses have identical durable receipt |
| Same operation/different hash | Winner persists; loser receives 409; no second write |
| Duplicate waits while winner advances target/mission | Waiter reads receipt under authority lock before mutable preconditions and replays it |
| Visit requests explicit target completion | Subject/discovery, visit, target, mission route state, activity, changes and receipt share one revision or all roll back; lead stays open |
| Page size lands inside a multi-change revision | Page expands through its last ordinal; checkpoint advances only to the complete revision |
| Raw `sinceRevision`/`sinceOrdinal` without checkpoint | 410 resnapshot; server never trusts the raw watermark |
| Revision exceeds JavaScript safe integer | Decimal string round-trips exactly; JSON numeric form is rejected |
| Permission removed between pages | Next page is 410; unauthorized read model is purged; outbox retained |
| Tombstone after 30 offline days | Deletion is applied before 45-day retention expires |
| Timeout after commit | Retry returns stored receipt; no duplicate domain effect |

The hermetic validator exercises late commit, rollback, fixed high-water marks,
revision-boundary pages, scope-bound checkpoint authentication, concurrent
same/different-hash duplicates, atomic multi-entity target completion and canonical
hash replay. It is not a substitute for PostgreSQL integration tests.
