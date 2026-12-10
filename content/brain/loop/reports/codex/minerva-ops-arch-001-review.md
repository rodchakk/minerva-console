# MINERVA-OPS-ARCH-001 — Independent Architecture Review

**Mission:** `MINERVA-OPS-ARCH-001`  
**Assigned role:** senior-architect / independent reviewer  
**Assigned agent/model:** Codex  
**PR:** [#353](https://github.com/rodchakk/minerva-console/pull/353)  
**Reviewed head:** `898fcc5ffeabb840f48acb8f773e693919b4ed4e`  
**Base:** `53138b5dfc30056e220a34bfb3c66ff982db9908` (`master` and PR merge base at review time)  
**Review date:** 2026-12-10  
**Review branch:** `codex/minerva-ops-arch-001`  
**Review verdict:** **REQUEST CHANGES**  
**Architecture verdict:** **NO-GO for implementation**

## Executive verdict

PR #353 is a useful and unusually honest discovery package. It correctly labels its contracts as drafts, preserves the approved prototype, identifies the current Console and ENTRY mobile repositories, and records several real conflicts instead of pretending that the architecture is frozen. Most of its catalog facts were independently reproduced.

The proposed architecture is nevertheless **not ready to start implementation**. The blocking issues are structural, not editorial:

1. The only populated commercial schema is on an unprotected development branch of the Neon project named `Minerva Core Brain`; its tables are coupled to `memory.*`, its DDL has no located source migration, and the default production branch is empty.
2. Preview and Production currently share the same Vercel Supabase environment-variable records, including the service-role variable. No isolated Supabase environment that can run the proposed write and sync tests was found, and the repository cannot recreate the live ENTRY schema from its migration set.
3. The existing Next.js Proxy and authorization helpers are cookie/browser-oriented. A bearer-only request to the proposed `/api/ops/v1` namespace would be redirected to HTML login before the Route Handler unless an exact API boundary and a request-bound bearer authorization layer are added.
4. The only machine-readable command requires `leadKey`; it cannot represent the approved unnamed, no-mission discovery flow, and it does not define the atomic creation/promotion contract needed to make that flow durable.
5. The offline change feed, idempotency lifetime, conflict model, private photo lifecycle, encryption policy, and full OpenAPI are not sufficiently specified to prevent duplicate writes, silent loss, stale authorization, or cross-account disclosure.

Implementation packages `OPS-SERVER`, `OPS-COMMERCIAL`, `OPS-NATIVE-BASE`, `OPS-MISSIONS-UI`, `OPS-SYNC`, and `OPS-AI` must remain blocked. Architecture remediation, migration-source recovery, and isolated compatibility/security spikes may be planned as separate non-production missions; they are not authorization to build the runtime.

## Severity model

- **Critical:** architecture or security condition that can corrupt authority, expose production, or make an approved primary flow impossible. Blocks implementation.
- **High:** missing contract or control whose design materially changes server, database, or native implementation. Blocks architecture freeze.
- **Medium:** release/security-readiness gap that can be resolved without replacing the core design, but must be closed before production certification.
- **Low:** documentation or repository hygiene issue with no current runtime impact.

## Findings summary

| ID | Severity | Evidence tier | Finding | Disposition |
|---|---|---|---|---|
| C-01 | Critical | Verified | The proposed commercial authority is an unprotected Brain development branch, with no reproducible DDL and four foreign keys into `memory.*`; the production branch has zero application tables. | Replace with a dedicated OPS commercial Neon project and a controlled, reconciled import. |
| C-02 | Critical | Verified | Isolated Supabase/Vercel test infrastructure does not exist in the inspected configuration, and repository migrations cannot recreate live ENTRY. | Reconstruct authoritative migrations and provision separate non-production Supabase/Vercel credentials. |
| C-03 | Critical | Verified | Current Proxy and auth helpers reject bearer-only API traffic as browser traffic and return redirects rather than API JSON. | Add an exact `/api/ops/v1` boundary and a request-scoped bearer DAL; preserve cookie PWA behavior. |
| C-04 | Critical | Verified | `record_visit` requires a non-empty `leadKey`, contradicting approved unnamed discovery and the live `commercial.leads` nonblank-name constraint. | Introduce a provisional-discovery aggregate and a subject-reference union with explicit promotion. |
| C-05 | Critical | Verified + inferred risk | The incremental sync contract has no durable ordering, watermark/snapshot protocol, retention rule, or permanent replay identity. | Freeze a sequence-based change log, resnapshot protocol, tombstone policy, and non-expiring command uniqueness. |
| H-01 | High | Verified | Authentication exists, but OPS authorization, session-revocation semantics, and role-to-operation permissions are not frozen. | Reuse Console access context with an explicit permission matrix and current-session checks on sensitive writes. |
| H-02 | High | Verified | Field behavior is implemented as UI-bound Server Actions and mixed direct/RPC/admin-client code, not reusable canonical domain services. | Complete action-level parity and extract typed server-only adapters before exposing API endpoints. |
| H-03 | High | Verified | The command/response/error/concurrency contract is incomplete; one optional global revision cannot protect all aggregates changed by a visit. | Publish OpenAPI 3.1 plus per-command schemas and per-aggregate expected revisions. |
| H-04 | High | Verified | Photo provider, upload grant, content verification, EXIF/privacy handling, cleanup, and failure saga remain unresolved. | Use a private branch-aware bucket in the dedicated OPS project, with exact-key grants and server validation. |
| H-05 | High | Verified | Current Neon operational posture is development-only: free plan, six-hour history, unprotected branches, public network access, and owner-only database access. | Apply production checklist, least-privilege roles, protection, backup/restore, pooling, and observability before data import. |
| H-06 | High | Verified | The existing ENTRY native app is not an offline-engine proof: it has no SQLite/maps dependencies, and its default sign-out is global. | Build a separate OPS compatibility spike; require SQLCipher and local sign-out. |
| H-07 | High | Verified + inferred risk | Database and object operations cannot be one ACID transaction, and no command may safely span Supabase ENTRY plus Neon commercial writes. | Enforce single-authority commands and an explicit photo saga/outbox; forbid cross-database atomic claims. |
| H-08 | High | Verified | Live Supabase security advisor reports broad executable `SECURITY DEFINER` exposure and other warnings that were not triaged for the API surface. | Inventory reachable functions and revoke/default-deny before enabling the bearer facade. |
| M-01 | Medium | Verified | Map pricing is now reasonably bounded, but exact Expo/native-map compatibility, key separation, quotas, and Honduras field coverage remain unproven. | Run an isolated device spike and keep V1 free of Places, Routes, and geocoding APIs. |
| M-02 | Medium | Verified | Audit/SLO/alerting and restore runbooks are not specified for the proposed API and sync worker. | Define request IDs, metrics, structured redaction, alerts, RPO/RTO, and restore/replay drills. |
| M-03 | Medium | Verified | The PR CI is green, but the repository's full `npm test` baseline has 47 failures on both base and head. | Do not attribute them to this docs PR; establish a green OPS-specific contract suite before implementation. |
| L-01 | Low | Verified | Two changed Markdown lines contain trailing whitespace. | Remove before merge. |

## Detailed findings and corrective architecture

### C-01 — Commercial authority conflicts with the Brain boundary

**Verified evidence**

- Neon project `sparkling-wave-05144956` is named `Minerva Core Brain`, runs PostgreSQL 18 in `aws-us-east-1`, and has a six-hour history window.
- Default branch `br-ancient-firefly-ahq7q6hp` (`production`) is unprotected and contains zero application tables.
- Child branch `br-holy-butterfly-ahjrz95y` (`memory-v1-development-20261119`) is unprotected and contains seven commercial base tables, nine views, 255 leads, 31 activities, 11 contacts, and 12 proposals.
- No `commercial.schema_migrations` relation exists. Repository and GitHub code searches found no authoritative commercial DDL.
- No commercial table has RLS, and no non-owner table grants exist. Objects are owned and used only by `neondb_owner`.
- Four commercial foreign keys reference `memory.inbox`: `activities`, `contacts`, `lead_sources`, and `reference_documents`. Commercial views also read memory data.
- Brain rules say that Brain is not the CRM and must not store raw sensitive product operational data (`content/brain/harness/02_ARCHITECTURE.md:32`; `content/brain/harness/05_AGENT_RULES.md:21`).
- The proposal nevertheless prefers the existing commercial domain after review (`content/brain/projects/minerva-ops-native-v1.md:70`; `content/brain/projects/minerva-ops/02-data-api-sync.md:5`).

**Impact**

Promoting this branch would make a development branch of the Brain project the operational CRM and preserve hard dependencies on Brain memory records. It would also bypass reproducible schema creation, least-privilege application access, protected production controls, and a reviewable import boundary. Branch promotion is not a substitute for a migration.

**Required correction**

Create a dedicated Neon project, provisionally `Minerva OPS Commercial`, in the application region. Its default root branch must be protected production; staging and preview must be child branches with isolated credentials and synthetic data. Rebuild the commercial schema from versioned migrations in an owned repository. Replace `memory.inbox` foreign keys with an OPS-owned `source_references` model containing stable opaque external references, evidence type, capture time, and provenance; do not copy Brain raw memory into OPS. Import the 255 development leads only through a separately reviewed reconciliation package with row counts, invariant checks, source-reference mapping, duplicate review, and rollback evidence. Do not promote the existing development branch wholesale.

### C-02 — Environment isolation and ENTRY reproducibility are absent

**Verified evidence**

- Vercel project `minerva-console` has one `NEXT_PUBLIC_SUPABASE_URL` record, one `NEXT_PUBLIC_SUPABASE_ANON_KEY` record, and one `SUPABASE_SERVICE_ROLE_KEY` record, each scoped to both `production` and `preview`. Values were not decrypted.
- The current preview boundary blocks ENTRY mutations in application code, but it does not provide a separate database or identity environment (`features/entry/deploymentBoundary.ts:52`).
- No Neon/DATABASE_URL environment-variable metadata was present in the inspected Vercel project.
- Live ENTRY has 432 recorded migrations, from `20260403085124` through `20261209034357`. The repository contains 130 migration files, begins at `20260502123000`, has no `supabase/config.toml`, and does not define foundational tables such as `communities`, `houses`, or `profiles` from an empty database.

**Impact**

The proposed negative-auth, replay, migration, and offline synchronization tests cannot safely run against production. Preview's read-only application guard is valuable but is not database isolation, and a future OPS route could accidentally use the preview service-role credential unless every new path reproduces the guard. The incomplete migration history also prevents deterministic local/staging setup and disaster recovery.

**Required correction**

1. Recover or reconstruct the complete ENTRY migration baseline and pin a Supabase CLI configuration. Verify a clean database can reach the live schema shape without production access.
2. Provision an isolated non-production Supabase project for OPS/ENTRY contract tests with synthetic users and no customer data.
3. Give Vercel Production, Preview, and Development distinct Supabase and Neon values. Preview must not receive the production service-role value.
4. Add startup assertions for expected Supabase project ref, Neon project/branch identity, and environment, modeled after the safety stop in `node-bridge-foundation/lib/supabase.ts`.
5. Keep production write integration tests disabled until an explicit release mission; staging must be sufficient for the full contract suite.

### C-03 — Bearer API is incompatible with current Proxy/auth flow

**Verified evidence**

- `proxy.ts:10` matches API routes; it does not exclude `/api`.
- `lib/supabase/middleware.ts:121` and `:127` bypass only two exact machine endpoints. Every other non-public request calls cookie-bound `supabase.auth.getUser()` and redirects missing sessions to `/login` at `:184-192`.
- `lib/supabase/server.ts:6-25` builds a cookie-bound SSR client.
- `features/auth/requireSuperadmin.ts:46-51` uses that client; its failures redirect to browser pages at `:114-130`.
- PR #353 proposes bearer tokens and JSON errors and correctly notes that the namespace must be explicit (`content/brain/projects/minerva-ops/02-data-api-sync.md:4,8`).
- Next.js 16 documentation confirms that Proxy executes before filesystem Route Handlers and should not be the only authorization layer. Route Handlers must perform their own 401/403 checks.

**Impact**

Without an exact boundary, a valid native bearer token with no Console cookies receives HTML redirect behavior before the handler. Reusing `requireSuperadmin()` inside a Route Handler also produces redirects and cookie assumptions instead of typed API failures.

**Required correction**

- Exclude `/api/ops/:path*` from the browser session redirect logic, or add an exact pass-through before cookie authentication. Do not create a broad `/api` bypass.
- Implement a server-only `authorizeOpsRequest(request)` DAL. It must parse exactly one Bearer token, create a request-scoped Supabase client using a publishable key plus the same `Authorization` header, call `auth.getUser(token)`, and then call the current authorization RPC in that same user context.
- Return only JSON `401`, `403`, or `503` from the API boundary. Never redirect, set browser auth cookies, or use unverified JWT metadata as authorization.
- Apply authorization again in each command adapter, close to the data mutation. Proxy pass-through is routing, not security.
- Add negative tests for missing/malformed/wrong-project/expired tokens, cookie-only requests, role removal, revoked session, preview writes, and HTML redirect leakage.

### C-04 — Approved unnamed discovery is impossible in the draft contract

**Verified evidence**

- Approved behavior allows optional name and unnamed discovery without a mission (`content/brain/projects/minerva-ops-native-v1.md:18,22`).
- `record-visit.schema.json:107-116` requires `leadKey`; `:123-127` requires it to be a non-empty string.
- Live `commercial.leads.name` is `NOT NULL` and constrained to nonblank text; `municipality` and other fields are also required.
- The queue description orders lead creation before visit creation, but no machine-readable `create_prospect` or atomic unnamed-discovery command exists.

**Impact**

The principal offline capture flow either fails, invents a fake name/municipality, or becomes a non-atomic two-command sequence that can strand a lead without its visit. All three outcomes violate the approved product and evidence rules.

**Required correction**

Do not weaken legacy lead constraints until every view and consumer is understood. Add an OPS-owned `provisional_discoveries` aggregate with UUID identity and nullable observed fields. Commands and mission targets must reference a discriminated `subjectRef`:

```json
{ "kind": "lead", "leadKey": "..." }
```

or

```json
{ "kind": "provisional", "provisionalId": "..." }
```

Define one atomic `record_discovery_visit` command that creates or reuses the provisional aggregate, records the visit/location/event, and optionally completes a linked target. Define a separate reviewed `promote_discovery_to_lead` command that requires real identity fields, creates the canonical lead, preserves the provisional ID as an immutable alias, and rewires only approved references. Never fabricate facts and never auto-merge duplicate candidates.

Visit purpose should be a server-derived projection ordered by `(capturedAt, visitId)`, so late offline arrivals can be classified as first/follow-up without trusting client labels or silently rewriting factual events.

### C-05 — Offline synchronization has no durable correctness protocol

**Verified evidence**

- The draft proposes `GET /changes?cursor=` and an operation receipt (`content/brain/projects/minerva-ops/02-data-api-sync.md:18-19,25-26`).
- It does not define cursor encoding/version, global ordering, page watermark, snapshot consistency, retention, tombstone lifetime, permission-scope changes, or the response when a cursor is too old.
- Idempotency stores an actor + operation ID + payload hash, but canonical JSON rules and receipt retention are undefined.
- A single optional `expectedRevision` appears at envelope level even though `record_visit` can mutate visit, target, mission/activity, lead projection, and event state.

**Impact**

Clients can miss changes between snapshot pages, resurrect deleted/unlinked data, replay a command after its receipt is purged, or resolve concurrent target/mission changes with silent last-write-wins. Permission changes can also leave formerly authorized data indefinitely cached.

**Required correction**

- Write an append-only `sync_changes` row in the same Neon transaction as each committed command. Use a monotonic `bigint` sequence and immutable change ID.
- Cursor payload must include protocol version, last sequence, authorization-scope version, and environment; sign or otherwise make it opaque. Responses must include `items`, `nextCursor`, `hasMore`, and a fixed `highWatermark`.
- Snapshot protocol: acquire a high watermark, return a consistent snapshot at or before it, then stream changes strictly after it. If a cursor precedes retention or its scope version is invalid, return `410 RESNAPSHOT_REQUIRED`; preserve the local outbox while replacing the cache.
- Define tombstones and retention from a documented maximum-offline SLA. Permission revocation must trigger local purge/lock instructions for affected entities.
- Keep command uniqueness permanently for V1, or at least longer than every supported device/offline/backup recovery window. Hash the validated, non-coerced command using RFC 8785 JSON Canonicalization plus SHA-256. Store operation type, actor, normalized payload hash, state, result, commit sequence, and timestamps under a unique `(actor_id, operation_id)` constraint.
- Replace the global revision with explicit aggregate expectations such as `expectedMissionRevision`, `expectedTargetRevision`, and `expectedBriefRevision`. A create-only visit UUID remains independently unique.

### H-01 — OPS authorization and revocation semantics are not frozen

**Verified evidence**

- Current Field routes require `is_superadmin` through the cookie helper.
- Live Supabase has `get_console_access_context_v1()` and `is_superadmin(uuid)` as `SECURITY DEFINER` functions executable by authenticated users; both set an explicit search path.
- Console already models `OWNER`, `BUILDER`, and `VIEWER` access, while the PR defers scoped OPS roles to the future.
- Supabase documentation states that JavaScript `signOut()` defaults to global scope and that access JWTs remain valid until expiry. Strong revocation requires checking the JWT `session_id` against `auth.sessions` for sensitive actions.
- Existing ENTRY native commit `f3840755daad054180e66fff7af79f2653981efc` stores sessions in SecureStore and revalidates `resolve_my_app_access` on foreground, but calls `supabase.auth.signOut()` without `{ scope: "local" }`.

**Required correction**

Freeze authorization now, not after the client is built. Recommended V1 matrix:

| Console access | OPS permission |
|---|---|
| `OWNER` or compatibility superadmin | Commercial read/write and explicitly allowlisted ENTRY administrative operations |
| `BUILDER` | Commercial/missions read/write; no account, role, activation, or destructive ENTRY administration |
| `VIEWER` | Read-only commercial and allowlisted ENTRY views |
| resident/guard/no active Console membership | Deny |

Every operation must have an explicit permission constant; there is no generic "staff can do everything" permission. For sensitive writes, validate `session_id` existence through a narrowly granted, security-definer RPC after token verification. Check Console membership and object scope on every command. Use `signOut({ scope: "local" })` in OPS and lock the encrypted per-user queue; do not invalidate the user's other ENTRY/PWA sessions. Set and test the access-token lifetime and signing-key/JWKS rotation strategy.

### H-02 — Field parity cannot be exposed by simply wrapping existing actions

**Verified evidence**

- Eleven `features/entry/field/*Actions.ts` modules mix `FormData`, `revalidatePath`, browser-oriented return messages, cookie auth, direct table access, RPCs, and service-role/admin clients.
- Examples include direct `entry_field_work_sessions` mutations, ticket RPCs, community/user RPCs, Auth admin password/invite flows, and direct profile/house reads.
- The route-level inventory is complete, but PR #353 explicitly leaves button/action/RPC input parity pending (`01-parity-and-design.md:34`; `03-agent-execution-and-certification.md:27`).

**Required correction**

Produce an action-level catalog for L01-L17 with: UI action, current server function, validation, authorization, preview rule, RPC/table effects, side effects, success/error states, audit event, and regression test. Then extract or wrap server-only domain functions that accept an `OpsActor` and typed input and return typed results without redirect or revalidation. Server Actions and Route Handlers may both call those functions. An API adapter must never call a Server Action as if it were the domain layer. Service-role use is allowed only inside an operation whose user authorization and object scope have already succeeded.

### H-03 — OpenAPI, response contracts, and concurrency are incomplete

**Verified evidence**

- The package says the schema is an initial slice, not complete OpenAPI (`README.md:9`; `02-data-api-sync.md:2,23`).
- No response, receipt, cursor, change, photo, or typed error schema is checked in.
- `proposal_delivered` does not conditionally require a proposal reference or explicit new-proposal data.
- Location correction is represented as a latest point and optional note, not append-only correction history.
- `locationSource` is optional, while GPS/manual semantics depend on it.

**Required correction**

Publish OpenAPI 3.1 as the single API source and generate TypeScript clients and JSON Schema fixtures from it. Define every command listed in the draft, every legacy L01-L17 operation, all reads, errors, receipts, changes, and photo phases. Add conditional schemas:

- `proposal_delivered` requires either an existing proposal ID or explicit new-proposal data; price may be unknown and delivery never means contracted revenue.
- Location capture requires a source. Original GPS fixes are immutable; corrections append actor, time, reason, and new point.
- Photo metadata requires stable ID, owner subject, visit if applicable, byte size, MIME type, SHA-256, capture time, and upload state.
- Unknown and null are distinct; server validation must not silently coerce omitted values.

### H-04 — Private photo lifecycle is not production-safe yet

**Verified evidence**

- Provider selection and cost/access audit remain open.
- The draft defines intent/finalize endpoints but not key binding, signed headers, checksum algorithm, MIME sniffing, EXIF policy, malware/decoder validation, orphan cleanup, or grant replay.
- Neon Object Storage is now available in the project's region and supports private buckets, branch-aware storage, scoped credentials, and presigned URLs. It has no CDN, uses credential-based network protection, and presigned URLs remain valid until expiry even if the issuer later loses project access.

**Required correction**

Use a **private** bucket in the new OPS Neon project as the default candidate, subject to a short isolated cost/compatibility spike. Do not use ENTRY buckets or the Brain project. The server holds branch-scoped storage credentials; the device receives an exact object-key, content-type, size-bound, short-lived upload grant only after metadata authorization. Use immutable keys such as `photos/<subject>/<photo-id>/<sha256>.<ext>`.

On finalize, verify object existence, exact key, size, signed metadata, and server-computed SHA-256. Decode and re-encode accepted image types, strip EXIF/GPS unless explicitly required, and reject invalid content. Mark the database row available only after validation. Expire intents, quarantine failures, and clean orphan objects through a reconciled job. Signed reads must be short lived and authorized on each request. This is a saga: metadata pending -> object uploaded -> validating -> available/rejected; it is not an ACID extension of the Postgres transaction.

### H-05 — Neon is not operationally ready

**Verified evidence**

- Both relevant branches are unprotected.
- The project uses the Free plan profile, six-hour history, no IP allowlist, and public connections are not blocked.
- There is no application role, no non-owner grant, and no tested pooled Vercel connection.
- Neon production guidance recommends a paid production plan, protected default root branch, suitable history/snapshots, restore testing, pooled serverless connections, retry testing, least privilege, and observability.

**Required correction**

For the dedicated project: protect production, select a paid plan before production data, define RPO/RTO and history/snapshots, rehearse restore, use a pooled endpoint for Vercel request traffic and a direct endpoint only for migrations/admin, create `ops_api` and `ops_migrator` roles with separate credentials, revoke default/public privileges, grant only required schemas/functions, rotate credentials, and monitor connection/latency/error/storage metrics. Production must never run as `neondb_owner`.

### H-06 — Native offline/security compatibility is not proven

**Verified evidence**

- Existing ENTRY mobile uses Expo `~54.0.33`, React Native `0.81.5`, Expo Router `~6.0.23`, SecureStore, and Supabase JS `2.97.0`.
- It has no `expo-sqlite` or `react-native-maps` dependency, so it cannot certify OPS offline/maps behavior.
- Latest Expo SQLite documentation supports SQLCipher through `useSQLCipher`, but it is opt-in and requires a native build; default SQLite is not encrypted.
- SecureStore and SQLite/database backup exclusions require platform-specific configuration.

**Required correction**

Use a separate OPS application ID, EAS project, schemes, keys, and channels. In a disposable spike, pin one Expo SDK and prove SQLCipher, SecureStore, FileSystem documents, foreground location, camera/picker, native maps, process-kill recovery, and release builds on Android and iOS.

For V1, use one encrypted database file per `(environment, auth project, user id)`. Generate a random SQLCipher key and wrap it in SecureStore. Close/lock the database on logout, retain pending data encrypted for the same user, and never open another user's file after account switch. Exclude database and photo queue files from cloud/OS backup unless an approved encrypted recovery design exists. Define retention and secure deletion. Session tokens stay in SecureStore and never enter SQLite.

### H-07 — Cross-system atomicity must be explicitly forbidden

The API server will reach Supabase, Neon, and object storage. There is no distributed transaction across them. Freeze this boundary:

- ENTRY commands mutate Supabase only and use existing transactional RPCs/services.
- Missions/commercial commands mutate Neon only; their events, receipts, and change rows commit in the same Postgres transaction.
- Photo bytes use the documented saga and never make a visit transaction wait on object storage.
- No V1 command may claim atomic success across Supabase and Neon. A future cross-system workflow requires a durable outbox, explicit intermediate states, idempotent consumers, and compensation rules.

### H-08 — Supabase security warnings require reachable-surface triage

**Verified evidence**

The live security advisor completed successfully with no critical findings and five warning classes:

- 45 `SECURITY DEFINER` functions executable by anonymous/public roles.
- 304 `SECURITY DEFINER` functions executable by authenticated users.
- leaked-password protection disabled.
- two extensions in `public`.
- two functions with mutable search paths.

These counts are not proof that an exploit exists; they are proof that the callable surface is broad and unreviewed. Before adding a general bearer API, enumerate every function reachable by its publishable key/user token, revoke `PUBLIC`/`anon` by default, grant only required authenticated functions, validate explicit search paths, and add adversarial cross-object tests. The API must not become a service-role proxy that makes these controls irrelevant.

## Recommended target architecture

```text
OPS native app
  |-- Supabase Auth (publishable key; SecureStore; local sign-out)
  |-- Bearer HTTPS --> Console /api/ops/v1
                         |-- request-scoped Supabase user client
                         |     |-- current Console/OPS authorization
                         |     `-- allowlisted ENTRY services/RPCs
                         |-- pooled least-privilege connection
                         |     `-- dedicated Minerva OPS Commercial Neon
                         `-- short-lived exact-key grants
                               `-- private OPS object bucket

Minerva Core Brain
  `-- may reference authorized summaries/source IDs only; no raw OPS CRM rows,
      photos, contacts, or operational event store
```

The Console API is a backend-for-frontend boundary, not a generic SQL gateway. The device receives no service-role, Neon, owner, or object-store credential. ChatGPT receives separate scoped tools backed by the same authorization and DTO layer, never a raw owner connection.

## Minimum contract freeze before implementation

The following artifacts must exist and pass independent review:

1. OpenAPI 3.1 for all reads, commands, errors, receipts, cursor/change pages, and photo phases.
2. Full L01-L17 action/RPC parity matrix with authorization and side effects.
3. OPS permission matrix and current-session revocation contract.
4. Versioned Neon migrations from empty database, plus roles/grants and synthetic seed fixtures.
5. Provisional-discovery and promotion schema; no fabricated lead names.
6. Transaction boundaries, per-aggregate revisions, RFC 8785 idempotency, and permanent operation uniqueness.
7. Sequence/watermark sync protocol, resnapshot response, tombstone/retention policy, and permission-scope invalidation.
8. SQLCipher/account-isolation/backup/retention threat model.
9. Private photo saga and object validation contract.
10. Distinct dev/preview/prod Supabase, Neon, storage, Vercel, EAS, Maps, and push identifiers/credentials.

## Corrective action plan and gates

### Gate A — Authority and reproducibility

- Create the dedicated OPS Neon project and migration repository.
- Reconstruct commercial DDL and detach Brain memory foreign keys.
- Reconstruct the complete ENTRY migration baseline.
- Provision synthetic, isolated Supabase/Neon/storage environments.
- Define and test backup/restore and data-import reconciliation.

**Exit:** clean database builds are deterministic; production remains untouched; no Brain raw data dependency exists.

### Gate B — API and authorization

- Freeze OpenAPI, permission matrix, request-bound bearer DAL, session revocation, typed adapters, rate limits, and audit fields.
- Complete L01-L17 action-level parity.
- Prove wrong token/project/role/session/object/environment failures.

**Exit:** generated clients compile and contract/auth tests pass without production credentials.

### Gate C — Offline and photos

- Freeze sync sequencing/resnapshot/idempotency/conflict rules.
- Prove SQLCipher and per-account isolation on real Android/iOS builds.
- Freeze the private photo saga, verification, cleanup, retention, and cost envelope.

**Exit:** airplane-mode, crash, replay, interrupted upload, account-switch, revoked-session, and stale-revision scenarios pass in isolated environments.

### Gate D — certification and release readiness

- Establish API/sync SLOs, metrics, redaction, alerting, and incident/restore runbooks.
- Run existing PWA/ENTRY regression suites and OPS-specific contract suites.
- Certify real devices, EAS channels, Maps keys/coverage, and actual ChatGPT scoped reads/writes/denials.

**Exit:** independent reviewer may issue a new GO/NO-GO. Passing this review does not itself authorize production or merge.

## Evidence classification

### Verified

- GitHub PR state, head/base commits, nine-file docs-only diff, and successful PR checks.
- Full PR documentation and both prototypes read; Git blob IDs match the documented prototype references.
- Current Next.js 16.4.5 Route Handler, Proxy, and authentication guidance read from the installed package.
- Current Console Proxy, Supabase cookie auth, Field action/RPC/table usage, preview boundary, and local Console sign-out inspected.
- Live Supabase project status, migration range/count, selected RLS/function ACLs, and security advisor output inspected read-only.
- Live Neon project/branch settings and catalog/constraint/grant/FK/count metadata inspected read-only; no row PII exported.
- Current ENTRY native repository `main` at `f3840755daad054180e66fff7af79f2653981efc` inspected for SDK, EAS, environment guard, session storage, access revalidation, and sign-out.
- Vercel project environment metadata inspected without decrypting values.
- Current official Supabase, Neon, Expo, and Google Maps documentation reviewed.

### Inferences

- The current commercial development data is not safe to treat as production authority because provenance and intent are not recorded. The missing proof, not the row content, drives this conclusion.
- Under-specified cursor/idempotency/photo behavior creates duplicate/loss/privacy risk. No incident was observed; these are design consequences of absent invariants.
- A dedicated OPS Neon project is the lowest-risk technical resolution of the Brain charter conflict. Formally changing the Brain charter is possible but is not recommended.

### Unknown

- Decrypted Vercel environment values and external EAS development/preview secret values.
- Current Supabase JWT signing algorithm, token lifetime, MFA policy, and leaked-password-policy remediation plan.
- Provenance, consent/classification, and business validity of the 255 commercial leads.
- Required RPO/RTO, maximum offline duration, local-data retention period, and expected photo volume.
- Final Maps SDK/Expo compatibility and field coverage in Honduras.
- Final Neon Object Storage cost at expected volume and whether its current S3 subset satisfies every validation requirement.

These unknowns do not require founder intervention for ordinary technical choices. The corrective defaults above allow engineering to resolve them with bounded evidence. Only a material product-scope, spend, legal/privacy, or production-release decision should be escalated.

## Verification record

- `gh pr checks 353`: all required CI/Vercel checks reported successful; the public-advisory smoke job was intentionally skipped.
- `npm run brain:check-relations`: passed, 52 entry IDs and 108 references.
- `npm run brain:guardrails`: passed on normalized Git-blob/LF content and in GitHub CI. A Windows CRLF checkout makes local `LOOP_STATE.md --check` report a byte-level false mismatch.
- Full `npm test`: 828 tests, 781 passed, 47 failed on both PR head and base `master`; therefore no failure delta is attributable to this nine-file documentation PR. This is not a claim that the repository baseline is green.
- `npx ajv` draft 2020-12 plus `ajv-formats`: `record-visit.example.json` validates against the checked-in schema.
- `git diff --check origin/master...HEAD`: two trailing-whitespace findings at `content/brain/projects/minerva-ops-native-v1.md:91` and `content/brain/projects/minerva-ops/02-data-api-sync.md:26`.
- No production mutation, migration, deployment, branch promotion, PR merge, Supabase write, Neon write, Vercel write, or EAS action was performed.

## External references used

- [Next.js 16 Route Handlers and Proxy](https://nextjs.org/docs/app/getting-started/route-handlers)
- [Supabase JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys)
- [Supabase user sessions](https://supabase.com/docs/guides/auth/sessions)
- [Supabase JavaScript sign-out scopes](https://supabase.com/docs/reference/javascript/auth-signout)
- [Supabase bearer authorization context](https://supabase.com/docs/guides/functions/auth-legacy-jwt)
- [Neon production checklist](https://neon.com/docs/get-started/production-checklist)
- [Neon protected branches](https://neon.com/docs/guides/protected-branches)
- [Neon connection pooling](https://neon.com/docs/connect/connection-pooling)
- [Neon Object Storage](https://neon.com/docs/storage/overview)
- [Expo SQLite / SQLCipher](https://docs.expo.dev/versions/latest/sdk/sqlite/)
- [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/)
- [Google Maps Platform pricing](https://developers.google.com/maps/billing-and-pricing/pricing)

## Scope assessment

PR #353 stays inside documentation paths and performs no runtime or infrastructure mutation. The review branch adds this report only. The reviewed proposal itself respects the instruction not to implement, but its preferred commercial authority is incompatible with the current Brain boundary until corrected as described above.

## Merge recommendation

**Hold PR #353 and request changes.** It may continue as a discovery draft, but it must not be merged or cited as a frozen architecture until at least C-01 through C-05 and H-01 through H-04 are incorporated into the architecture package with machine-readable contracts. No production or implementation work is authorized.
