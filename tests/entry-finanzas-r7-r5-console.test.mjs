import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("R7-R5 Console: receiving bank accounts go through the ENTRY bridge only", () => {
  const actions = read("features/entry/billing/actions.ts");
  assert.match(actions, /entry_billing_console_save_bank_account_v1/);
  assert.match(actions, /requireConsoleCommunity\(consoleCommunityId\)/);
  assert.match(actions, /if \(!BANK_CODES\.has\(bankCode\)\) throw/);
  const page = read("app/(console)/products/entry/communities/[communityId]/billing/page.tsx");
  assert.match(page, /entry_billing_console_bank_accounts_v1/);
  assert.match(page, /status\?\.linked === true \? <BankAccountsPanel/);
});

test("R7-R5 Console: the panel is English, masks numbers and never invents an account", () => {
  const panel = read("features/entry/billing/BankAccountsPanel.tsx");
  assert.match(panel, /Receiving bank accounts/);
  assert.match(panel, /•••• \$\{last4\(a\.account_number\)\}/);
  assert.match(panel, /No receiving account yet/);
  assert.doesNotMatch(panel, /DEMO|balance_cents|fingerprint/);
  assert.doesNotMatch(panel, /Cuenta|Banco sintético/);
});
