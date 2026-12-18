import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import ts from "typescript";

// Behavioral coverage: runs the real review modules with fictitious households.
const root = process.cwd();
const nodeRequire = createRequire(import.meta.url);

function load(path, stubs = {}) {
  const source = readFileSync(join(root, `${path}.ts`), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const loadedModule = { exports: {} };
  const requireModule = (id) => {
    if (id in stubs) return stubs[id];
    if (id.startsWith("@/")) return load(id.slice(2), stubs);
    return nodeRequire(id);
  };
  new Function("module", "exports", "require", outputText)(
    loadedModule,
    loadedModule.exports,
    requireModule,
  );
  return loadedModule.exports;
}

const review = "features/entry/communityRegistration/review";
const completeness = load(`${review}/completeness`);
const contact = load(`${review}/residentContact`);

const ana = {
  email: "ana@example.test",
  fullName: "Ana Prueba",
  phone: "99990001",
  position: 1,
};
const unit = (overrides = {}) => ({
  reference: null,
  residents: [ana],
  unitLabel: "Casa Ficticia 1",
  ...overrides,
});

test("a complete household without reference has nothing missing", () => {
  for (const reference of [null, "", "   "]) {
    const household = unit({ reference });
    assert.deepEqual(completeness.getUnitMissingFields(household), []);
    assert.deepEqual(contact.buildResidentContactIssues(household), []);
  }
  assert.equal(
    completeness.summarizeRegistrationCompleteness([unit(), unit()])
      .missingFieldCount,
    0,
  );
});

test("a household with reference stays complete", () => {
  assert.deepEqual(
    completeness.getUnitMissingFields(unit({ reference: "Frente al parque" })),
    [],
  );
});

test("other mandatory data is still reported, with or without reference", () => {
  const residents = [
    { email: null, fullName: "Beto Prueba", phone: null, position: 1 },
    { email: "no-es-correo", fullName: "X", phone: "99990002", position: 2 },
  ];

  for (const reference of [null, "Frente al parque"]) {
    const household = unit({ reference, residents });
    assert.deepEqual(
      completeness
        .getUnitMissingFields(household)
        .map((field) => `${field.residentPosition}:${field.code}`),
      ["1:email", "1:phone", "2:full_name", "2:email"],
    );

    const issues = contact.buildResidentContactIssues(household);
    const message = contact.buildResidentContactMessage({
      communityName: "Paradis",
      issues,
      unitLabel: household.unitLabel,
    });
    assert.equal(issues.length, 4);
    assert.match(message, /Beto Prueba — correo electrónico/);
    assert.match(message, /Beto Prueba — número de teléfono/);
    assert.match(message, /correo electrónico válido/);
    assert.match(message, /nombre completo/);
    assert.doesNotMatch(message, /referencia|ubicación/i);
  }
});

test("contact events recorded with the old reference issue stay comparable", async () => {
  const rows = [
    { campaign_unit_id: "u1", issue_signature: "resident:1:email|unit:reference" },
    { campaign_unit_id: "u2", issue_signature: "unit:reference" },
    { campaign_unit_id: "u3", issue_signature: "resident:1:phone" },
  ].map((row, index) => ({
    contacted_at: "2026-12-01T00:00:00Z",
    id: `event-${index}`,
    recipient_name_snapshot: "Ana Prueba",
    recipient_phone_snapshot: "50499990001",
    ...row,
  }));
  const query = {
    eq: () => query,
    limit: async () => ({ data: rows, error: null }),
    order: () => query,
    select: () => query,
  };
  const queries = load(`${review}/contactQueries`, {
    "@/features/auth/requireSuperadmin": { requireSuperadmin: async () => ({}) },
    "@/lib/supabase/admin": { createAdminClient: () => ({ from: () => query }) },
    "server-only": {},
  });
  const statuses = await queries.getCommunityRegistrationLatestContactStatuses(
    "campaign",
    "community",
  );
  const signatures = statuses.map((event) => event.issueSignature);

  // The reference-only event is kept in the history, with no pending issue.
  assert.deepEqual(signatures, ["resident:1:email", "", "resident:1:phone"]);
  assert.equal(
    signatures[0],
    contact.buildResidentContactIssueSignature(
      contact.buildResidentContactIssues(
        unit({ residents: [{ ...ana, email: null }] }),
      ),
    ),
  );
});
