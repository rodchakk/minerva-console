import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function read(path) {
  return readFileSync(path, "utf8");
}

test("Community Directory replaces the legacy Units page shell", () => {
  const page = read("app/(console)/products/entry/communities/[communityId]/units/page.tsx");
  const workspace = read("features/entry/communities/CommunityDirectoryWorkspace.tsx");

  assert.match(page, /CommunityDirectoryWorkspace/);
  assert.match(workspace, /Community Directory/);
  assert.match(workspace, /ENTRY DIRECTORY/);
  assert.match(workspace, /Units & households/);
  assert.doesNotMatch(workspace, />Units<\/h1>/);
});

test("Community Directory keeps table-first discovery with a fixed drawer", () => {
  const source = read("features/entry/communities/CommunityDirectoryWorkspace.tsx");

  assert.match(source, /select a row for details/);
  assert.match(source, /fixed bottom-5 right-5 top-\[76px\]/);
  assert.match(source, /w-\[440px\]/);
  assert.match(source, /Unit overview/);
  assert.match(source, /Household/);
  assert.match(source, /Operational context/);
  assert.match(source, /Recommended next action/);
  assert.match(source, /Open unit details/);
  assert.match(source, /Activation queue/);
});

test("Community Directory preserves operational actions and moves secondary actions into More", () => {
  const source = read("features/entry/communities/CommunityDirectoryWorkspace.tsx");

  assert.match(source, /Back to community/);
  assert.match(source, /ResidentQuickCreate/);
  assert.match(source, /MoreHorizontal/);
  assert.match(source, /Activation queue/);
  assert.match(source, /Add unit/);
  assert.match(source, /Manage \/ delete units/);
  assert.match(source, /UnitBulkDeleteManager/);
});

test("Community Directory uses compact filters and Escape dismissal", () => {
  const source = read("features/entry/communities/CommunityDirectoryWorkspace.tsx");

  assert.match(source, /Filter directory/);
  assert.match(source, /Pending activation/);
  assert.match(source, /event\.key !== "Escape"/);
  assert.match(source, /setFilterOpen\(false\)/);
  assert.match(source, /setMoreOpen\(false\)/);
  assert.match(source, /setSelectedId\(null\)/);
});

test("Community Directory uses the approved full-bleed ENTRY visual system", () => {
  const source = read("features/entry/communities/CommunityDirectoryWorkspace.tsx");

  assert.match(source, /-mx-4 -my-4/);
  assert.match(source, /bg-\[#2E2936\]/);
  assert.match(source, /bg-\[#24202B\]/);
  assert.match(source, /bg-\[#1F1B26\]/);
  assert.match(source, /border-\[#141119\]/);
  assert.match(source, /bg-\[#7553FF\]/);
  assert.match(source, /border-\[#120539\]/);
  assert.match(source, /focus:shadow-\[inset_0_1px_0_#141119,0_0_0_2px_#7553FF\]/);
});

test("Unit manager supports reusable menu trigger without removing delete protections", () => {
  const source = read("features/entry/communities/UnitBulkDeleteManager.tsx");

  assert.match(source, /triggerClassName\?: string/);
  assert.match(source, /triggerLabel\?: string/);
  assert.match(source, /wrapperClassName\?: string/);
  assert.match(source, /deleteCommunityUnitsAction/);
  assert.match(source, /Only empty units can be deleted/);
  assert.match(source, /onCancel=\{event => \{ event\.preventDefault\(\); closeManager\(\); \}\}/);
});

test("Community Directory marks the titular as Primary resident in the drawer", () => {
  const source = read("features/entry/communities/CommunityDirectoryWorkspace.tsx");

  assert.match(source, /Primary resident/);
  assert.match(source, /resident\.userId === selectedUnit\.primaryResidentId/);
  assert.match(source, /selectedUnit\.primaryResidentName/);
});

test("Community Directory keeps chrome fixed and scrolls only table data on desktop", () => {
  const source = read("features/entry/communities/CommunityDirectoryWorkspace.tsx");

  assert.match(source, /desktopWorkspaceHeight/);
  assert.match(source, /getBoundingClientRect\(\)\.top/);
  assert.match(source, /window\.innerHeight - top - 16/);
  assert.match(source, /lg:overflow-hidden/);
  assert.match(source, /lg:h-full lg:min-h-0/);
  assert.match(source, /lg:min-h-0/);
  assert.match(source, /overflow-auto overscroll-contain/);
  assert.match(source, /\[touch-action:pan-y\]/);
});


test("Units route layout does not render duplicate management chrome", () => {
  const source = read("app/(console)/products/entry/communities/[communityId]/units/layout.tsx");

  assert.doesNotMatch(source, /UnitBulkDeleteManager/);
  assert.doesNotMatch(source, /createClient/);
  assert.match(source, /return children/);
});


test("More opens unit deletion manager outside the dismissible menu", () => {
  const workspace = read("features/entry/communities/CommunityDirectoryWorkspace.tsx");
  const manager = read("features/entry/communities/UnitBulkDeleteManager.tsx");
  const menu = workspace.slice(workspace.indexOf("{moreOpen ? ("), workspace.indexOf("{createdUnitMessage ? ("));
  assert.match(menu, /setMoreOpen\(false\);\s*setDeleteManagerOpen\(true\)/);
  assert.doesNotMatch(menu, /<UnitBulkDeleteManager/);
  assert.match(workspace, /<UnitBulkDeleteManager[\s\S]*?open=\{deleteManagerOpen\}[\s\S]*?onOpenChange=\{setDeleteManagerOpen\}[\s\S]*?hideTrigger/);
  assert.match(manager, /const open = controlledOpen \?\? internalOpen/);
  assert.match(manager, /onOpenChange\?\.\(next\)/);
  assert.match(manager, /role="dialog" aria-modal="true"/);
  assert.doesNotMatch(manager, /window\.confirm/);
  assert.match(manager, /role="alertdialog"/);
  assert.match(manager, /deleteCommunityUnitsAction\(\{ communityId, houseIds \}\)/);
});


test("approved unit deletion modal has stable dimensions, semantic feedback and explicit confirmation", () => {
  const source = read("features/entry/communities/UnitBulkDeleteManager.tsx");
  assert.match(source, /max-w-\[780px\]/);
  assert.match(source, /max-w-\[450px\]/);
  assert.match(source, /bg-\[#24202B\]/);
  assert.match(source, /bg-\[#3B252F\]/);
  assert.match(source, /feedback.kind === "success"/);
  assert.doesNotMatch(source, /message\.includes/);
  const request = source.slice(source.indexOf("function requestDeletion"),source.indexOf("function confirmDeletion"));
  assert.match(request, /setConfirmation\(targets.map/);
  assert.doesNotMatch(request, /deleteCommunityUnitsAction/);
  const confirm = source.slice(source.indexOf("function confirmDeletion"),source.indexOf("  if (!open &&"));
  assert.match(confirm, /confirmation.map\(unit => unit.id\)/);
  assert.match(confirm, /deleteCommunityUnitsAction\(\{ communityId, houseIds \}\)/);
  assert.match(confirm, /submitting.current = true/);
  assert.match(confirm, /result.deletedCount !== houseIds.length/);
  assert.match(source, /confirmCancelRef.current\?\.focus\(\)/);
});
