import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
const read = path => readFileSync(new URL("../" + path, import.meta.url),"utf8");
const search = read("features/entry/users/UserSearch.tsx");
const units = read("features/entry/users/globalUnitActions.ts");
const drawer = read("features/entry/users/GlobalUnitDrawer.tsx");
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

test("production directory has no critical actions or review route links", () => {
  const page = read("app/(console)/products/entry/users/page.tsx");
  for (const source of [page, search, drawer, units]) {
    assert.doesNotMatch(source, /DirectoryCriticalActions|directoryLifecycleActions|directory-review|entry_directory_(delete|transfer)_|Delete (unit|account)|Transfer community/);
  }
  for (const path of [
    "../features/entry/users/directoryLifecycleActions.ts",
    "../features/entry/users/DirectoryCriticalActions.tsx",
    "../app/(console)/products/entry/directory-review/page.tsx",
  ]) {
    assert.throws(() => readFileSync(new URL(path, import.meta.url)), { code: "ENOENT" });
  }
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
