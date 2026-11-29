import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Console Billing forms expose pending and result feedback", () => {
  const form = read("features/entry/billing/BillingActionForm.tsx");
  const actions = read("features/entry/billing/actions.ts");
  assert.match(form, /useActionState/);
  assert.match(form, /role="status"/);
  assert.match(form, /disabled=\{pending\}/);
  assert.match(actions, /actionErrorMessage/);
  assert.match(actions, /Billing enabled\. No monthly charge was generated automatically/);
  assert.match(actions, /Posted balances, receipts, and audit history were preserved/);
});

test("Console uses human amounts and explicit activation confirmation", () => {
  const workspace = read("features/entry/billing/BillingProvisioningWorkspace.tsx");
  const actions = read("features/entry/billing/actions.ts");
  assert.match(workspace, /Monthly amount \(HNL\)/);
  assert.match(workspace, /Opening balance \(HNL\)/);
  assert.match(workspace, /type="month"/);
  assert.match(workspace, /name="confirmation"/);
  assert.match(actions, /moneyToCents/);
  assert.match(actions, /Billing state confirmation is required/);
});

test("Console keeps the bridge isolated and recurrence read-only", () => {
  const client = read("lib/entry-billing/client.ts");
  const workspace = read("features/entry/billing/BillingProvisioningWorkspace.tsx");
  assert.match(client, /127\.0\.0\.1/);
  assert.match(client, /loopback HTTP URL/);
  assert.match(workspace, /Automatic recurrence:/);
  assert.doesNotMatch(workspace, /set_recurrence|cron|scheduler/i);
});
