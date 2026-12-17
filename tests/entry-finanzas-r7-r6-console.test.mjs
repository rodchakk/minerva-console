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
