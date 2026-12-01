import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
const read = path => readFileSync(new URL("../" + path, import.meta.url),"utf8");
const search = read("features/entry/users/UserSearch.tsx");
const units = read("features/entry/users/globalUnitActions.ts");
const drawer = read("features/entry/users/GlobalUnitDrawer.tsx");
const matching = read("features/entry/users/searchMatching.ts");
function loadMatching(ts) {
  const exports = {};
  runInNewContext(ts.transpileModule(matching, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports });
  return exports;
}
test("global unit search does not depend on a resident account",()=>{
  assert.match(units,/from\("houses"\)/);
  assert.match(units,/await requireSuperadmin\(\)/);
  assert.match(units,/\.ilike\(field, pattern\)/);
  assert.match(search,/\["units", "Units", unitResults.length\]/);
  assert.match(search,/visibleUnits.map/);
});
test("only one drawer is visible; unit details are scoped",()=>{
  assert.match(search,/selectedUser\?\.source === "account" && !selectedUnit/);
  assert.match(units,/getCommunityUnitDetailPageData\(communityId, unitId\)/);
  assert.match(drawer,/onOpenUnit=\{openUnit\}/);
});
test("V3 unit overview and operational remain small; actions are separated",()=>{
  for(const label of ["Overview","Household","Operational","Unit connections","Actions"]) assert.ok(drawer.includes(label));
  assert.match(drawer,/title="Operational context"/);
  assert.doesNotMatch(drawer,/Dependency inspection|Review permanent deletion/);
  assert.match(drawer,/CommunityUnitQuickActions/);
  assert.match(drawer,/UnitRelationshipsPanel/);
});

test("unit drawer has room for five tabs and compact connections omit the duplicated header",()=>{
  const panel=read("features/entry/communities/UnitRelationshipsPanel.tsx");
  assert.match(drawer,/w-\[640px\]/);
  assert.match(panel,/if \(compact\) return content/);
  assert.match(panel,/\{!compact && <details/);
});

test("Global Search responsible contact picker uses search without page navigation",()=>{
  const panel=read("features/entry/communities/UnitRelationshipsPanel.tsx");
  assert.match(panel,/\{!compact && !personSearch && \(personPage > 0 \|\| hasMorePeople\)/);
  assert.match(panel,/compact && hasMorePeople/);
  assert.match(panel,/searchCommunityMemberOptions\(communityId, personSearch, 0\)/);
  assert.match(panel,/action: "assign_responsible"/);
  assert.match(panel,/action: "remove_responsible"/);
});

test("phase 2 stays lab-only while production keeps the approved V3.1 search", () => {
  const page = read("app/(console)/products/entry/users/page.tsx");
  const lifecycle = read("features/entry/users/directoryLifecycleActions.ts");
  const review = read("app/(console)/products/entry/directory-review/page.tsx");
  assert.match(page, /VERCEL_ENV === "preview"/);
  assert.match(review, /VERCEL_ENV!=="preview"/);
  assert.match(lifecycle, /ENTRY_DIRECTORY_LIFECYCLE_LAB !== "1"/);
  assert.match(lifecycle, /getEntryPreviewReadOnlyError\(\)/);
  assert.match(lifecycle, /VERCEL_ENV === "production"/);
  assert.match(lifecycle, /"127\.0\.0\.1","localhost","\[::1\]"/);
  assert.match(search, /consoleDateTimeFormatter/);
  assert.match(units, /safeSearchQuery/);
  assert.match(units, /unitMatchScore/);
});


test("direct account navigation requires a membership and keeps the linked community scope", async () => {
  const require = createRequire(import.meta.url);
  const ts = require("typescript");
  const communityId = "10000000-0000-4000-8000-000000000001";
  const profileCommunityId = "10000000-0000-4000-8000-000000000002";
  const profileHouseId = "20000000-0000-4000-8000-000000000001";
  const linkedHouseId = "20000000-0000-4000-8000-000000000002";
  const userId = "30000000-0000-4000-8000-000000000001";

  let member = true;
  let authorized = true;
  const calls = [];
  const db = {
    from(table) {
      const filters = {};
      calls.push({ table, filters });
      const query = {
        select: () => query,
        eq(field, value) { filters[field] = value; return query; },
        async maybeSingle() {
          const rows = {
            community_members: member ? { role: "RESIDENT", is_active: true } : null,
            profiles: { community_id: profileCommunityId, house_id: profileHouseId, full_name: "Synthetic Contact" },
            communities: { name: "Linked community" },
            houses: { house_label: "Linked unit" },
          };
          return { data: rows[table], error: null };
        },
        then(resolve, reject) {
          return Promise.resolve({ data: [{ house_id: linkedHouseId }], error: null }).then(resolve, reject);
        },
      };
      return query;
    },
    auth: { admin: { async getUserById(id) {
      calls.push({ table: "auth", filters: { user_id: id } });
      return { data: { user: { email: "contact@example.invalid" } }, error: null };
    } } },
  };
  const stubs = {
    "@/features/auth/requireSuperadmin": { async requireSuperadmin() { if (!authorized) throw Error("Forbidden"); } },
    "@/lib/supabase/admin": { createAdminClient: () => db },
    "@/lib/supabase/utils": { coerceString: (value, fallback = "") => typeof value === "string" ? value : fallback, coerceBoolean: Boolean },
    "@/features/entry/communities/detailQueries": {},
    "@/features/entry/communities/unitRelationshipActions": {},
    "./searchMatching": loadMatching(ts),
  };
  const code = ts.transpileModule(units, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  runInNewContext(code, { exports, require(name) { assert.ok(stubs[name], name); return stubs[name]; } });
  const account = await exports.getGlobalAccountByIdAction(communityId, userId);
  assert.equal(account.communityId, communityId);
  assert.equal(account.houseId, linkedHouseId);
  assert.equal(account.isPrimary, true);
  assert.deepEqual(calls.find(call => call.table === "houses").filters, { id: linkedHouseId, community_id: communityId });

  member = false;
  calls.length = 0;
  assert.equal(await exports.getGlobalAccountByIdAction(communityId, userId), null);
  assert.deepEqual(calls, [{ table: "community_members", filters: { community_id: communityId, user_id: userId } }]);

  authorized = false;
  calls.length = 0;
  await assert.rejects(exports.getGlobalAccountByIdAction(communityId, userId), { message: "Forbidden" });
  assert.equal(calls.length, 0);
});


test("smart search treats unit punctuation and case as equivalent and ranks the exact code first", () => {
  const ts = createRequire(import.meta.url)("typescript");
  const { searchProbes, unitMatchScore, isUnitQuery } = loadMatching(ts);
  for (const query of ["Casa #1495", "Casa 1495", "1495", "casa1495", "#1495", "CASA 1495"]) {
    assert.ok(isUnitQuery(query), query);
    assert.ok(searchProbes(query).includes("1495"), query);
    assert.ok(unitMatchScore(query, "Casa #1495") >= 110, query);
    assert.ok(unitMatchScore(query, "Casa #1495") > unitMatchScore(query, "Casa #14950"), query);
    assert.equal(unitMatchScore(query, "Casa #1496"), 0, query);
  }
  for (const query of ["A02", "A-02", "Apartamento A-02"]) {
    assert.ok(unitMatchScore(query, "Apartamento A-02") >= 110);
    assert.equal(unitMatchScore(query, "Apartamento B-02"), 0);
    assert.ok(searchProbes(query).includes("a%02"));
  }
  assert.equal(unitMatchScore("1495", "Casa #01495"), 0);
});

test("smart search handles accent folding, reordered names, formatted phones and user wildcards", () => {
  const { searchProbes, textMatchScore, phoneMatchScore, safeSearchQuery } = loadMatching(createRequire(import.meta.url)("typescript"));
  assert.ok(textMatchScore("Garcia Jose", "José García") > 0);
  assert.ok(textMatchScore("Carlos Martinez", "Carlos Alberto Martínez") > 0);
  assert.ok(textMatchScore("andalucia", "Residencial Andalucía") > 0);
  assert.ok(searchProbes("Jose Garcia").includes("g_rc__"));
  assert.ok(phoneMatchScore("99991234", "+504 9999-1234") > 0);
  assert.ok(searchProbes("99991234").includes("9%9%9%9%1%2%3%4"));
  assert.equal(safeSearchQuery("%_,()"), "");
  assert.equal(textMatchScore("Garcia Jose", "José Pérez"), 0);
});

test("unit search queries the backend with generated probes and deduplicates/ranks real candidates", async () => {
  const ts = createRequire(import.meta.url)("typescript");
  const houses = [
    { id: "partial", community_id: "c1", house_label: "Casa #14950", is_active: true },
    { id: "exact", community_id: "c1", house_label: "Casa #1495", is_active: true },
    { id: "other", community_id: "c1", house_label: "Casa #1496", is_active: true },
  ];
  const communities = [{ id: "c1", name: "Synthetic Community", city: "Test City" }];
  let authorized = true;
  let calls = 0;
  const db = { from(table) {
    calls++;
    let rows = table === "houses" ? houses : communities;
    const q = {
      select: () => q,
      ilike(field, pattern) {
        const re = new RegExp("^" + pattern.split("%").map(part => part.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&").replace(/_/g, ".")).join(".*") + "$", "i");
        rows = rows.filter(row => re.test(String(row[field] ?? "")));
        return q;
      },
      in(field, values) { rows = rows.filter(row => values.includes(row[field])); return q; },
      order: () => q,
      limit(n) { rows = rows.slice(0,n); return q; },
      then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve,reject); },
    };
    return q;
  } };
  const stubs = {
    "@/features/auth/requireSuperadmin": { async requireSuperadmin() { if (!authorized) throw Error("Forbidden"); } },
    "@/lib/supabase/admin": { createAdminClient: () => db },
    "@/lib/supabase/utils": {},
    "@/features/entry/communities/detailQueries": {},
    "@/features/entry/communities/unitRelationshipActions": {},
    "./searchMatching": loadMatching(ts),
  };
  const exports = {};
  runInNewContext(ts.transpileModule(units, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require(name) { assert.ok(stubs[name], name); return stubs[name]; } });
  for (const query of ["Casa 1495", "Casa #1495", "1495", "casa1495", "#1495"]) {
    const result = await exports.searchGlobalUnitsAction(query);
    assert.equal(result.error, undefined);
    assert.equal(result.units[0].id, "exact");
    assert.equal(result.units.filter(unit => unit.id === "exact").length, 1);
    assert.ok(!result.units.some(unit => unit.id === "other"));
  }
  authorized = false;
  calls = 0;
  await assert.rejects(exports.searchGlobalUnitsAction("1495"), { message: "Forbidden" });
  assert.equal(calls, 0);
});
