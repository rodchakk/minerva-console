# MINERVA OPS Native V1 architecture remediation

Status: corrective specification; **not an implementation approval**

Mission: `OPS-ARCH-002`

Base: PR #353 at `54f2598bf99e864d25359085cb6671a85753c221`

Evidence cut-off: 2026-12-10 (America/Guatemala)

This package develops the corrective architecture requested by
`04-architecture-review-response.md`. It does not change the approved prototype,
runtime code, existing draft contracts, production configuration, or any hosted
database. The earlier project documents remain historical inputs; this package is
the proposed replacement contract for an independent `OPS-ARCH-003` review.

## Evidence notation

- **Verified** — observed in the pinned repository, read-only provider metadata,
  official documentation, or a repeatable local test whose command is recorded.
- **Inferred** — a design conclusion grounded in verified evidence but not yet
  exercised in the intended runtime.
- **Unknown** — evidence is absent or requires a later isolated lab/device test.

No inference in this package is presented as deployed behavior.

## Package map

| Artifact | Purpose |
| --- | --- |
| `architecture-decisions.md` | Corrective decisions for C-01–C-05 and H-01–H-08 |
| `authorization-contract.md` | Bearer boundary, request-scoped identity, default-deny permissions |
| `migration-provenance.md` | Repository/live-catalog provenance and reproducible-baseline limits |
| `action-parity-matrix.md` | L01–L17 action-level Field parity and extraction requirements |
| `sync-protocol.md` | Commit ordering, snapshots, cursors, concurrency, idempotency |
| `storage-offline-infrastructure.md` | Private photo saga, SQLCipher boundaries, maps, SLOs and costs |
| `targeted-corrections.md` | Point-by-point resolution of the orchestrator review on PR #354 |
| `openapi/ops-v1.openapi.json` | Proposed OpenAPI 3.1 HTTP and command contract |
| `openapi/fixtures/` | Synthetic positive, replay and rejection fixtures |
| `tests/validate-contracts.mjs` | Hermetic document/contract and concurrency-model checks |
| `resolution-matrix.md` | Original finding disposition and remaining blockers |

## Decision

**NO-GO for product implementation.** The contracts are sufficiently developed
to request independent review and to scope a no-production-credentials lab, but
the gates in `resolution-matrix.md` remain open. In particular, original migration
provenance was not recovered, the isolated database lab has not been executed,
physical-device offline/security behavior is unproved, and `OPS-ARCH-003` has not
certified this package.

The bounded next state is **READY FOR OPS-ARCH-003 REVIEW** and, only after that
review accepts its scope, **eligible for a synthetic OPS-LAB-001**. Neither state
is a product implementation GO.
