import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const workspace = read("features/entry/billing/BillingProvisioningWorkspace.tsx");
const actions = read("features/entry/billing/actions.ts");
const page = read("app/(console)/products/entry/communities/[communityId]/billing/page.tsx");

test("R7-R2 assistant uses the approved vertical five-step navigation", () => {
  for (const title of ["General configuration", "Participating units", "Financial personnel", "Opening balances", "Review and activate"]) {
    assert.match(workspace, new RegExp(`title: "${title}"`));
  }
  assert.match(workspace, /lg:grid-cols-\[240px_minmax\(0,1fr\)\]/);
  assert.match(workspace, /<ol className="space-y-1">/);
});

test("configured sections are read-only until Edit section; pending sections are editable", () => {
  assert.match(workspace, /const isEditable = \(section: EditSection\) => !readiness\[section\] \|\| Boolean\(editing\[section\]\)/);
  assert.match(workspace, /\{ready\?<button type="button" onClick=\{editing\?onCancel:onEdit\}/);
});

test("units and people are shown by name, never by UUID fragments", () => {
  assert.doesNotMatch(workspace, /\.slice\(0,\s*8\)/);
  assert.doesNotMatch(workspace, /Starts \{/);
  assert.match(workspace, /primary_tenant_name/);
  assert.match(workspace, /display_name/);
  assert.doesNotMatch(workspace, /ENTRY financial principal UUID/);
  assert.match(page, /entry_billing_console_setup_v1/);
});

test("units table scales with search and pagination and keeps unique rows", () => {
  assert.match(workspace, /const UNITS_PAGE = 50;/);
  assert.match(workspace, /Search unit or primary tenant/);
  assert.match(workspace, /\{count\} of \{units\.length\} participating/);
  assert.match(workspace, /<tr key=\{id\}/);
});

test("financial roles are least privilege and collectors cannot verify or reconcile", () => {
  const collector = actions.match(/collector: \[([^\]]*)\]/)?.[1] ?? "";
  assert.match(collector, /cash\.receive/);
  assert.doesNotMatch(collector, /transfers\.confirm|cash\.reconcile|config\.manage|opening\./);
  const admin = actions.match(/financial_admin: \[([^\]]*)\]/)?.[1] ?? "";
  const treasurer = actions.match(/treasurer: \[([^\]]*)\]/)?.[1] ?? "";
  // Preparing and approving opening balances belong to different roles.
  assert.match(admin, /opening\.manage/);
  assert.doesNotMatch(admin, /opening\.approve|opening\.post/);
  assert.match(treasurer, /opening\.approve/);
  assert.doesNotMatch(treasurer, /opening\.manage|config\.manage/);
  for (const role of ["None", "Financial administrator", "Treasurer", "Collector"]) assert.match(workspace, new RegExp(role));
});

test("opening balances: explicit decision, cutoff, evidence and protected published balances", () => {
  assert.match(workspace, /Start from zero/);
  assert.match(workspace, /Existing balances/);
  assert.match(workspace, /name="cutoffDate"/);
  assert.match(workspace, /Evidence reference/);
  assert.match(workspace, /Published balance · protected/);
  assert.match(actions, /entry_billing_console_set_opening_decision_v1/);
});

test("activation is blocked in the UI while requirements are pending, and enforced by ENTRY", () => {
  assert.match(workspace, /disabled=\{active \? !confirmed : !\(complete && confirmed\)\}/);
  assert.match(workspace, /Activation is blocked until these requirements are complete/);
  assert.match(actions, /billing_opening_pending/);
  assert.match(actions, /billing_units_required/);
});

test("Set up Finance keeps its arrow on the same line", () => {
  assert.match(workspace, /const buttonClass = "inline-flex[^"]*whitespace-nowrap/);
});

test("R7-R4: security staff cannot be given a financial role from Console", () => {
  assert.match(workspace, /data-testid="guard-no-financial-access"/);
  assert.match(workspace, /Security staff cannot hold financial roles/);
  assert.match(actions, /guard_financial_access_forbidden/);
});

test("R7-R4: the existing Community projects switch calls the certified ENTRY contract", () => {
  assert.match(workspace, /function ProjectsToggle/);
  assert.match(workspace, /<ProjectsToggle communityId=\{communityId\} checked=\{settings\.projects_enabled===true\}/);
  assert.match(actions, /entry_billing_console_set_projects_enabled_v1/);
});

test("R7-R4: module name, personnel counter and disabled vs pending", () => {
  assert.match(workspace, /ENTRY Finanzas setup/);
  assert.doesNotMatch(workspace, /Back to Finance<|"Set up Finance"/);
  // Residents hold a financial membership but are not financial personnel.
  assert.match(workspace, /staffCount=\{personnel\.length\}/);
  assert.match(workspace, /residents not counted/);
  // A module never configured shows "Setup pending", not "Disabled"; unavailable capabilities say so.
  assert.match(workspace, /Setup pending/);
  assert.match(workspace, /value="Not available"/);
  assert.doesNotMatch(workspace, /copy="Future capability; not enabled\." value="Pending"/);
  // The open setup step survives a save and a reload.
  assert.match(workspace, /sessionStorage\.setItem\(navKey/);
});
