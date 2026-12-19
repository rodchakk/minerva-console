import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { stripTypeScriptTypes } from "node:module";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

test("Patronato backend supports progressive open-campaign approval and privacy-minimized reads", () => {
  const migration = read(
    "supabase/migrations/20260922064500_entry_patronato_progressive_review.sql",
  );

  assert.match(
    migration,
    /v_campaign\.status not in \('open', 'review'\)/,
  );
  assert.match(migration, /_cr_bind_operational_house_v1/);
  assert.match(migration, /confirm_community_registration_units_v2/);
  assert.match(migration, /patronato_hold/);
  assert.match(
    migration,
    /list_community_registration_patronato_units_v1/,
  );
  assert.doesNotMatch(
    migration.match(
      /create or replace function public\.list_community_registration_patronato_units_v1[\s\S]*?\$function\$;/,
    )?.[0] ?? "",
    /'email'|'phone'/,
  );
  assert.match(migration, /revoke execute[\s\S]*from public, anon, authenticated/);
});

test("public Patronato page is mobile-first, token mediated, and preview read-only", () => {
  const page = read("app/(public)/entry/patronato/[token]/page.tsx");
  const mobile = read(
    "features/entry/communityRegistration/patronato/PatronatoReviewMobile.tsx",
  );
  const actions = read(
    "features/entry/communityRegistration/patronato/actions.ts",
  );

  assert.match(page, /hashPatronatoReviewToken/);
  assert.match(page, /getEntryDeploymentBoundary/);
  assert.match(mobile, /Revisión del Patronato/);
  assert.match(mobile, /Habitantes de la unidad/);
  assert.match(mobile, /Aprobar/);
  assert.match(mobile, /En espera/);
  assert.match(mobile, /useState<Filter>\("pending"\)/);
  assert.match(
    mobile,
    /\["pending", "Pendientes"\][\s\S]*\["approved", "Aprobadas"\][\s\S]*\["hold", "En espera"\][\s\S]*\["all", "Todas"\]/,
  );
  assert.match(mobile, /Minerva Technologies/);
  assert.match(mobile, /Tus datos están protegidos/);
  assert.match(actions, /getEntryPreviewReadOnlyError/);
});

test("Console can generate a secure Patronato link and batch hand off approved units", () => {
  const admin = read(
    "features/entry/communityRegistration/patronato/adminActions.ts",
  );
  const bulk = read(
    "features/entry/communityRegistration/review/bulkActions.ts",
  );

  assert.match(admin, /create_community_registration_patronato_access_v2/);
  assert.match(admin, /PATRONATO_LINK_DAYS = 30/);
  assert.match(bulk, /mark_community_registration_units_reviewed_v2/);
  assert.match(bulk, /convert_community_registration_units_to_activation_v2/);
  assert.doesNotMatch(
    bulk.match(
      /prepareApprovedRegistrationUnitsForActivation[\s\S]*$/,
    )?.[0] ?? "",
    /record_community_registration_unit_external_approval_v1/,
  );
});


test("Patronato review bypasses Console session auth but remains no-store", () => {
  const middleware = read("lib/supabase/middleware.ts");

  assert.match(middleware, /pathname === "\/entry\/patronato"/);
  assert.match(middleware, /pathname\.startsWith\("\/entry\/patronato\/"\)/);
  assert.match(middleware, /protectPublicRegistrationResponse/);
});


test("Console makes Patronato approval explicit before Activation Queue handoff", () => {
  const workspace = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );

  assert.match(workspace, /data-testid="patronato-approval-banner"/);
  assert.match(workspace, /Approved by Patronato/);
  assert.match(
    workspace,
    /This household is authorized and ready to move to Activation Queue\./,
  );
  assert.match(workspace, /Approval history/);
  assert.match(workspace, /label: "Ready for Patronato"/);
  assert.match(workspace, /label: "Patronato approved"/);
  assert.match(workspace, /approvalAlreadyRecorded/);
  assert.match(workspace, /Patronato approval is already recorded\./);
  assert.match(workspace, /Move to Activation Queue/);
  assert.match(workspace, /normalized === "confirmed"/);
});


test("duplicate candidates are fail-closed across single and bulk workflow actions", () => {
  const workspace = read(
    "features/entry/communityRegistration/review/ReviewWorkspace.tsx",
  );
  const actions = read(
    "features/entry/communityRegistration/review/actions.ts",
  );
  const bulk = read(
    "features/entry/communityRegistration/review/bulkActions.ts",
  );

  assert.match(
    workspace,
    /Resolve duplicate before Patronato or Activation/,
  );
  assert.match(
    workspace,
    /canMarkReviewed && !selectedDuplicateCandidate/,
  );
  assert.match(
    workspace,
    /canConfirmAndPrepare && !selectedDuplicateCandidate/,
  );
  assert.match(
    workspace,
    /statusByUnitId\.get\(unitId\) === "confirmed"[\s\S]*duplicateCandidatesByUnit/,
  );

  assert.match(actions, /hasUnresolvedDuplicateCandidate/);
  assert.match(
    actions,
    /Resolve the possible duplicate before sending this household to Patronato\./,
  );
  assert.match(
    actions,
    /Resolve the possible duplicate before approving or moving this household to Activation Queue\./,
  );

  assert.match(bulk, /findDuplicateBlockedUnitIds/);
  assert.match(
    bulk,
    /Resolve possible duplicates before sending the selected households to Patronato\./,
  );
  assert.match(
    bulk,
    /Resolve possible duplicates before moving the selected households to Activation Queue\./,
  );
});

async function loadServerOnlyCrypto(path) {
  const js = stripTypeScriptTypes(read(path).replace('import "server-only";', ""));
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
}

test("Patronato link encryption round-trips, rejects tampering and is domain-separated", async () => {
  const previousKey = process.env.ENTRY_CR_CAMPAIGN_LINK_ENCRYPTION_KEY;
  process.env.ENTRY_CR_CAMPAIGN_LINK_ENCRYPTION_KEY = "01".repeat(32);
  try {
    const crypto = await loadServerOnlyCrypto("features/entry/communityRegistration/admin/campaignLinkEncryption.ts");
    const tokens = await loadServerOnlyCrypto("features/entry/communityRegistration/patronato/token.ts");
    const token = tokens.createPatronatoReviewToken();
    const ciphertext = crypto.encryptPatronatoReviewToken(token);
    const residentCipher = crypto.encryptCampaignRegistrationToken(token);
    assert.match(ciphertext, /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{58}$/);
    assert.equal(crypto.decryptPatronatoReviewToken(ciphertext), token);
    assert.equal(crypto.decryptCampaignRegistrationToken(residentCipher), token);
    assert.notEqual(crypto.encryptPatronatoReviewToken(token), ciphertext);
    assert.throws(() => crypto.decryptPatronatoReviewToken(residentCipher));
    assert.throws(() => crypto.decryptCampaignRegistrationToken(ciphertext));
    const parts = ciphertext.split(":");
    parts[3] = (parts[3][0] === "a" ? "b" : "a") + parts[3].slice(1);
    assert.throws(() => crypto.decryptPatronatoReviewToken(parts.join(":")));
    const base = "https://console.example.test";
    assert.equal(tokens.parsePatronatoReviewUrl(base + "/entry/patronato/" + token, base), token);
    assert.equal(tokens.parsePatronatoReviewUrl("https://evil.example.test/entry/patronato/" + token, base), null);
    assert.equal(tokens.parsePatronatoReviewUrl(base + "/entry/register/" + token, base), null);
    assert.equal(tokens.parsePatronatoReviewUrl(base + "/entry/patronato/" + token + "?x=1", base), null);
    assert.equal(tokens.parsePatronatoReviewUrl(base + "/entry/patronato/" + token + "/extra", base), null);
  } finally {
    if (previousKey === undefined) delete process.env.ENTRY_CR_CAMPAIGN_LINK_ENCRYPTION_KEY;
    else process.env.ENTRY_CR_CAMPAIGN_LINK_ENCRYPTION_KEY = previousKey;
  }
});

test("copy and open recover read-only; legacy URL adoption does not rotate access", () => {
  const actions = read("features/entry/communityRegistration/patronato/adminActions.ts");
  const ui = read("features/entry/communityRegistration/patronato/PatronatoReviewControls.tsx");
  const page = read("app/(console)/products/entry/communities/[communityId]/registration/page.tsx");
  const recover = actions.slice(actions.indexOf("export async function recoverPatronatoReviewLink"), actions.indexOf("export async function saveExistingPatronatoReviewLink"));
  assert.match(recover, /requireSuperadmin/);
  assert.match(recover, /decryptPatronatoReviewToken/);
  assert.match(recover, /timingSafeHashEqual/);
  assert.doesNotMatch(recover, /\.update\(|\.insert\(|\.rpc\(/);
  const save = actions.slice(actions.indexOf("export async function saveExistingPatronatoReviewLink"));
  assert.match(save, /parsePatronatoReviewUrl/);
  assert.match(save, /timingSafeHashEqual/);
  assert.match(save, /\.eq\("status", "active"\)/);
  assert.match(save, /\.gt\("expires_at"/);
  assert.doesNotMatch(save, /create_community_registration_patronato_access_v2|revoked_at:/);
  assert.match(ui, /retrieve\("copy"\)/);
  assert.match(ui, /retrieve\("open"\)/);
  assert.match(ui, /Confirm replacement/);
  assert.match(page, /getPatronatoReviewLinkState/);
  assert.match(page, /linkState=\{patronatoLinkState\}/);
});

test("recoverable Patronato persistence is atomic and scoped to service role", () => {
  const migration = read("supabase/migrations/20261219173309_entry_recoverable_patronato_review_links.sql");
  assert.match(migration, /token_type='patronato_review'/);
  assert.match(migration, /v_active_token_id is distinct from p_expected_active_token_id/);
  assert.match(migration, /encrypted_patronato_token_payload/);
  assert.match(migration, /not public\.is_superadmin\(p_actor_user_id\)/);
  assert.match(migration, /revoke all on function.*from public, anon, authenticated, service_role/);
  assert.match(migration, /grant execute on function.*to service_role/);
});
