import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("review is preview-only and uses synthetic adapter, not DB calls",()=>{
 const page=read("app/(console)/products/entry/directory-review/page.tsx"),review=read("features/entry/users/DirectoryReview.tsx");
 assert.match(page,/VERCEL_ENV!=="preview"/);
 assert.match(page,/notFound\(\)/);
 assert.match(review,/SYNTHETIC REVIEW/);
 assert.match(review,/adapter=\{adapter\}/);
 assert.doesNotMatch(review,/createAdminClient|createClient\(|\.rpc\(|fetch\(/);
});
