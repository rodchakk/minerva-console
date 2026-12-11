# Storage, offline security, infrastructure and cost boundaries

No service was provisioned and no purchase was made. Prices and allowances are
planning evidence only and must be rechecked immediately before any approval.

## 1. Private photo saga

V1 accepts JPEG/HEIC/PNG images only, maximum 12 MiB before server processing.
Video, arbitrary files and public buckets are out of scope.

1. `POST /photos/intents` writes an authorized metadata intent and returns one
   short-lived, single-object upload capability. The object key is server-selected,
   opaque and namespaced by environment/actor/intent; a client filename is metadata
   only.
2. The client uploads bytes directly to the private provider. The capability allows
   one object, constrained content length/type, and expires within 10 minutes.
3. `POST /photos/{intentId}/finalize` verifies provider object identity, stored byte
   count, SHA-256, declared type, detected magic bytes and actor/subject scope.
4. The server strips EXIF (including GPS/device identity) into a derived display
   object or rejects the file if safe derivation cannot be proved. Domain location
   is captured explicitly in the command; EXIF is never an authority.
5. Only finalized metadata enters sync. Reads use a short (<= 5 minute), object-
   scoped signed capability after current authorization.
6. A cleanup worker deletes unfinalized objects/intents after 24 hours and derived
   orphans after reconciliation. Deletion is idempotent and audited.

Metadata and bytes are a saga. If upload succeeds but finalize fails, the object is
not visible and is cleaned. If metadata deletion commits but byte deletion fails,
the inaccessible object is retried. No cross-service atomicity is claimed.

## 2. Provider comparison

| Candidate | Isolation/capabilities | Cost evidence at 2026-12-10 | Disposition |
| --- | --- | --- | --- |
| Neon PostgreSQL + Neon Object Storage in a dedicated OPS project | Same project/branch lifecycle; S3-compatible subset; storage separated from compute; available in `aws-us-east-1`. API still mediates every capability. | Free: 100 CU-hours/project, 1 GB DB, 5 GB egress, 5 GB object storage. Launch: $0.106/CU-hour, $0.35/GB-month DB, 500 GB egress included, object storage $0.023/GB-month. | Preferred **lab candidate** if a dedicated free entitlement is approved. Production requires restore/SLA/cost review. Not provisioned. |
| Dedicated Supabase project (Postgres/Auth/Storage) | Mature private buckets and auth integration; dedicated project avoids ENTRY coupling. Branching and production backups depend on paid plan. | Free: $0, two active projects/org, 500 MB DB, 5 GB egress, 1 GB storage; may pause after inactivity. Pro: from $25/month, included project allowance, 8 GB DB, 250 GB egress, 100 GB file storage; additional project compute from about $10/month. | Alternative lab/production candidate. Must not reuse ENTRY project or keys. Not provisioned. |
| Existing Brain Neon project or ENTRY Supabase project | Fails authority/credential isolation and couples restore/access domains. | Apparent marginal cost may be zero but externalizes unacceptable risk. | Rejected. |

Sources: <https://neon.com/pricing>,
<https://neon.com/docs/guides/object-storage>,
<https://supabase.com/pricing>, and
<https://supabase.com/docs/guides/storage/security/access-control>.

The final provider choice follows a synthetic lab measuring upload signing,
server-side byte verification, cleanup, branching/restore and egress. A free-tier
spike is not production durability evidence.

## 3. Local encrypted store contract

- SQLCipher-compatible database with an independent random key held by iOS
  Keychain/Android Keystore; no key in JavaScript storage, logs or backups.
- Database namespace and key binding: `(environment, authProject, userId)`.
- Encrypted WAL/journal/temp behavior must be demonstrated; plaintext crash files
  or search indexes are prohibited.
- Photo cache is separately encrypted or stored with platform complete file
  protection and excluded from OS/cloud backup.
- Background screenshots/app switcher and exported diagnostics redact commercial
  content, coordinates, credentials and photo bytes.
- Logout locks the namespace and clears memory/cache capabilities. Pending outbox
  data remains encrypted for only the same account; explicit destructive purge
  requires confirmation and produces a local audit event.
- Mobile database, outbox and photo cache are never included in device backup.

These are design requirements. SQLCipher library/native compatibility, key loss,
biometric changes, OS restore, rooted/jailbroken posture, background upload and file
protection remain **unknown until physical Android and iOS tests**.

## 4. Environment topology and secrets

| Environment | Data | Network credentials | Purpose |
| --- | --- | --- | --- |
| Contract test | Synthetic in-memory fixtures only | None | OpenAPI/schema/concurrency model |
| Local lab | Synthetic PostgreSQL/Auth/Storage | Loopback-only; generated throwaway secrets | Migrations, RLS/grants, concurrent sync, storage saga |
| Hosted isolated lab (optional approval) | Synthetic only | Dedicated project; never Console Production/Preview values | Provider-specific integration/device spike |
| Preview | Synthetic/seeded dedicated OPS authority | Preview-scoped secrets only | Later acceptance; no production data |
| Production | Real OPS data | Production Secret values only | Not authorized by this mission |

Vercel variables are separately scoped to Development, Preview and Production.
Production credentials use Secret type and must not be inherited by local/preview
jobs. Reference: <https://vercel.com/docs/environment-variables>.

The lab bootstrap fails if a host is non-loopback unless an explicit isolated-lab
allowlist is committed and reviewed. It prints only provider/project fingerprints,
never secret values. Logs and artifacts are scanned for known project references
and JWT/service-key patterns.

## 5. Maps boundary

V1 uses the native mobile Maps SDK to render explicitly captured coordinates and
offline-friendly cached domain data. It does not call Places, Routes, Address
Validation or geocoding APIs. Platform keys are separate by environment and
restricted to the precise iOS bundle/Android package, signing certificate and Maps
SDK API.

Google currently lists mobile Maps SDK usage as an unlimited/no-charge SKU, but a
billing-enabled account and restricted key are still required. This is not
authorization to create billing or keys. Recheck pricing and coverage before the
device lab: <https://developers.google.com/maps/billing-and-pricing/pricing> and
<https://developers.google.com/maps/api-security-best-practices>.

## 6. Reliability and restore gates

The proposed SLO/RPO/RTO values are in ADR-010. Before production approval the
selected plan must demonstrate:

- point-in-time/backup coverage sufficient for commercial RPO <= 15 minutes;
- a documented restore into a new isolated target with RTO <= 4 hours;
- restored catalog/data checksums and replay-safe external saga reconciliation;
- change/tombstone retention >= 45 days independent of provider PITR;
- object version/deletion recovery appropriate to the photo policy; and
- quarterly restore drills with evidence retained outside the affected authority.

Observed free plans do not meet those production claims by themselves: the current
Neon free project showed a six-hour restore window, and Supabase Free backup/pause
behavior is not a production durability commitment.

## 7. Cost ceiling proposal (not approved spend)

The no-cost path is local contract/PostgreSQL testing first, then an existing free
entitlement only if isolation can be proved without touching ENTRY or Brain.

For planning, the initial hosted production envelope should be presented for budget
approval as three separately metered items: database/compute + object bytes/egress +
hosting/observability. Current public list prices imply a floor around a $20/month
Vercel Pro seat plus either Supabase Pro from $25/month or usage-based Neon Launch,
before backup/PITR, logs and traffic. A workload worksheet—not a flat guess—must
model active compute hours, database size, photo storage, upload/read egress and
restore retention. No contract or purchase is part of OPS-ARCH-002.
