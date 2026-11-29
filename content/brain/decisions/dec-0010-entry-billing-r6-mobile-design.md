# DEC-0010 — ENTRY Billing R6 mobile design approval

- Status: approved for visual design only
- Date: 2026-11-29
- Scope: resident and collector mobile interfaces

## Decision

The mobile resident and collector prototypes are approved as the design references for the subsequent implementation mission. Preserve ENTRY's visual language and keep the workflows simple. No approval to deploy or enable financial functionality in production is implied.

The resident flow uses amount, date and image evidence for transfer reporting. The collector has at most three tabs (Inicio, Mi jornada, Perfil), supports cash and transfer reporting, searches units by unit name or primary resident, treats linked units as informational, and keeps jornada reporting separate from its home screen. Explicitly identify units with no outstanding balance. Advance-payment accounting requires backend validation. Jornadas are independent; a pending prior reconciliation does not prevent a new jornada. Administrative receipt and reconciliation remain separate from collector closure. The final close screen is compact.

## Preserved references

The exact approved HTML files and full product decision are stored together in the private handoff package `ENTRY-BILLING-R6-DISENOS-APROBADOS.zip` (2026-11-29).

- `ENTRY-R6-residente-movil-pulido.html`: SHA-256 `8fd1fb388251128d7dedc3493a2f4db5e4f95c2d569774f241492afc175d807b`
- `ENTRY-R6-cobrador-movil-final-pulido.html`: SHA-256 `7419afbfdee58689254a561ba1eb63efa235b3d3c0895a2001cf6ad64a65de2a`

These are synthetic design prototypes, not production code or financial certification evidence. R5 remains preserved; R4, real authentication, authorization, ledger integrity, advance payments, custody and reconciliation must be validated before production. Other Billing interfaces remain outside this approval.
