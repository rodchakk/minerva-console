import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ws = () => read("features/entry/billing/BillingProvisioningWorkspace.tsx");

// Found in the R7-R6 real-UI run: the global `button { font: inherit }` rule is not in a
// cascade layer, so it beats any Tailwind font-size utility and the label showed at 16px.
test("R7-R6 projects switch: its label is hidden without relying on font-size", () => {
  const w = ws();
  assert.doesNotMatch(w, /text-\[0px\]|text-\[length:0px\]/);
  assert.match(w, /overflow-hidden whitespace-nowrap border border-white\/10 indent-\[200%\] text-transparent/);
  assert.match(w, /submitLabel=\{checked\?"Disable community projects":"Enable community projects"\}/);
});

// Found in the R7-R6 real-UI run: ENTRY only accepts a monthly rule from next month on,
// so the form must never propose the rule's current month again.
test("R7-R6 general configuration: the first billing month never goes back in time", () => {
  const w = ws();
  assert.match(w, /min=\{defaultMonthInput\} defaultValue=\{firstBillingMonth\}/);
  assert.match(w, /ruleMonth > defaultMonthInput \? ruleMonth : defaultMonthInput/);
  assert.match(read("features/entry/billing/actions.ts"), /\["invalid_fee_rule", "Monthly rules take effect from next month onward/);
});

test("R7-R6 bridge: loopback in the lab, or HTTPS to the exactly named hosted origin, and nothing else", async () => {
  const { entryBillingBridgeUrl, entryBillingConfigured } = await import("../lib/entry-billing/bridge.ts");
  const key = { ENTRY_BILLING_SERVICE_ROLE_KEY: "synthetic" };
  assert.equal(entryBillingBridgeUrl({}), null, "off by default");
  assert.equal(entryBillingBridgeUrl({ ...key, ENTRY_BILLING_SUPABASE_URL: "http://127.0.0.1:55621" }), "http://127.0.0.1:55621");
  assert.equal(entryBillingBridgeUrl({ ENTRY_BILLING_SUPABASE_URL: "http://127.0.0.1:55621" }), null, "no key, no bridge");
  assert.equal(entryBillingBridgeUrl({ ...key, VERCEL_ENV: "production", ENTRY_BILLING_SUPABASE_URL: "http://127.0.0.1:55621" }), null);
  const hosted = { ...key, ENTRY_BILLING_SUPABASE_URL: "https://abc.supabase.co" };
  assert.equal(entryBillingBridgeUrl(hosted), null, "a hosted address needs its own approval variable");
  assert.equal(entryBillingBridgeUrl({ ...hosted, ENTRY_BILLING_HOSTED_ORIGIN: "https://other.supabase.co" }), null);
  assert.equal(entryBillingBridgeUrl({ ...hosted, ENTRY_BILLING_HOSTED_ORIGIN: "https://abc.supabase.co" }), "https://abc.supabase.co");
  for (const bad of ["http://abc.supabase.co", "http://127.0.0.1.evil.example", "https://u:p@abc.supabase.co", "not-a-url"])
    assert.equal(entryBillingConfigured({ ...key, ENTRY_BILLING_SUPABASE_URL: bad, ENTRY_BILLING_HOSTED_ORIGIN: bad }), false, bad);
});

test("R7-R6: a Console without the finance bridge keeps today's community page", () => {
  assert.match(read("features/entry/communities/CommunityDetailWorkspace.tsx"), /financeConfigured = false,[\s\S]*\{financeConfigured \? <OperationRow\s+icon=\{WalletCards\}/);
  assert.match(read("app/(console)/products/entry/communities/[communityId]/page.tsx"), /financeConfigured=\{entryBillingConfigured\(\)\}/);
});
