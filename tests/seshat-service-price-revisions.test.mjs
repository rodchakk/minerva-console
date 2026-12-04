import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { groupClientServiceTerms, nextPriceChangeDate } from "../features/seshat/servicePriceRevisions.ts";

test("Andalucia retains the first-of-month cycle", () => {
  assert.equal(nextPriceChangeDate("2026-11-01", "monthly", "2026-12-04"), "2027-01-01");
  assert.equal(nextPriceChangeDate("2026-11-01", "monthly", "2027-01-01"), "2027-02-01");
});
test("cadences preserve the anchor and avoid clipped month-end revisions", () => {
  assert.equal(nextPriceChangeDate("2026-01-31", "monthly", "2026-02-01"), "2026-03-31");
  assert.equal(nextPriceChangeDate("2026-01-01", "quarterly", "2026-12-04"), "2027-01-01");
  assert.equal(nextPriceChangeDate("2026-11-02", "weekly", "2026-12-04"), "2026-12-07");
  assert.equal(nextPriceChangeDate("2026-01-01", "one_time", "2026-12-04"), "");
});
test("a successor is one service and future price is not shown as current", () => {
  const old = { id: "old", start_date: "2026-10-01", end_date: "2026-12-31", price: 2997 };
  const next = { id: "new", supersedes_client_service_id: "old", start_date: "2027-01-01", end_date: null, price: 2917 };
  const independent = { id: "separate", start_date: "2026-12-01" };
  const before = groupClientServiceTerms([next, independent, old], "2026-12-04");
  assert.equal(before.length, 2);
  const group = before.find((g) => g.root.id === "old");
  assert.equal(group.current.price, 2997);
  assert.equal(group.hasSuccessor, true);
  assert.equal(group.scheduled.price, 2917);
  assert.equal(group.scheduled.start_date, "2027-01-01");
  assert.deepEqual(group.terms.map((t) => t.id), ["old", "new"]);
  const after = groupClientServiceTerms([next, old], "2027-01-01");
  assert.equal(after[0].current.price, 2917);
  assert.equal(after[0].hasSuccessor, false);
  assert.equal(after[0].scheduled, null);
});
test("console sends the atomic RPC and respects business currency", () => {
  const source = readFileSync("features/seshat/SeshatWorkspace.tsx", "utf8");
  assert.match(source, /rpc<string>\("change_client_service_price"/);
  assert.match(source, /p_expected_price: Number\(service.price\)/);
  assert.match(source, /p_effective_date: effectiveDate/);
  assert.match(source, /item.agreed_currency \?\? defaultCurrency \?\? "USD"/);
  assert.match(source, /readOnly=\{lockedPrice\}/);
});

test("scheduled terms retain visible configuration without unlocking historic edits", () => {
  const source = readFileSync("features/seshat/SeshatWorkspace.tsx", "utf8");
  assert.match(source, /scheduled \? "Current: " : ""/);
  assert.match(source, /Scheduled: \{money\(scheduled.price \* scheduled.quantity/);
  assert.match(source, /\{scheduled.start_date\}/);
  assert.match(source, /hasSuccessor \|\| ended \? \([\s\S]*?<ClientServiceTermDetails/);
  assert.match(source, /title="Scheduled service details"/);
  assert.match(source, /!hasSuccessor && !ended \? \([\s\S]*?<ClientServiceForm/);
  const details = source.slice(source.indexOf("function ClientServiceTermDetails"), source.indexOf("function ClientServiceForm"));
  for (const field of ["Catalog service", "Name", "Unit price", "Quantity", "Frequency", "Start date", "End date", "Auto invoice start", "Invoice description", "Notes", "Active", "Auto Invoice"]) {
    assert.ok(details.includes('"'+field+'"'), field + " must remain visible");
  }
  assert.doesNotMatch(details, /onSubmit|\.rpc\(|\.update\(/);
});
