# Migration provenance and reproducible baseline

Evidence was gathered read-only. No migration, branch mutation, provider setting
change or hosted write was performed.

## 1. ENTRY / Supabase evidence

### Verified repository state

- Path: `supabase/migrations/`
- Files: **130**
- First filename: `20260502123000_create_community_facilities_bulk_v1.sql`
- Last filename: `20261122003000_fix_facility_upsert_ambiguous_id.sql`
- Local Supabase config: neither `supabase/config.toml` nor
  `supabase/config.jsonc` exists at the pinned base.
- No commercial schema DDL was found in the repository.

### Verified hosted migration ledger

Read-only Supabase project: `ytzvislhvrcdtkbtpbmu` (ENTRY).

| Comparison | Count |
| --- | ---: |
| Hosted ledger entries | 432 |
| Exact repository version + name matches | 49 |
| Name matches, any version | 124 |
| Name matches with a different version/timestamp | 75 |
| Repository names absent from hosted ledger | 6 |
| Hosted names absent from repository | 307 |
| Hosted versions absent from repository | 383 |
| Repository versions absent from hosted ledger | 81 |

The six repository migration names absent from the hosted ledger are:

1. `manual_update_get_community_onboarding_progress_v1_staff`
2. `fix_complete_resident_activation_auth_type`
3. `guard_disabled_community_features`
4. `guard_disabled_messages_by_community_setting`
5. `outrider_v2_establishments_contacts_guards`
6. `sa_toggle_house_resident_sync`

Owner-wide GitHub code search and a local `D:\Dev` search did not recover SQL for
the missing hosted migrations. Some hosted names exist in local lab logs/baselines,
but logs are not source DDL and do not establish order or data transformations.

### Conclusion

Original ENTRY migration provenance is **not recovered**. The hosted ledger proves
that an operation name/version was recorded, not its exact SQL. The repository
cannot currently reconstruct the hosted project from zero. This blocks a claim of
full ENTRY parity, but does not block a deliberately smaller synthetic contract
schema if it is labeled as such.

## 2. Commercial / Neon evidence

Read-only project metadata:

- Project: `sparkling-wave-05144956` (`Minerva Core Brain`), PostgreSQL 18,
  `aws-us-east-1`, created via Console, `free_v3`.
- Production branch: `br-ancient-firefly-ahq7q6hp`, unprotected.
- Development branch: `br-holy-butterfly-ahjrz95y`, parent production, created
  2026-11-20 via Console, unprotected.
- Restore window observed: 6 hours; public connectivity; no IP allow list.

Commercial catalog inventory:

| Object class | Count |
| --- | ---: |
| Base tables | 7 |
| Views | 9 |
| Columns | 167 |
| Constraints | 74 |
| Indexes | 13 |
| Functions | 1 |
| Non-internal triggers | 0 |

Deterministic catalog inventory SHA-256:
`b33dfb4db2692135d74d46f7975eed1e790a02f5cfdb41a55af0d2ac5804137f`.

Only `memory.schema_migrations` exists; no commercial migration ledger was found.
The commercial views `v_dossier`, `v_history` and `v_inbox_backlog` read
`memory.inbox`; foreign keys from activities, contacts, lead sources and reference
documents cross into `memory`. The function
`commercial.buscar(text, integer)` is a stable invoker and calls `memory.fold`.
RLS was not enabled on the observed commercial base tables; access was owner-only
at the inspected catalog level.

PostgreSQL catalogs do not preserve original DDL creation timestamps, statement
order, data migrations or authorship. The hash is a current-state fingerprint, not
historical provenance.

### Conclusion

Original commercial migration provenance is **not recovered**. The catalog can
support an explicitly reconstructed baseline and reconciliation plan, but it may
not be labeled the original migration history. The current Brain database is not a
candidate OPS authority under ADR-001.

## 3. Bounded baseline recovery plan

This is the required follow-on package; it is not executed here.

1. Freeze redacted catalogs and migration ledgers as evidence artifacts, including
   query text, retrieval time, provider identifiers and SHA-256 hashes.
2. Define a new dedicated OPS schema from the accepted domain/OpenAPI contracts,
   not by copying `memory` dependencies.
3. Write an idempotent baseline migration `0001` plus forward-only migrations in a
   new owned directory. Mark its provenance `catalog-reconstruction` with the
   source catalog hash above.
4. Create a reconciliation manifest for each source table/column: source reference,
   transform, target, null/enum policy, row count and checksum. No raw Brain foreign
   keys cross the boundary.
5. For ENTRY, choose one of two separately reviewed scopes:
   - full reconstruction from hosted catalog plus recovered function definitions,
     grants, RLS, storage/auth metadata and data transforms; or
   - a minimal synthetic contract schema containing only L01–L17 dependencies,
     clearly unable to certify full ENTRY reconstruction.
6. Pin CLI/container versions and create local config. Add a credential firewall
   that allows loopback/test project identifiers only.
7. Apply from zero twice, compare deterministic schema dumps, run contract tests,
   then destroy the local/ephemeral data.
8. Independent review must reconcile the baseline against read-only source catalogs
   before any real data import proposal.

## 4. Reproduction commands used

The exact provider calls contain credentials/session context and are intentionally
not stored. The non-secret local evidence pattern was:

```powershell
git rev-parse HEAD
rg --files supabase/migrations
rg -n --glob '*.sql' 'commercial|source_identity|v_pipeline' .
gh search code 'source_identity owner:rodchakk'
```

Provider tools were limited to list/read-only project, branch, migration and catalog
operations. No SQL mutation was issued.

## 5. Source currency notes

- Supabase CLI v3 changed remote/local defaults; later scripts must use explicit
  intent and current configuration format:
  <https://supabase.com/changelog.md>.
- Current Supabase session semantics and supported SDK behavior must be rechecked at
  lab time: <https://supabase.com/docs/guides/auth/sessions>.
- Neon branching, restore and pricing assumptions must be revalidated before
  provisioning: <https://neon.com/docs/introduction/branching> and
  <https://neon.com/pricing>.
