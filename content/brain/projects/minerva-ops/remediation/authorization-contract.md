# Authorization and API boundary contract

## 1. Trust boundary

The only native boundary is the literal prefix `/api/ops/v1`. No compatibility
alias, catch-all outside that prefix, cookie fallback or browser redirect is
permitted. The reverse proxy MUST pass the `Authorization` header unchanged and
MUST NOT inject a privileged credential.

For every request the server:

1. accepts exactly one bearer access token and rejects query/body tokens;
2. constructs a request-scoped Supabase client with no persisted session;
3. calls `auth.getUser(token)` and validates expected issuer, project and audience;
4. resolves current access in the same user context through the canonical access
   query/RPC, never from `user_metadata`;
5. checks operation permission and object scope;
6. for sensitive writes, confirms the session is current and not revoked;
7. invokes an explicit typed service; and
8. returns JSON with `Cache-Control: no-store` and a correlation identifier.

If identity or authorization dependencies are unavailable, the server fails closed
with `503 AUTHORIZATION_UNAVAILABLE`; it does not fall back to stale roles or a
service-role client. Server-only provider credentials, if later needed after user
authorization for an administrative SDK call, are scoped to the specific service
and never change the actor recorded in the receipt/audit event.

## 2. V1 principal mapping

| Observed current principal | V1 result | Basis |
| --- | --- | --- |
| `source=superadmin`, `role=owner`, active current access | Eligible for explicitly listed OPS permissions | Existing verified Field staff class; still operation-scoped |
| `source=superadmin`, any other role | Deny | No widening approved |
| `source=console_members` (`owner`, `builder`, `viewer`) | Deny | Future proposal only |
| ENTRY resident or guard | Deny | Resident/guard policy preserved |
| inactive/disabled community or account | Deny | Current state wins over token age |
| unknown/malformed/stale access | Deny | Default deny |

Eligibility is not a blanket grant. The permission table must contain the exact
operation. Initial permissions may only mirror a current owner capability; any new
role grant requires separate approval.

## 3. Proposed operation permissions

These names define the contract vocabulary; they do not create grants.

| Permission | Operations |
| --- | --- |
| `ops.session.read` | read current native session/scope |
| `ops.entry.tickets.read` | list/read ticket threads |
| `ops.entry.tickets.write` | send message, change ticket status, request recovery |
| `ops.entry.communities.read` | community/status/destination/progress reads |
| `ops.entry.communities.write` | active status, unit rename/status/assignment |
| `ops.entry.registration.manage` | recover link, launch registration campaign |
| `ops.entry.people.read` | global/community people and profile reads |
| `ops.entry.people.manage` | invite/create/update/recover/status/role actions |
| `ops.entry.guards.manage` | create guard and change guard role/status |
| `ops.entry.work.write` | start/stop/cancel own work sessions |
| `ops.entry.push.manage` | register/delete own native push device |
| `ops.commercial.read` | missions/prospects/proposals/follow-ups, snapshot/changes |
| `ops.commercial.command` | submit only the explicitly supported command union |
| `ops.commercial.photo` | create/finalize/read own scoped photo objects |
| `ops.health.read` | sanitized dependency health |

Object checks are mandatory after permission checks: community membership/scope,
ticket/community relationship, own work session/device, and commercial mission or
subject scope. An opaque identifier never grants access.

## 4. Session and logout semantics

- Access tokens are short-lived and their `session_id` is checked for sensitive
  writes. Token signature validity alone is insufficient after revocation.
- OPS sign-out is local to the current native session. It unregisters this device's
  native push token best-effort, then revokes/clears the local auth session according
  to the provider-supported local sign-out mode.
- Sign-out locks local encrypted data. It does not delete an unsynchronized outbox.
- Re-authentication as another user opens a separate namespace and cannot see or
  upload the prior user's operations.
- Push tokens used by resident/guard clients are never reused for OPS devices.

## 5. Error envelope

All non-2xx responses use the OpenAPI `Error` schema. No HTML, redirect, stack,
provider token, SQL text or raw provider error is returned.

| Status | Stable codes |
| --- | --- |
| 400 | `INVALID_REQUEST`, `INVALID_CURSOR` |
| 401 | `AUTHENTICATION_REQUIRED`, `SESSION_REVOKED` |
| 403 | `PERMISSION_DENIED`, `OBJECT_SCOPE_DENIED` |
| 404 | `NOT_FOUND` (only after authorization permits revealing existence) |
| 409 | `REVISION_CONFLICT`, `IDEMPOTENCY_CONFLICT`, `STATE_CONFLICT` |
| 410 | `RESNAPSHOT_REQUIRED`, `SNAPSHOT_EXPIRED`, `SCOPE_CHANGED` |
| 413 | `PHOTO_TOO_LARGE` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 422 | `VALIDATION_FAILED`, `LOCATION_REQUIRED`, `EVIDENCE_REQUIRED` |
| 429 | `RATE_LIMITED` |
| 503 | `AUTHORIZATION_UNAVAILABLE`, `DEPENDENCY_UNAVAILABLE` |

## 6. Audit minimum

Each accepted write produces an immutable audit/receipt containing actor user ID,
verified session ID hash/reference, operation ID, command type, affected aggregate
references and revisions, timestamp, authorization-scope hash, outcome and
correlation ID. Raw bearer tokens, service keys, encrypted registration tokens,
passwords, PINs, photo URLs and location beyond the domain record are forbidden in
logs.

## 7. Verified mismatch inventory

- Current Field operations are Server Actions using `FormData`, redirects,
  revalidation, cookie clients, RPCs, direct tables and admin clients.
- `recoverCommunityRegistrationLink` is protected by superadmin access but has no
  server-side Preview deployment boundary; this package does not silently copy that
  behavior into the native API.
- Resident recovery has two current implementations (admin-client Edge Function
  invocation and authenticated-client invocation). The native service must select
  one canonical, request-scoped flow after isolated grant tests.
- Existing current-role checks and security-definer grants have not yet been
  adversarially proven in an isolated environment.

These are extraction and test requirements, not authorization to change current
runtime code.
