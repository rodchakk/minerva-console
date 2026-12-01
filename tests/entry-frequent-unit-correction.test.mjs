import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const read=p=>readFileSync(p,"utf8");
test("Global Search requires reviewed reason and uses atomic RPC; legacy unassigned path retained",()=>{
 const ui=read("features/entry/users/UserSearch.tsx");
 assert.match(ui,/reviewedChangeReady/);
 assert.match(ui,/applyFrequentUnitChangeAction/);
 assert.match(ui,/snapshot:currentReview.snapshot/);
 assert.match(ui,/Repair authorizations/);
 assert.match(ui,/resetUnitReview/);
 assert.match(ui,/UNASSIGNED_DESTINATION/);
 assert.match(ui,/authorizationReview\?\.key === reviewKey/);
});
test("Same-residence confirmation and affected authorizations are shown in existing drawer style",()=>{
 const panel=read("features/entry/users/FrequentAuthorizationReview.tsx");
 assert.match(panel,/Resident relocation/);
 assert.match(panel,/Administrative correction/);
 assert.match(panel,/same physical residence/);
 assert.match(panel,/Affected authorizations/);
 assert.match(panel,/Preserve/);
 assert.match(panel,/Revoke/);
});
test("Actions require superadmin, honor preview write lock and use authenticated RPC only",()=>{
 const a=read("features/entry/users/frequentUnitChangeActions.ts");
 assert.match(a,/await requireSuperadmin\(\)/);
 assert.match(a,/getEntryPreviewReadOnlyError\(\)/);
 assert.match(a,/sa_preview_frequent_unit_change_v1/);
 assert.match(a,/sa_apply_frequent_unit_change_v1/);
 assert.match(a,/p_snapshot:input.snapshot/);
 assert.doesNotMatch(a,/createAdminClient|\.from\(/);
});
