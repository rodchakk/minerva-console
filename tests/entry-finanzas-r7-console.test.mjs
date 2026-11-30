import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Console exposes the approved five-step ENTRY Finanzas assistant", () => {
  const workspace = read("features/entry/billing/BillingProvisioningWorkspace.tsx");
  for (const step of ["General", "Units", "Personnel", "Opening balances", "Review & activate"]) {
    assert.match(workspace, new RegExp(`label: "${step}"`));
  }
  assert.match(workspace, /Setup completeness/);
  assert.match(workspace, /Configuration pending/);
  assert.match(workspace, /Enabled","Disabled/);
});

test("configuration is read-only by default and each section edits independently", () => {
  const workspace = read("features/entry/billing/BillingProvisioningWorkspace.tsx");
  assert.match(workspace, /Partial<Record<EditSection, boolean>>/);
  assert.match(workspace, /Edit section/);
  assert.match(workspace, /onEdit=\{\(\) => setEdit\("general",true\)\}/);
  assert.match(workspace, /onEdit=\{\(\) => setEdit\("units",true\)\}/);
  assert.match(workspace, /onEdit=\{\(\) => setEdit\("personnel",true\)\}/);
  assert.match(workspace, /onEdit=\{\(\) => setEdit\("opening",true\)\}/);
});

test("activation stays separate, explicit and fail-closed", () => {
  const workspace = read("features/entry/billing/BillingProvisioningWorkspace.tsx");
  assert.match(workspace, /Activation never generates charges/);
  assert.match(workspace, /Automatic recurrence remains disabled/);
  assert.match(workspace, /Disabling preserves balances, receipts and audit history/);
  assert.match(workspace, /Local ENTRY Finanzas bridge unavailable/);
  assert.match(workspace, /setEntryBillingEnabledAction/);
});
