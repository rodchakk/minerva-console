# Decision — ENTRY New QR / Refinamiento 01

## Identity

- **ID:** DEC-0010
- **Decision status:** approved (visual design only)
- **Date:** 2026-12-05 (Honduras)
- **Related:** PRJ-0001 (ENTRY)
- **Evidence:** Operator-provided approval of the phone-displayed PNG; inspected exported design configuration; operator-provided Codex progress reports; earlier read-only review of the mobile share component.
- **Native implementation:** interrupted / pending completion and certification.
- **QR production release:** not authorized yet.

## Approved outcome and rationale

ENTRY shared credentials are a public-facing product touchpoint. After iterative design exploration, a reusable local Credential Design Lab V1/V2 and a final phone-based comparison, the operator explicitly selected **ENTRY New QR — Refinamiento 01** on 2026-12-05. It supersedes the earlier **Entry New Qr** visual reference. The refinement eliminates the inexpensive/template-like impression through typography hierarchy, compact spacing, consistent icons and fewer separators, not through additional decoration. The design is closed aesthetically; do not reinterpret it or introduce other proposals.

The canonical visual pattern is the approved PNG, supported by the JSON and reproducible HTML. All examples contain synthetic data only; the QR and PIN examples are NOT production credentials.

## Artifact preservation

Exact source files are archived in the private ChatGPT Library folder [Minerva Brain / ENTRY New QR - Refinamiento 01](https://chatgpt.com/library/d/6b13cf20267c8191b810b187fc99e9f8). They are not embedded in this Git record. Obtain these files before native comparison.

| File | Role | SHA-256 |
| --- | --- | --- |
| ENTRY-New-QR-Refinamiento-01.png | Approved 1047 × 2019 visual pattern | 8aa0e13807ecd73f162fa85b00cba9fd71b6585651eea6ce1f749b30c44ed1b7 |
| ENTRY-New-QR-Refinamiento-01.json | Exported design parameters | 1c11668ec29a8204886105ab1c8628bcd7e23090adb2dba2529c49d564310fc8 |
| ENTRY-New-QR-Refinado-mobile.html | Reproducible phone reference | 94f5b35c49f496209b7027fd3a7de5baa6b66bb64958b71ace3f0a8812a4836c |

## Visual contract

- Official transparent logo: assets/images/entry-logo-horizontal-transparent4.png; never redraw or distort.
- Blurple #5539CC, dark lower surface #080A21, green PIN #12D18E. No gradient, glow, excess decoration or shadows.
- JSON: width 349, QR 84%, QR padding 24, header height 148, QR coverage 46%, name size 23 / weight 650 / white, pass type size 12 / weight 550 / #D9D3F7; PIN size 36 / weight 750; information values size 12 / weight 650; no individual information separators; instructions icons 19 and text weight 550; footer opacity 60%, instructions-to-footer gap 20.
- Keep the large QR straddling the purple/dark boundary. Preserve four-module quiet zone (adjust to actual token density); never interfere with QR modules.
- Information in a flexible horizontal arrangement; adapt to long content, differing pass types and optional fields. One discreet separator before instructions.
- Exact instructions: “Presenta tu credencial.” / “Espera la confirmación.” / “Sigue las indicaciones.” Icons: badge-check, clock, shield. Footer: “Powered by Minerva Technologies”.
- JSON selects Manrope; the approved HTML/PNG used a system fallback when Manrope was unavailable. Do not assume exact visual equivalence. Compare actual metrics, spacing, weights and proportions to the PNG; PNG takes priority for appearance and security takes priority for operation.

## Design Lab as a reusable internal asset

Operator-provided Codex reports: V1/V2 local lab in Minerva Console worktree, branch codex/entry-credential-design-lab-v1, path labs/entry-credential-design-lab, local URL http://127.0.0.1:4173. Web renderer: HTML/CSS, qrcode.react, html-to-image; no Supabase, auth, production or external service. Synthetic QR content only. V2 supports editable positioning, typography (ENTRY original, Inter, Manrope, DM Sans, Outfit, Plus Jakarta Sans, Roboto), instructions, JSON import/export, PNG 3×, comparison, saved designs, undo/redo. Codex reported successful build and tests, not independently reproduced here. Preserve the lab and commit local uncommitted work separately; do not deploy it. Reusable design-engine/Minerva Studio possibilities are exploratory, not approved product development.

## Native implementation status and resume brief

Source repo rodchakk/node-bridge-foundation; actual component components/AccessCredentialShareCard.tsx uses react-native-qrcode-svg to encode payload.qrToken, and hooks/useShareCardAsImage.ts captures a PNG via react-native-view-shot and shares via expo-sharing with text fallback. utils/accessSharing.ts defines shareable types and data. Codex reported starting an isolated candidate from current origin/main (rather than old production checkout); five files edited, including utils/entryNewQrCredential.ts, components/AccessCredentialShareCard.tsx and app/_layout.tsx. Its work stopped when usage quota was exhausted. Do not restart or discard local modifications. Inspect the actual branch and diff on resume. Native implementation, on-device testing, and OTA compatibility remain unverified.

Resume mission: **ENTRY New QR — Resume & Final Refinement**. Continue original Native Implementation & Certification mission, substituting the three Refinamiento 01 artifacts for the old visual reference. Read the existing native candidate and lab renderer. Complete only presentation changes; use original assets, local licensed fonts as appropriate, and the existing sharing mechanism. Expo SDK 54, expo-font, expo-updates, runtime appVersion were reported by Codex; verify real runtime and font support rather than assuming OTA compatibility.

Seven modalities: visit, scheduled visit, delivery, event, group, temporary frequent access, permanent frequent access. SELF_ACCESS is not shareable. Verify long names, long community/destination strings, dates, start/expiry, actual permanent state, people/capacity, missing optional fields, PIN leading zeros. Preserve token and PIN for the same pass, no fake QR/PIN in production. No changes to generation/validation, auth, permissions, expiry/revocation, DB, RLS or Billing. No unrelated lifecycle PRs or lab changes.

Before release: render actual native PNGs (Android and iOS where available), compare to approved PNG, verify token decoding before and after native export and WhatsApp compression, quiet zone, no clipping/overlap, legibility on phones, all seven modalities, TypeScript/regressions, OTA/runtime compatibility and rollback. Clearly distinguish executed tests from unavailable device tests. Provide native PNG evidence, seven-mode report, risks and GO/NO-GO. Operator must approve the certified native candidate before QR production publication.

## Boundaries

Brain records knowledge only; no product runtime, secrets, resident data or database calls. The independently approved connection interruption and restricted account screen OTA is a separate workstream (ENTRY PR #71); it does not authorize QR publication.
