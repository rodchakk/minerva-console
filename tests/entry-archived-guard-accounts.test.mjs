import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = path => readFileSync(path, "utf8");

test("archive is opt-in and operational counts exclude it", () => {
  const client = read("features/entry/users/CommunityUsersClient.tsx");
  const queries = read("features/entry/users/queries.ts");
  const detail = read("features/entry/communities/detailQueries.ts");
  assert.match(client, /operationalUsers = users\.filter\(\(user\) => !user\.isArchived\)/);
  assert.match(client, /scopeUsers = statusFilter === "archived" \? archivedUsers : operationalUsers/);
  assert.match(client, /value=\{operationalUsers\.length\}/);
  assert.match(queries, /users,\s+archivedUsers,/);
  assert.match(queries, /sa_list_archived_community_users_v1/);
  assert.match(detail, /archivedUserIds\.has\(userId\)/);
});
test("archive mutations remain behind superadmin and preview write checks", () => {
  const actions = read("features/entry/users/communityUserActions.ts");
  const client = read("features/entry/users/CommunityUsersClient.tsx");
  assert.match(actions, /setCommunityUserArchivedAction[\s\S]*await requireSuperadmin\(\)[\s\S]*getEntryPreviewReadOnlyError\(\)[\s\S]*sa_set_community_user_archived_v1/);
  assert.match(client, /selectedUser\.role === "GUARD" && !selectedUser\.isActive/);
  assert.match(client, /Restore as inactive/);
  assert.match(client, /isArchived: archived, isActive: false/);
});
test("archive migration preserves records and blocks active archived access", () => {
  const migration = read("supabase/migrations/20261218013714_entry_archive_inactive_guard_accounts.sql");
  assert.match(migration, /profiles_archived_guard_inactive_check/);
  assert.match(migration, /enforce_archived_guard_membership_v1/);
  assert.match(migration, /Superadmin access required/);
  assert.match(migration, /sa_list_archived_community_users_v1/);
  assert.match(migration, /p\.archived_at is null/);
  assert.match(migration, /grant execute on function public\.sa_set_community_user_archived_v1\(uuid,uuid,boolean\) to authenticated/);
  assert.doesNotMatch(migration, /\bdelete from\s+(auth\.users|public\.profiles|public\.community_members)/i);
});
