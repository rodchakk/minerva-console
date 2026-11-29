# ENTRY Billing R5 — Independent Next.js Security Upgrade

Date: 2026-11-29

## Isolation and scope

- Worktree: `work/minerva-billing-r5-security`
- Branch: `codex/entry-billing-r5-security-upgrade`
- Base: R5 Minerva Console commit `7e16792`
- No merge was performed.
- The R5 ENTRY and Minerva Console worktrees were not modified.
- The credential-free R5 preview remained available on port 3025 throughout the work.
- Production, Docker, WSL and Windows storage were not touched.

## Dependency changes

| Package | Before | Candidate |
| --- | ---: | ---: |
| `next` | 16.4.1 | 16.4.6 |
| `eslint-config-next` | 16.4.1 | 16.4.6 |
| `react` / `react-dom` | 19.2.4 | 19.2.4, unchanged |
| `typescript-eslint` resolution | 8.59.1 | 8.74.0 |
| affected nested `minimatch` | 10.2.5 | 11.0.9 |
| affected nested `zod` | 4.4.2 | 4.6.7 |

Next.js 16.4.5 introduced the security fixes and 16.4.6 is the latest stable patch in the 16.4 line. The upgrade was intentionally limited to the stable patch and matching ESLint configuration. No canary package or forced major dependency update was used.

Official references:

- https://github.com/vercel/next.js/releases/tag/v16.4.5
- https://github.com/vercel/next.js/releases/tag/v16.4.6
- https://github.com/vercel/next.js/security/advisories
- https://nextjs.org/docs/app/guides/upgrading/version-16

## Vulnerability audit

Baseline `npm audit`:

- 9 total: 1 high, 8 moderate.
- Next.js 16.4.1 was directly affected by seven moderate advisories:
  - `GHSA-mfr8-8qww-v76h`
  - `GHSA-vc7v-qv4w-wrv8`
  - `GHSA-7qx7-33qx-rqx2`
  - `GHSA-f3mh-rxg3-f5g2`
  - `GHSA-pc58-hwjq-p385`
  - `GHSA-rhh4-g77r-r9qj`
  - `GHSA-vvgp-ww4w-46vf`
- Zod had high-severity `GHSA-mrhx-c7xc-m3w5` through the ESLint toolchain.
- Minimatch had moderate `GHSA-g3hv-75wg-m249` through TypeScript ESLint.

Candidate `npm audit`:

- 0 vulnerabilities: 0 critical, 0 high, 0 moderate, 0 low.
- The transitive corrections were obtained with non-forced, semver-compatible resolution updates. `npm audit fix --force` was not used.

## Node.js compatibility

- Next.js 16 requires Node.js 20.9 or newer.
- This repository deliberately requires `>=24.22.1 <25`.
- The Windows-global runtime is Node.js 24.16.0 and does not satisfy the repository contract; npm reports `EBADENGINE` when it is used.
- All final type checks, tests, lint and builds below used the isolated Node.js 24.22.1 binary bundled with the Codex runtime.
- No system Node installation was changed.

## Regression results

| Check | Result |
| --- | --- |
| Next route type generation | PASS |
| TypeScript `--noEmit` | PASS |
| Billing/Auth/Security focused selection | 16/16 PASS |
| R5 Billing-specific tests | 3/3 PASS |
| Full historical suite after test-parser repair | 698/745 PASS; 47 FAIL |
| ESLint | PASS with 15 pre-existing warnings and 0 errors |
| Next 16.4.6 Turbopack production build | PASS; 69 static pages generated |
| Next 16.4.6 Webpack production build | PASS; 69 static pages generated |
| `npm audit` | PASS; 0 vulnerabilities |

Turbopack reports one non-blocking trace warning: dynamic filesystem resolution in `features/brain/lib/markdown.ts` causes the whole project to be included in the server trace. This is unrelated to Billing or the security patch, but it should be scoped before production packaging to avoid an oversized deployment artifact.

## Corrections made while investigating tests

Two existing static defects were corrected without altering rendered styling or weakening assertions:

1. Fixed an invalid JavaScript regular expression in `tests/minerva-field-foundation.test.mjs`. The file now executes six tests instead of failing during parsing.
2. Escaped a JSX apostrophe in `app/(field)/field/indoor/page.tsx`. Browser-visible text is unchanged.

Before this correction the suite reported 693/740 pass and 47 fail. After it, the suite reports 698/745 pass and the same 47 fail. The newly executable Field file exposes one obsolete assertion rather than hiding the file behind a parser failure.

## Investigation of the 47 historical failures

The complete set reproduces on Node 24.22.1 with both Next 16.4.1 baseline evidence and the 16.4.6 candidate. No failure is new to the Next.js update.

### Structural conclusions

- Three tests invoke `git diff origin/master...HEAD`, but this checkout has no `origin/master` reference. These are test-environment failures, not application failures.
- One approved-style assertion still requires `#120539`; the current approved ENTRY surface uses the newer palette. The style was not changed.
- Five email-invitation tests use stale mocks or a source evaluator that cannot resolve the current password-policy import. Production TypeScript and both production builds pass.
- Multiple Field tests reference removed resident-only components such as `FieldResidentStatusAction`; the product now uses the role-aware `FieldUserStatusAction` and `EntryPushSignOutForm` boundaries.
- Seshat proof tests require a direct `.upload()` implementation even though the current code delegates to `attachPaymentProof` while preserving the same success-on-proof-failure behavior.
- The remaining failures assert old copy, icon names, exact source layout, old navigation labels, or previous registration/activation component structure. They should be rebaselined only after product owners confirm which historical contract remains authoritative.

### Failure inventory by test file

| Failures | Test file | Primary cause |
| ---: | --- | --- |
| 5 | `minerva-field-people.test.mjs` | Old copy/source assertions and resident-only role expectations |
| 5 | `entry-field-resident-email-invitation.test.mjs` | Stale mock argument/auth shapes and source-evaluator imports |
| 3 | `minerva-field-quick-resident-management.test.mjs` | Removed `FieldResidentStatusAction` and old detail copy |
| 3 | `entry-operations-outrider-visual.test.mjs` | Previous operations labels/badges and Outrider actions |
| 3 | `entry-operator-ux-cleanup.test.mjs` | Previous icon and form-label source structure |
| 2 | `seshat-web-mvp.test.mjs` | Direct-upload implementation regex; missing `origin/master` |
| 2 | `console-user-management-v1.test.mjs` | Brittle statement adjacency; missing `origin/master` |
| 2 | `entry-console-resident-access.test.mjs` | Previous prompt text and exact expression shape |
| 2 | `entry-registration-modes-cancellation.test.mjs` | Previous duplicate copy and unknown-total branch layout |
| 2 | `minerva-field-all-user-account-status.test.mjs` | Previous resident-only component/copy contract |
| 1 | `minerva-field-registration.test.mjs` | Previous registration-link copy |
| 1 | `minerva-field-registration-progress.test.mjs` | Previous registration-link copy |
| 1 | `minerva-field-foundation.test.mjs` | Expects direct `signOutAction`, now safe push-aware sign-out form |
| 1 | `minerva-field-final-onboarding.test.mjs` | Previous explanatory copy |
| 1 | `minerva-field-community-finder.test.mjs` | Exact old unavailable-state source text |
| 1 | `minerva-field-all-users-search.test.mjs` | Old resident-only non-resident detail contract |
| 1 | `entry-resident-registration-unit-references.test.mjs` | Exact old RPC/select source shape |
| 1 | `minerva-control-center-foundation.test.mjs` | Previous dashboard component name |
| 1 | `entry-resident-unassigned-destination.test.mjs` | Exact old SQL revoke statement formatting |
| 1 | `minerva-field-resident-profile-edit.test.mjs` | Previous resident profile component placement |
| 1 | `entry-registration-progress-summary.test.mjs` | Previous progress header copy |
| 1 | `entry-customer-profiles.test.mjs` | Previous customer-link placement/copy |
| 1 | `entry-community-directory-workspace.test.mjs` | Obsolete `#120539` color assertion |
| 1 | `entry-background-runtime-gate.test.mjs` | Assumes the older migration branch layout |
| 1 | `entry-activation-follow-up.test.mjs` | Previous follow-up summary copy |
| 1 | `console-user-access-foundation.test.mjs` | Missing `origin/master` |
| 1 | `minerva-field-admin-profile-unit.test.mjs` | Previous role helper copy |
| 1 | `auth-post-login-destination.test.mjs` | Exact redirect source-shape assertion |

No historical assertion was deleted, skipped, loosened or rewritten to force a green result.

## Review decision

- Independent security review: **GO.** The isolated candidate removes all reported npm vulnerabilities and passes both production build paths on the exact required Node runtime.
- Merge into R5: **HOLD FOR REVIEW.** The branch is intentionally unmerged. Reviewers should approve the dependency lock update, the two non-visual static fixes and the documented handling plan for historical tests.
- Production: **NO-GO.** Existing R4 certification and production-release gates remain unchanged.
