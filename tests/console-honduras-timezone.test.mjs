import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { consoleDateTimeFormatter, formatConsoleCalendarDate, CONSOLE_TIME_ZONE } from "../lib/consoleDateTime.ts";
const value="2026-11-29T00:22:00Z";
test("reported access time is November 28 at 6:22 PM in Honduras",()=>{
  assert.equal(CONSOLE_TIME_ZONE,"America/Tegucigalpa");
  const parts=Object.fromEntries(consoleDateTimeFormatter("en-US",{dateStyle:"medium",timeStyle:"short"}).formatToParts(new Date(value)).map(p=>[p.type,p.value]));
  assert.equal(parts.day,"28"); assert.equal(parts.month,"Nov"); assert.equal(parts.hour,"6"); assert.equal(parts.minute,"22"); assert.equal(parts.dayPeriod,"PM");
});
test("calendar dates do not shift and timestamp dates do",()=>{
  assert.equal(formatConsoleCalendarDate("2026-11-29"),"Nov 29, 2026");
  assert.equal(formatConsoleCalendarDate(value),"Nov 28, 2026");
  assert.equal(formatConsoleCalendarDate("invalid"),"invalid");
});
test("display stays independent of host timezone in summer and winter",()=>{
  const moduleUrl=new URL("../lib/consoleDateTime.ts",import.meta.url).href;
  const script=`import {consoleDateTimeFormatter as f} from ${JSON.stringify(moduleUrl)}; const x=f("en-US",{dateStyle:"medium",timeStyle:"short"}); console.log(JSON.stringify(["2026-06-01T00:22:00Z","2026-11-29T00:22:00Z"].map(t=>x.format(new Date(t)))))`;
  const results=["UTC","America/Tegucigalpa","Asia/Tokyo","America/New_York"].map(TZ=>execFileSync(process.execPath,["--input-type=module","-e",script],{env:{...process.env,TZ},encoding:"utf8"}).trim());
  assert.ok(results.every(r=>r===results[0]));
  assert.deepEqual(JSON.parse(results[0]),["May 31, 2026, 6:22 PM","Nov 28, 2026, 6:22 PM"]);
});
test("changed display surfaces use the common formatter",()=>{
  for(const path of ["features/entry/communities/detailQueries.ts","features/entry/users/UserSearch.tsx","features/entry/communities/activityQueries.ts","features/entry/operations/OperationalActivityFeed.tsx","features/entry/communityRegistration/review/ReviewWorkspace.tsx","app/(console)/products/entry/observability/page.tsx","app/(console)/products/entry/observability/diagnostics/page.tsx","features/entry/observability/NotificationObservabilityDrilldown.tsx","features/entry/observability/NotificationWorkerHealthPanel.tsx","features/entry/support/SupportConversation.tsx","features/entry/field/FieldTicketChat.tsx","features/entry/communities/CommunityUnitDetailWorkspace.tsx","app/(console)/products/entry/tickets/page.tsx","app/(console)/products/entry/tickets/[ticketId]/page.tsx","features/entry/outrider/internal/OutriderDetailWorkspace.tsx","features/entry/outrider/internal/OutriderWorkspace.tsx","features/entry/communityRegistration/review/ConfirmationReportDrawer.tsx"]){
    const content=readFileSync(new URL("../"+path,import.meta.url),"utf8");
    assert.match(content,/from "@\/lib\/consoleDateTime"/,path);
    assert.doesNotMatch(content,/new Intl\.DateTimeFormat\(|date\.toLocaleString\(/,path);
  }
});
