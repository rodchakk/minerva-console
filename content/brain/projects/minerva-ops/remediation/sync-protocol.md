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
at zero and is stable.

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
BEGIN
  verify current actor, permission, object scope and expected revisions
  SELECT * FROM operation_receipts
    WHERE actor_id = :actor AND operation_id = :operation FOR UPDATE
  if receipt exists:
    same request_hash -> return stored response after ROLLBACK/read-only exit
    different hash    -> 409 IDEMPOTENCY_CONFLICT

  SELECT current_revision FROM sync_authority_state
    WHERE authority_id = :authority FOR UPDATE
  -- the exclusive authority lock is held until COMMIT/ROLLBACK

  recheck authorization-sensitive and aggregate preconditions
  next_revision = current_revision + 1
  perform all domain writes
  append ordered sync_changes at next_revision
  insert permanent operation_receipt
  update sync_authority_state to next_revision
COMMIT
return the stored receipt
```

The receipt lookup is protected by its unique key. Concurrent first submissions
of the same operation cannot both commit; after the loser observes the winner, it
applies the same-hash/different-hash rule.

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
When the final page is applied, the client records `(H, maxOrdinal)` as its sync
watermark. Snapshot TTL is 24 hours; clients may create a new snapshot after expiry.

## 6. Incremental changes protocol

On the first `GET /changes?sinceRevision=R&sinceOrdinal=O`, the server verifies
retention/scope and reads current revision as fixed `throughRevision=H`. Every page
in that cycle selects:

```text
(revision, ordinal) > (R, O) AND revision <= H
```

in ascending order. The next cursor retains the same `H`. Commits above `H` wait
for the next cycle. On the last page, the client advances to `H` even if authorization
filtering yielded no visible rows, preventing repeated scanning without skipping
future changes.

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
Decoded fields are:

- cursor and DTO contract versions;
- environment and authority identifiers;
- actor identifier and authorization scope hash;
- snapshot identifier, when paging a snapshot;
- last `(revision, ordinal)` and fixed `throughRevision` for change paging;
- page ordering key for snapshot paging;
- issued/expiry timestamps and key ID.

The server validates all fields against the authenticated actor and deployment.
Cursor contents are not authorization evidence. HMAC keys rotate with an overlap
window no shorter than snapshot TTL; expired-key cursors resnapshot.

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
| Permission removed between pages | Next page is 410; unauthorized read model is purged; outbox retained |
| Tombstone after 30 offline days | Deletion is applied before 45-day retention expires |
| Timeout after commit | Retry returns stored receipt; no duplicate domain effect |

The hermetic validator exercises a deterministic model of late commit, rollback,
fixed-page high-water marks and canonical-hash replay. It is not a substitute for
PostgreSQL integration tests.
