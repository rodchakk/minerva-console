import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../"+path,import.meta.url),"utf8");
const actions=read("features/entry/users/directoryLifecycleActions.ts");
const ui=read("features/entry/users/DirectoryCriticalActions.tsx");
const search=read("features/entry/users/UserSearch.tsx");
const sql=read("supabase/tests/candidates/entry_directory_lifecycle_v3.sql");
test("new destructive actions cannot run against hosted Supabase or Preview",()=>{
  assert.match(actions,/ENTRY_DIRECTORY_LIFECYCLE_LAB !== "1"/);
  assert.match(actions,/getEntryPreviewReadOnlyError\(\)/);
  assert.match(actions,/"127\.0\.0\.1","localhost","\[::1\]"/);
  assert.match(actions,/await requireSuperadmin\(\)/);
  assert.match(actions,/confirmation!=="DELETE"/);
  assert.match(actions,/confirmation!=="TRANSFER"/);
});
test("V3 hides unavailable deletion and keeps critical operations separate",()=>{
  assert.match(ui,/caps\.deleteEligible && <button/);
  assert.match(ui,/caps\.transferEligible && <button/);
  assert.match(search,/label: "Critical actions"/);
  assert.match(search,/userTab === "operational"/);
  assert.match(search,/userTab === "critical"/);
});
test("private transfer keeps history and only moves residents",()=>{
  assert.match(sql,/cm\.role::text='RESIDENT'/);
  assert.match(sql,/update public\.community_members set is_active=false/);
  assert.match(sql,/delete from auth\.sessions where user_id=p_user_id/);
  assert.match(sql,/revoke all on function entry_lifecycle_private\.transfer_resident/);
  assert.doesNotMatch(sql,/delete from public\.visit_passes/);
});

test("coordinated lifecycle protects private closure evidence and outstanding frequent movements",()=>{
  assert.match(sql,/c\.relname in \('visit_admin_closures_v1','visit_additional_closures_v1'\)/);
  assert.match(sql,/has_unresolved_frequent_movements\(p_origin,p_user_id\)/);
  assert.match(sql,/revoked_by=coalesce\(revoked_by,\(select p\.user_id from public\.profiles p where p\.user_id=actor\)\)/);
});
