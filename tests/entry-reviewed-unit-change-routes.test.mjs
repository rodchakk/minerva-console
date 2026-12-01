import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const read=p=>readFileSync(p,"utf8");
test("Unit and community user routes share the reviewed RPC and fail closed",()=>{
 const unit=read("features/entry/communities/UnitResidentActions.tsx");
 const users=read("features/entry/users/CommunityUsersClient.tsx");
 const hook=read("features/entry/users/useReviewedUnitChange.ts");
 for(const source of [unit,users]){
   assert.match(source,/useReviewedUnitChange/);
   assert.match(source,/FrequentAuthorizationReview/);
   assert.match(source,/reviewedMove\.ready/);
   assert.match(source,/reviewedMove\.apply\(\)/);
 }
 assert.match(unit,/toUnassigned \? await moveResidentToUnitAction/);
 assert.match(users,/selectedUser\.houseId!==draft\.houseId/);
 assert.match(users,/disabled=\{Boolean\(selectedUser\.houseId\)/);
 assert.match(hook,/response\?\.key===key/);
 assert.match(hook,/snapshot:review\.snapshot/);
 assert.match(hook,/!review\.blocked/);
 assert.match(hook,/if\(!ready\|\|!mode/);
});
