import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

test("Resident Registration opens as a review-first operational workspace", () => {
  const source = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );

  assert.match(source, /useState<UnitWorkflowFilter>\("pending"\)/);
  assert.match(source, /type UnitAttentionFilter/);
  assert.match(source, /Filter registrations/);
  assert.match(source, /Ready for Patronato/);
  assert.match(source, /Patronato approved/);
  assert.match(source, /Possible duplicates/);
  assert.match(source, /Missing information/);
  assert.match(
    source,
    /Search unit, reference, resident, email, phone, status or issue/,
  );
});

test("selected unit separates duplicate alert from activation status", () => {
  const source = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );

  assert.match(source, /Duplicate alert/);
  assert.match(source, /Possible duplicate found/);
  assert.match(source, /Compare & review/);
  assert.match(source, /Mark not duplicate/);
  assert.match(source, /Activation status/);
  assert.match(source, /Open Activation Queue/);
});

test("resolved duplicate history stays distinct from a real merge", () => {
  const source = read(
    "features/entry/communityRegistration/review/duplicateQueries.ts",
  );
  const workspace = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );
  const migration = read(
    "supabase/migrations/20260922023000_entry_registration_duplicate_resolution.sql",
  );

  assert.match(source, /resolutionType: "combine_household" \| "merged" \| "resolved_duplicate" \| null/);
  assert.match(source, /resolvedUnitIds/);
  assert.match(workspace, /Resolved duplicate/);
  assert.match(workspace, /Related registrations/);
  assert.match(migration, /resolution_type\s*=\s*'resolved_duplicate'\s+is (?:the )?authoritative/i);
});

test("duplicate matcher keeps shared family contacts conservative", () => {
  const source = read(
    "features/entry/communityRegistration/review/duplicateQueries.ts",
  );

  assert.match(source, /A shared family email by itself is not enough/);
  assert.match(source, /Shared email only; not enough to merge residents/);
  assert.match(source, /Shared phone only; not enough to merge residents/);
  assert.match(source, /Compatible names share a phone; operator must confirm/);
});

test("Herberth and Herbert style tiny-name variants require both contacts", () => {
  const source = read(
    "features/entry/communityRegistration/review/duplicateQueries.ts",
  );

  assert.match(source, /function isTinyNameVariant/);
  assert.match(source, /\(expandedName \|\| tinyNameVariant\) && sameEmail && samePhone/);
  assert.match(source, /near-identical names with the same email and phone/);
});

test("dialog switches between merge, archive, and manual identity review", () => {
  const source = read(
    "features/entry/communityRegistration/review/DuplicateReviewDialog.tsx",
  );

  assert.match(source, /Compare & resolve household/);
  assert.match(source, /const resolveMode/);
  assert.match(source, /const manualIdentityReview/);
  assert.match(source, /Archive duplicate/);
  assert.match(source, /Resolve duplicate/);
  assert.match(source, /Manual identity review required/);
  assert.match(source, /Merge units/);
});

test("advanced canonical resolution preserves unique information for review", () => {
  const source = read(
    "features/entry/communityRegistration/review/DuplicateReviewDialog.tsx",
  );

  assert.match(source, /Unique information found in/);
  assert.match(source, /uniqueDataAcknowledged/);
  assert.match(source, /Preserve it in archived/);
  assert.match(source, /operational household will not be changed/);
});

test("merge backend derives truth from source residents rather than client result fields", () => {
  const migration = read(
    "supabase/migrations/20260922023000_entry_registration_duplicate_resolution.sql",
  );

  assert.match(migration, /server_resolved_plan/);
  assert.match(migration, /client_resident_plan/);
  assert.match(migration, /ENTRY_CR_DUPLICATE_RESIDENT_UNRESOLVED/);
  assert.match(migration, /ENTRY_CR_DUPLICATE_RESIDENT_CONFLICT/);
  assert.match(
    migration,
    /ENTRY_CR_DUPLICATE_RESIDENT_FIELD_CONFLICT_UNRESOLVED/,
  );
  assert.match(migration, /v_email_choice not in \('canonical', 'duplicate'\)/);
  assert.match(migration, /v_phone_choice not in \('canonical', 'duplicate'\)/);
  assert.match(
    migration,
    /when v_email_choice = 'duplicate' then v_resident\.email/,
  );
  assert.match(
    migration,
    /when v_phone_choice = 'duplicate' then v_resident\.phone/,
  );
  assert.doesNotMatch(
    migration,
    /v_result_email := nullif\(btrim\(coalesce\(v_plan_decision->>'resultEmail'/,
  );
});

test("tampered resident ids are rejected by the merge RPC", () => {
  const migration = read(
    "supabase/migrations/20260922023000_entry_registration_duplicate_resolution.sql",
  );

  assert.match(
    migration,
    /duplicate_resident\.submission_id = v_duplicate_submission\.id/,
  );
  assert.match(
    migration,
    /canonical_resident\.submission_id = v_canonical_submission\.id/,
  );
  assert.match(migration, /ENTRY_CR_DUPLICATE_RESIDENT_PLAN_REQUIRED/);
});

test("resolve duplicate backend never rewrites operational identity tables", () => {
  const migration = read(
    "supabase/migrations/20260922023000_entry_registration_duplicate_resolution.sql",
  );
  const start = migration.indexOf(
    "create or replace function public.resolve_community_registration_archived_duplicate_v1",
  );
  assert.ok(start >= 0);
  const resolveSource = migration.slice(start);

  assert.match(resolveSource, /resolution_type/);
  assert.match(resolveSource, /'resolved_duplicate'/);
  assert.match(resolveSource, /ENTRY_CR_DUPLICATE_MANUAL_IDENTITY_REVIEW_REQUIRED/);
  assert.match(resolveSource, /ENTRY_CR_DUPLICATE_UNIQUE_DATA_REVIEW_REQUIRED/);
  assert.match(resolveSource, /update public\.community_registration_units/);
  assert.doesNotMatch(resolveSource, /update auth\.users/);
  assert.doesNotMatch(resolveSource, /update public\.resident_activation_queue/);
  assert.doesNotMatch(resolveSource, /update public\.houses/);
  assert.doesNotMatch(resolveSource, /update public\.house_residents/);
});

test("duplicate mutations remain behind Preview read-only boundary", () => {
  const source = read(
    "features/entry/communityRegistration/review/duplicateActions.ts",
  );

  assert.match(source, /getEntryPreviewReadOnlyError/);
  assert.match(source, /merge_community_registration_units_v1/);
  assert.match(source, /combine_community_registration_households_v1/);
  assert.match(source, /resolve_community_registration_archived_duplicate_v1/);
  assert.match(source, /resolve_community_registration_duplicate_v1/);
});

test("duplicate dialog defaults to merge and exposes combine household as explicit alternative", () => {
  const source = read(
    "features/entry/communityRegistration/review/DuplicateReviewDialog.tsx",
  );

  assert.match(source, /type ResolutionPath =[\s\S]*"merge_registration"[\s\S]*"combine_household"[\s\S]*"keep_separate"/);
  assert.match(source, /useState<ResolutionPath>\("merge_registration"\)/);
  assert.match(source, /Choose resolution path/);
  assert.match(source, /Default path[\s\S]*Merge registration/);
  assert.match(source, /Alternative[\s\S]*Combine household/);
  assert.match(source, /badge="Default"/);
  assert.match(source, /Use when the records are duplicates of the same household registration\./);
  assert.match(source, /Use when both registrations belong to the same home/);
  assert.match(source, /Use when these records should remain independent\./);
});

test("combine household preview preserves distinct residents and returns household to review", () => {
  const source = read(
    "features/entry/communityRegistration/review/DuplicateReviewDialog.tsx",
  );

  assert.match(source, /Same household resolution/i);
  assert.match(source, /Combine both registrations into one household/);
  assert.match(source, /Keep household record/);
  assert.match(source, /Archived registration/);
  assert.match(source, /Residents after combine/);
  assert.match(source, /Status after combine[\s\S]*Needs review/);
  assert.match(source, /Residents in combined household/);
  assert.match(source, /No resident identities will be merged automatically/);
  assert.match(source, /Combine household unavailable/);
  assert.match(source, /Unavailable because this household has already reached Activation\./);
});

test("combine household action uses dedicated RPC and keep separate reuses dismissal", () => {
  const source = read(
    "features/entry/communityRegistration/review/DuplicateReviewDialog.tsx",
  );
  const actions = read(
    "features/entry/communityRegistration/review/duplicateActions.ts",
  );

  assert.match(source, /combineCommunityRegistrationHouseholds/);
  assert.match(source, /dismissCommunityRegistrationDuplicate/);
  assert.match(source, /Combine household/);
  assert.match(source, /Keep separate/);
  assert.match(actions, /combine_community_registration_households_v1/);
  assert.match(actions, /kind: "combine_household"/);
});

test("combine household RPC preserves residents, resets review, archives secondary, and audits metadata", () => {
  const migration = read(
    "supabase/migrations/20260923203000_entry_registration_combine_household_resolution.sql",
  );

  assert.match(migration, /create or replace function public\.combine_community_registration_households_v1/);
  assert.match(migration, /resolution_type in \('merged', 'resolved_duplicate', 'combine_household'\)/);
  assert.match(migration, /v_canonical\.status not in \('submitted', 'reviewed'\)/);
  assert.match(migration, /v_duplicate\.status not in \('submitted', 'reviewed'\)/);
  assert.match(migration, /ENTRY_CR_DUPLICATE_CANONICAL_REQUIRED/);
  assert.match(migration, /from public\.resident_activation_queue/);
  assert.match(migration, /status = 'superseded'/);
  assert.match(migration, /status = 'invalidated'[\s\S]*Combined household registration/);
  assert.match(migration, /set status = 'submitted'[\s\S]*reviewed_at = null[\s\S]*reviewed_by = null[\s\S]*patronato_confirmed_at = null/);
  assert.match(migration, /set status = 'merged'/);
  assert.match(migration, /'resolution_path', 'combine_household'/);
  assert.match(migration, /'resulting_status', 'submitted'/);
  assert.match(migration, /'status_label', 'Needs review'/);
  assert.match(migration, /'residents_preserved'/);
  assert.match(migration, /'residents_appended'/);
  assert.match(migration, /ENTRY_CR_DUPLICATE_RESIDENT_LIMIT/);
});


test("resident contact conflicts expose source-only choices and keep-separate escape hatch", () => {
  const source = read(
    "features/entry/communityRegistration/review/DuplicateReviewDialog.tsx",
  );

  assert.match(source, /Choose which contact value to keep/);
  assert.match(source, /Email conflict/);
  assert.match(source, /Phone conflict/);
  assert.match(source, /Keep from \{label\}/);
  assert.match(source, /Keep residents separate/);
  assert.match(source, /emailChoice: conflictChoices/);
  assert.match(source, /phoneChoice: conflictChoices/);
  assert.match(source, /unresolvedCount \+ conflictCount/);
});

test("server only accepts canonical or duplicate source for conflicting contact fields", () => {
  const migration = read(
    "supabase/migrations/20260922023000_entry_registration_duplicate_resolution.sql",
  );

  assert.match(
    migration,
    /v_email_choice not in \('canonical', 'duplicate'\)/,
  );
  assert.match(
    migration,
    /v_phone_choice not in \('canonical', 'duplicate'\)/,
  );
  assert.match(
    migration,
    /'email_choice', v_email_choice/,
  );
  assert.match(
    migration,
    /'phone_choice', v_phone_choice/,
  );
  assert.doesNotMatch(
    migration,
    /v_result_email := .*resultEmail/,
  );
  assert.doesNotMatch(
    migration,
    /v_result_phone := .*resultPhone/,
  );
});


test("shared contacts inside one household are surfaced without becoming duplicate matches", () => {
  const workspace = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );
  const contactSource = read(
    "features/entry/communityRegistration/review/residentContact.ts",
  );

  assert.match(contactSource, /function getSharedContactIssues/);
  assert.match(workspace, /Shared email/);
  assert.match(workspace, /Shared phone/);
  assert.match(workspace, /Shared contact review/);
  assert.match(workspace, /This does not mean they are the same person/);
  assert.match(workspace, /separate ENTRY accounts cannot share the same email identity/);
  assert.match(workspace, /data-testid="shared-contact-warning"/);
});

test("shared contact warnings stay separate from duplicate candidate logic", () => {
  const workspace = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );
  const duplicateSource = read(
    "features/entry/communityRegistration/review/duplicateQueries.ts",
  );

  assert.match(workspace, /sharedContactIssuesByUnitId/);
  assert.match(workspace, /Shared email/);
  assert.match(workspace, /Shared phone/);
  assert.match(duplicateSource, /A shared family email by itself is not enough/);
  assert.match(duplicateSource, /Shared email only; not enough to merge residents/);
});


test("Resident Registration builds WhatsApp follow-up from resident-actionable diagnostics", () => {
  const contactSource = read(
    "features/entry/communityRegistration/review/residentContact.ts",
  );
  const page = read(
    "app/(console)/products/entry/communities/[communityId]/registration/page.tsx",
  );

  assert.match(contactSource, /function buildResidentContactIssues/);
  assert.match(contactSource, /function buildResidentContactMessage/);
  assert.doesNotMatch(contactSource, /Referencia o ubicación de la vivienda/);
  assert.match(contactSource, /correo electrónico válido/);
  assert.match(contactSource, /número de teléfono/);
  assert.match(contactSource, /Confirmar correo electrónico de/);
  assert.match(contactSource, /Confirmar número de teléfono de/);
  assert.match(contactSource, /Este es un mensaje generado por ENTRY/);
  assert.match(contactSource, /Vivienda:.*input\.unitLabel/);
  assert.match(contactSource, /ENTRY by Minerva Technologies/);
  assert.match(page, /communityName=\{community\.name\}/);
});

test("WhatsApp follow-up remains operator-controlled and excludes internal diagnostics", () => {
  const workspace = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );
  const contactSource = read(
    "features/entry/communityRegistration/review/residentContact.ts",
  );

  assert.match(workspace, /https:\/\/wa\.me\//);
  assert.match(workspace, /encodeURIComponent\(\s*residentContactMessage/);
  assert.match(workspace, /Open WhatsApp/);
  assert.match(workspace, /Copy message/);
  assert.match(workspace, /Generated only from resident-actionable diagnostics/);
  assert.match(workspace, /Internal duplicate and workflow signals are never included/);

  const messageBuilderStart = contactSource.indexOf("function buildResidentContactMessage");
  assert.ok(messageBuilderStart >= 0);
  const messageBuilder = contactSource.slice(messageBuilderStart);
  assert.doesNotMatch(messageBuilder, /Possible duplicate|Patronato|Activation Queue/);
});

test("WhatsApp normalizer adds Honduras country code to local eight-digit numbers", () => {
  const workspace = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );
  const contactSource = read(
    "features/entry/communityRegistration/review/residentContact.ts",
  );

  assert.match(contactSource, /if \(digits\.length === 8\) digits = `504\${digits}`/);
  assert.match(contactSource, /digits\.length >= 8 && digits\.length <= 15/);
  assert.match(workspace, /No usable phone is registered/);
});

test("WhatsApp contact history is append-only and service-role restricted", () => {
  const migration = read(
    "supabase/migrations/20260922184500_entry_registration_whatsapp_contact_history.sql",
  );
  const hardening = read(
    "supabase/migrations/20260922190500_harden_entry_registration_contact_history.sql",
  );

  assert.match(migration, /create table if not exists public\.community_registration_contact_events/);
  assert.match(migration, /alter table public\.community_registration_contact_events enable row level security/);
  assert.match(migration, /record_community_registration_whatsapp_contact_v1/);
  assert.match(migration, /_cr_service_role_only_v1/);
  assert.match(migration, /_cr_validate_actor_v1/);
  assert.match(migration, /'action', 'whatsapp_contacted'/);
  assert.match(hardening, /revoke all on table public\.community_registration_contact_events from service_role/);
  assert.match(hardening, /grant select, insert on table public\.community_registration_contact_events to service_role/);
  assert.doesNotMatch(hardening, /\bgrant\s+[^;]*(update|delete)/i);
});

test("WhatsApp contact confirmation recomputes current diagnostics on the server", () => {
  const action = read(
    "features/entry/communityRegistration/review/contactActions.ts",
  );

  assert.match(action, /getEntryPreviewReadOnlyError/);
  assert.match(action, /community_registration_units/);
  assert.match(action, /community_registration_submissions/);
  assert.match(action, /community_registration_residents/);
  assert.match(action, /buildResidentContactIssues/);
  assert.match(action, /buildResidentContactIssueSignature/);
  assert.match(action, /recipientPosition/);
  assert.match(action, /record_community_registration_whatsapp_contact_v1/);
});

test("Resident Registration distinguishes contacted households from new follow-up issues", () => {
  const workspace = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );
  const page = read(
    "app/(console)/products/entry/communities/[communityId]/registration/page.tsx",
  );

  assert.match(workspace, /contactStateByUnitId/);
  assert.match(workspace, /Contacted via WhatsApp/);
  assert.match(workspace, /New information needed/);
  assert.match(workspace, /Mark as contacted/);
  assert.match(workspace, /Contact history/);
  assert.match(workspace, /data-testid="mark-resident-contacted"/);
  assert.match(page, /getCommunityRegistrationLatestContactStatuses/);
  assert.match(page, /getCommunityRegistrationContactHistory/);
});


test("duplicate merge treats Honduras local and +504 phone formats as the same identity", () => {
  const migration = read(
    "supabase/migrations/20260923183500_fix_entry_duplicate_phone_normalization.sql",
  );

  assert.match(
    migration,
    /create or replace function public\._cr_duplicate_normalize_phone_v1/,
  );
  assert.match(
    migration,
    /when length\(digits\) = 11 and left\(digits, 3\) = '504'/,
  );
  assert.match(
    migration,
    /public\._cr_duplicate_normalize_phone_v1\(source\.phone\)[\s\S]*= public\._cr_duplicate_normalize_phone_v1\(v_resident\.phone\)/,
  );
  assert.match(
    migration,
    /v_same_phone := coalesce\([\s\S]*_cr_duplicate_normalize_phone_v1\(v_source_match\.phone\)[\s\S]*_cr_duplicate_normalize_phone_v1\(v_resident\.phone\)/,
  );
  assert.match(
    migration,
    /_cr_duplicate_normalize_phone_v1\(v_source_match\.phone\)[\s\S]*<> public\._cr_duplicate_normalize_phone_v1\(v_resident\.phone\)/,
  );
});

test("duplicate merge no longer relies on stored phone formatting for resident matching", () => {
  const migration = read(
    "supabase/migrations/20260923183500_fix_entry_duplicate_phone_normalization.sql",
  );

  assert.doesNotMatch(
    migration,
    /source\.normalized_phone\s*=\s*v_resident\.normalized_phone/,
  );
  assert.doesNotMatch(
    migration,
    /v_source_match\.normalized_phone\s*=\s*v_resident\.normalized_phone/,
  );
});


test("combine household migration removes the legacy truncated resolution-type constraint", () => {
  const migration = read(
    "supabase/migrations/20260923203000_entry_registration_combine_household_resolution.sql",
  );
  const repair = read(
    "supabase/migrations/20260923204000_fix_entry_combine_household_resolution_constraint.sql",
  );

  assert.match(
    migration,
    /drop constraint if exists community_registration_duplicate_resoluti_resolution_type_check/,
  );
  assert.match(
    repair,
    /drop constraint if exists community_registration_duplicate_resoluti_resolution_type_check/,
  );
  assert.match(
    repair,
    /'dismissed'[\s\S]*'merged'[\s\S]*'resolved_duplicate'[\s\S]*'combine_household'/,
  );
});
