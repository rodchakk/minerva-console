# MINERVA-OPS-ARCH-001 resolution matrix

Legend:

- **Specified** — corrective contract is explicit and locally document-tested.
- **Partial** — design/evidence advanced, but an external or isolated proof remains.
- **Open** — required evidence is absent.
- **Closed** would require independent acceptance; no item is self-certified closed.

| Finding | Severity | OPS-ARCH-002 disposition | Evidence in this package | Status / remaining gate |
| --- | --- | --- | --- | --- |
| C-01 Commercial authority coupled to Brain | Critical | Dedicated OPS authority; opaque references; no cross-database FK; current Brain data is reconciliation input only. | ADR-001; migration provenance catalog/dependency inventory. | **Partial** — dedicated authority/baseline not created; original provenance unavailable. |
| C-02 Unsafe/shared write-test topology | Critical | Credential-free contract tests; loopback synthetic lab; fail-closed credential firewall; explicit CLI remote intent. | ADR-002; topology/cost contract. | **Partial** — local/hosted isolated integration lab not run; full ENTRY reconstruction open. |
| C-03 API/auth boundary incompatible with native | Critical | Exact bearer-only `/api/ops/v1`, request-scoped user identity, current object checks, JSON failures, default deny. | ADR-003; authorization contract; OpenAPI security/errors. | **Specified** — isolated revoked-session/RPC/grant tests remain. |
| C-04 Lead-only model cannot represent discovery | Critical | Provisional immutable subject, V03 fact capture without mandatory outcome/GPS, discriminated `subjectRef`, explicit atomic target completion, explicit promotion, typed brief workflow and factual correction history. | ADR-004; OpenAPI command/read schemas; positive and rejection fixtures. | **Specified** — database/UX validation remains; prototype and old draft remain unchanged pending review. |
| C-05 Sync can skip late commits / weak idempotency | Critical | Serialized authority lock; receipt re-read before mutable preconditions; fixed materialized snapshot/HWM; scope-bound checkpoints; revision-boundary pages; decimal-string revisions; permanent JCS operation identity. | ADR-005; sync protocol; deterministic concurrency/checkpoint/hash tests. | **Partial** — PostgreSQL concurrent integration and device resnapshot proof remain. |
| H-01 Authorization/role widening risk | High | Current verified owner class only, per-operation eligibility, all proposed new roles denied. | Authorization principal/permission matrices. | **Specified** — exact current access RPC and revocation behavior need lab proof. |
| H-02 Feature parity too coarse | High | L01–L17 inputs, guards, effects, errors, audit and test/extraction work inventoried. | Action parity matrix. | **Specified** — service implementation/API tests deliberately not done. |
| H-03 Contract omits factual/concurrency rules | High | V03 technology/receptivity/housing provenance, multi-achievements, optional next action, no-coordinate location states, conditional proposal evidence, explicit target/mission revisions, typed projections and versioned briefs. | ADR-004; command/read union, fixtures and round-trip tests. | **Specified** — independent review required. |
| H-04 Photo storage/security incomplete | High | Private single-object saga, hash/type/size verification, EXIF policy, cleanup and short reads. | ADR-007; storage contract; OpenAPI photo paths. | **Partial** — provider spike and adversarial file tests open. |
| H-05 Schema provenance absent | High | Exact repository/ledger/catalog counts and fingerprints; limits stated; bounded reconstruction plan. | Migration provenance. | **Open** for original history — catalog reconstruction is possible but not equivalent. |
| H-06 Offline local security unproved | High | SQLCipher/key/namespace/backup/logout/outbox contract. | ADR-008; offline security contract. | **Open** — physical iOS/Android proof required. |
| H-07 Cross-system consistency ambiguous | High | ENTRY-only vs OPS-only mutations; opaque references; idempotent convergence; no distributed atomicity. | ADR-009; API operation separation. | **Specified** — saga integration tests remain. |
| H-08 Security-definer/action extraction risk | High | Typed request-scoped services; no Server Action invocation; exact grant triage required. | ADR-006; parity mismatches. | **Open** — reachable functions/grants not tested in isolation. |
| M-01 Maps compatibility/cost unspecified | Medium | Native display only; no paid data APIs; restricted per-platform/env keys; current pricing evidence. | ADR-010; maps boundary. | **Partial** — coverage/device/key test and billing approval remain. |
| M-02 Reliability/recovery unspecified | Medium | Proposed SLO, RPO/RTO, retention and restore drill acceptance criteria. | ADR-010; reliability gates. | **Open** — selected plan and restore drill absent. |
| M-03 Existing suite failures obscure proof | Medium | Separate hermetic OPS contract test target; legacy failures may not be hidden. | Validator and report test ledger. | **Partial** — API/integration suite not implemented; legacy baseline remains separate. |
| L-01 Documentation whitespace | Low | New package is checked with `git diff --check`; no old file altered. | Test/report command output. | **Specified** — independent review verifies. |

## Remaining blockers and bounded owners

| Blocker | Required follow-on | Required evidence |
| --- | --- | --- |
| Original ENTRY/commercial migrations cannot be reconstructed from owned sources | Migration baseline recovery work package | New reconstruction manifest, deterministic zero-to-schema builds, catalog diff; label reconstructed provenance |
| No isolated database/auth/storage execution | `OPS-LAB-001` after architecture review | Credential firewall, synthetic migrations, concurrent PostgreSQL tests, RLS/grant/security-definer tests, storage saga tests |
| No physical-device evidence | Native security/device package | iOS + Android SQLCipher/WAL/backup/logout/resnapshot/photo/maps tests on physical devices |
| Production durability/cost not selected | Budget/reliability decision after measured lab | Workload cost model, plan limits, PITR/object restore drill meeting RPO/RTO |
| Corrective package is self-authored | `OPS-ARCH-003` independent review | Evidence-backed closure matrix and explicit bounded GO/NO-GO |

## Verdict

**NO-GO for product implementation.** Five critical findings now have concrete
corrective contracts, but C-01, C-02 and C-05 still lack environment-level proof;
H-05/H-06/H-08 and M-02 retain explicit blockers. The package is ready to be
reviewed independently and can define a later synthetic lab, not bypass it.
