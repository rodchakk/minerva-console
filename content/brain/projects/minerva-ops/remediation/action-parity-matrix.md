# L01–L17 action-level parity matrix

This matrix inventories current Field semantics at the pinned base. “Native
contract” describes proposed API coverage, not implemented behavior. UI-only
redirects, `FormData`, revalidation and toasts are intentionally excluded from
service parity.

| ID | Current action-level behavior and inputs | Guards and durable effects | Native contract / errors / audit | Existing evidence and open extraction work |
| --- | --- | --- | --- | --- |
| L01 Session shell | Load current Field account/access; local sign-out. Sign-out attempts push cleanup then calls Supabase local scope sign-out. | Authenticated current access; local session only. Push cleanup is best-effort. | `GET /session`, `POST /session/logout`. JSON 401/403/503; no redirect. Audit logout correlation; never log token. | `minerva-field-foundation.test.mjs`. Extract request-scoped bearer identity; prove revoked-session behavior and encrypted-outbox lock. |
| L02 Tickets | List/detail ticket; authenticated Realtime; `support_add_message`; `support_update_status`; requester recovery. | Auth + current ticket/community access. Mutations have deployment Preview guard. Writes message/status/recovery effects. | Ticket list/detail/message/status/recovery paths. 409 for state conflict, 422 content validation. Audit actor/ticket/effect. | `minerva-field-ticket-chat.test.mjs`. Realtime transport is not reused for offline commands. Select canonical recovery flow and reproduce grants. |
| L03 Communities | List/detail; activate/deactivate via `sa_set_community_active_status`; read destinations. | Superadmin/current access; mutation Preview guard. Updates active status. | Community list/detail/status/destinations. Expected revision on status write. | Community finder, final-onboarding and closeout tests. Extract RPC semantics and disabled-object response. |
| L04 Registration link | Recover current encrypted registration link; Copy/Share/Open in UI. | Superadmin. Current server recovery lacks a server-side Preview boundary; UI intentionally permits viewing in Preview. | Registration state/recover endpoint under `ops.entry.registration.manage`; secrets omitted from audit/logs and `no-store`. | Registration/final-onboarding tests. Decide explicit environment policy; native contract does not inherit the implicit Preview exception. |
| L05 Registration launch | Launch `launch_community_registration_campaign_v3` for existing units or resident-provided units; configure then confirm; generate encrypted token. | Superadmin; Preview mutation guard; validates mode/units. Creates campaign/token. | Launch endpoint with discriminated unit source, confirmation token/expected revision and typed conflict/validation errors. | `minerva-field-registration-launch.test.mjs`. Extract transaction/RPC and ensure encrypted token never enters logs. |
| L06 Registration progress | Read onboarding/registration progress. | Auth/current community scope; read only. | Progress endpoint; sanitized status counts. | `minerva-field-registration-progress.test.mjs`. Reconcile the repository-only progress migration before full lab parity. |
| L07 People | Global search, community people and activation queue. | Superadmin/current scope. Read tables/RPCs with paging/filter inputs. | Search/community people/activation queue endpoints with bounded cursor/page size. | People and all-users-search tests. Prove object filtering and no cross-community enumeration. |
| L08 Unit operations | Rename unit; active status through canonical status action; assign resident via `sa_update_community_user`. | Superadmin; Preview guards on writes; validate target community/unit/user. | Unit detail/rename/status/assign endpoints; expected revisions and object scope. | People, quick-resident and final-onboarding tests. Extract canonical unit status path and RPC grants. |
| L09 Resident create/invite | Password flow: Auth admin create, `sa_setup_user_profile`, profile identity update, compensating cleanup. Email flow: `prepare_resident_activation_invite_v1`, then canonical send. | Superadmin; Preview guard; email/unit validation. Multi-step create has compensating cleanup, not cross-service atomicity. | Separate invite and password-create endpoints; explicit partial/cleanup result and audit. Password is write-only and never returned. | Quick-resident plus `entry-field-resident-email-invitation.test.mjs`. Prove idempotency and compensation against isolated Auth. |
| L10 Activation PIN | Generate PIN via `generateActivationPins`; create account via `createActivatedUsers`; single-row transient credential. | Superadmin; Preview guard; selected resident and unit scope. | Generate/account endpoints. PIN returned once, redacted from logs/receipts; request idempotency. | People tests. Determine expiration, hashing and retry semantics from isolated function/RPC. |
| L11 Resident profile/access | Direct admin update of `profiles`; admin password update; recovery email or Edge Function; unit assignment; role; account status. | Superadmin/current object; Preview guards on writes; role/status constraints. | Profile/password/recovery/assignment/role/status endpoints; per-operation permission; never echo password. | Resident-profile-edit, quick-resident, people and closeout tests. Two recovery implementations conflict; select authenticated request-scoped behavior after grant tests. |
| L12 Admin profile/unit | Direct service-role `profiles` update; protect other system owner; admin unit via `sa_update_community_user`. | Superadmin; Preview guard; cannot mutate protected system owner. | Admin profile/unit endpoints; protected-owner conflict is stable `403`/`409` policy, not a generic failure. | Admin-profile-unit and all-users-search tests. Extract service interface after bearer/object authorization; prove protected-principal rule. |
| L13 Guard/access | Create guard wrapper; change role via `sa_change_user_role`; optional `sa_update_community_user` with rollback; protect actor/system owner; generic status action. | Superadmin; Preview guard; self/system-owner protection; rollback on second-step failure. | Guard create/role/status endpoints; explicit multi-step result and expected revisions. | Access-role-guard and all-user-account-status tests. Prove rollback paths and exact security-definer grants. |
| L14 Quick QR | Show store links; recover active registration link after community selection. | Superadmin/current community; read sensitive registration link. | QR options endpoint returns store configuration plus authorized current link. | `minerva-field-quick-qr.test.mjs`. Same L04 environment/secret handling gap. |
| L15 Work timer | Direct `entry_field_work_sessions` start/stop/cancel; owner-scoped rows; `ACTIVE/COMPLETED/CANCELLED`; validate targets; page data. | Auth; only actor's sessions; one valid active transition; target type/id validation. | Work session list/start/stop/cancel endpoints; revision/state conflicts; audit duration/target. | `minerva-field-work-timer.test.mjs`. Extract typed service and add concurrent start/stop test. |
| L16 Health | Read health and diagnostic copy; fail-open to unknown presentation. | Sanitized read; no secret/provider detail. | `/health`; API dependency failure is explicit JSON, UI may still display unknown. | `minerva-field-observability.test.mjs`. Define provider timeout and redaction tests. |
| L17 Push | Current web push POST/DELETE uses auth + RPCs; logout cleanup best-effort. | Auth; own subscription/device. Resident/guard tokens belong to separate clients. | Native device register/delete endpoints with platform, installation ID and token; own-device only. | Foundation/ticket-chat and push tests. Native token lifecycle requires separate table/RPC contract and real-device proof; never reuse resident/guard token. |

## Coverage rules

1. Every write endpoint must map to one typed request-scoped service and an exact
   current capability; a Server Action is never called from the API.
2. Every current guard is either preserved or made stricter. The native contract
   may not copy a missing guard as precedent.
3. Multi-provider flows expose saga/compensation outcomes and are idempotent; they
   do not claim atomicity.
4. Existing tests remain regression anchors. Each API service needs new bearer,
   denial, object-scope, conflict, idempotency and audit tests in an isolated lab.
5. Sensitive transient values (password, PIN, encrypted registration token, push
   token, photo capability) never enter durable receipts or logs.

## Commercial action coverage

The OpenAPI command union additionally covers mission lifecycle, target lifecycle
and reorder, prospect capture/update, factual visit/discovery capture, explicit
promotion, location correction, proposal preparation/readiness/delivery, follow-up,
brief approval and photo attachment. Those are new OPS commercial operations, not
claims of current Field parity. They remain denied until explicit operation grants
and an isolated OPS authority exist.
