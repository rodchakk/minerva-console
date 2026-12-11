import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const remediationDirectory = path.resolve(testDirectory, "..");
const openApiPath = path.join(remediationDirectory, "openapi", "ops-v1.openapi.json");
const fixturesDirectory = path.join(remediationDirectory, "openapi", "fixtures");

const parseJson = async (filePath) => JSON.parse(await readFile(filePath, "utf8"));
const openapi = await parseJson(openApiPath);

const testResults = [];
const test = async (name, body) => {
  try {
    await body();
    testResults.push({ name, ok: true });
    process.stdout.write(`ok ${testResults.length} - ${name}\n`);
  } catch (error) {
    testResults.push({ name, ok: false });
    process.stdout.write(`not ok ${testResults.length} - ${name}\n`);
    process.stdout.write(`${error.stack}\n`);
  }
};

const resolveLocalRef = (document, reference) => {
  assert.match(reference, /^#\//);
  return reference
    .slice(2)
    .split("/")
    .reduce((value, segment) => value[segment.replaceAll("~1", "/").replaceAll("~0", "~")], document);
};

const schemaNameFromRef = (reference) => reference.split("/").at(-1);
const commandConst = (schema) => {
  if (schema.$ref) return commandConst(resolveLocalRef(openapi, schema.$ref));
  return schema.properties?.type?.const;
};

const canonicalize = (value) => {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), "JCS input must contain only finite numbers");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  assert.equal(typeof value, "object");
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(",")}}`;
};

const canonicalHash = (value) => createHash("sha256").update(canonicalize(value), "utf8").digest("hex");
const checkpointSecret = "synthetic-contract-test-key";
const decimalRevisionPattern = /^(0|[1-9][0-9]{0,18})$/;

const mintCheckpoint = (claims) => {
  const payload = Buffer.from(canonicalize({ dtoVersion: "ops-v1", ...claims }), "utf8").toString("base64url");
  const signature = createHmac("sha256", checkpointSecret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
};

const verifyCheckpoint = (token, expected) => {
  const [payload, signature, extra] = token.split(".");
  assert.ok(payload && signature && !extra, "checkpoint shape");
  assert.equal(signature, createHmac("sha256", checkpointSecret).update(payload).digest("base64url"), "checkpoint signature");
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  for (const [key, value] of Object.entries(expected)) assert.equal(claims[key], value, `checkpoint ${key}`);
  assert.match(claims.revision, decimalRevisionPattern);
  return claims;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const validateSubjectRef = (subjectRef) => {
  assert.ok(subjectRef && typeof subjectRef === "object");
  if (subjectRef.kind === "lead") {
    assert.match(subjectRef.leadId, uuidPattern);
    assert.equal(subjectRef.provisionalDiscoveryId, undefined);
    return;
  }
  assert.equal(subjectRef.kind, "provisionalDiscovery");
  assert.match(subjectRef.provisionalDiscoveryId, uuidPattern);
  assert.equal(subjectRef.leadId, undefined);
};

const validateCommandFixture = (envelope, { expectValid = true } = {}) => {
  const failures = [];
  if (!uuidPattern.test(envelope.operationId ?? "")) failures.push("operationId");
  if (Number.isNaN(Date.parse(envelope.issuedAt))) failures.push("issuedAt");
  const command = envelope.command ?? {};
  const supported = new Set(openapi.components.schemas.CommercialCommand.oneOf.map((entry) => commandConst(entry)));
  if (!supported.has(command.type)) failures.push("command.type");
  if ("subjectRef" in command) {
    try { validateSubjectRef(command.subjectRef); } catch { failures.push("subjectRef"); }
  }
  if (["record_visit", "record_discovery_visit"].includes(command.type)) {
    if ("outcome" in command) failures.push("outcome.forbidden");
    if (!["no_system", "existing_system", "unknown"].includes(command.technologyStatus)) failures.push("technologyStatus");
    if (!["good", "neutral", "poor", "unknown"].includes(command.receptivity)) failures.push("receptivity");
    if (!["captured", "denied", "unavailable", "not_requested"].includes(command.locationCapture?.status)) failures.push("locationCapture.status");
    if (command.locationCapture?.status === "captured" && (!Number.isFinite(command.locationCapture.sample?.latitude) || !Number.isFinite(command.locationCapture.sample?.longitude))) failures.push("locationCapture.sample");
    if (command.achievements?.includes("proposal_delivered") && !command.proposalEvidence) failures.push("proposalEvidence");
    if (command.targetCompletion) {
      if (command.targetCompletion.completeTarget !== true) failures.push("targetCompletion.completeTarget");
      if (!uuidPattern.test(command.targetCompletion.targetId ?? "")) failures.push("targetCompletion.targetId");
      if (!decimalRevisionPattern.test(command.targetCompletion.missionExpectedRevision ?? "")) failures.push("targetCompletion.missionExpectedRevision");
      if (!decimalRevisionPattern.test(command.targetCompletion.targetExpectedRevision ?? "")) failures.push("targetCompletion.targetExpectedRevision");
      if (command.missionId !== command.targetCompletion.missionId) failures.push("targetCompletion.missionId");
    }
  }
  if (command.type === "record_discovery_visit" && !uuidPattern.test(command.provisionalDiscoveryId ?? "")) failures.push("provisionalDiscoveryId");
  if (command.type === "record_visit" && !decimalRevisionPattern.test(command.subjectExpectedRevision ?? "")) failures.push("subjectExpectedRevision");
  assert.equal(failures.length === 0, expectValid, `fixture validation failures: ${failures.join(", ")}`);
};

class Mutex {
  #tail = Promise.resolve();
  async acquire() {
    let release;
    const predecessor = this.#tail;
    this.#tail = new Promise((resolve) => { release = resolve; });
    await predecessor;
    return release;
  }
}

class AuthorityModel {
  revision = 0;
  changes = [];
  receipts = new Map();
  mutex = new Mutex();

  async commit({ actorId, envelope, waitFor, rollback = false, changeType = "upsert", changeCount = 1, changeKinds, validateMutable }) {
    const hash = canonicalHash(envelope);
    const receiptKey = `${actorId}:${envelope.operationId}`;
    const release = await this.mutex.acquire();
    try {
      const underAuthorityLock = this.receipts.get(receiptKey);
      if (underAuthorityLock) {
        if (underAuthorityLock.hash !== hash) throw new Error("IDEMPOTENCY_CONFLICT");
        return underAuthorityLock;
      }
      if (waitFor) await waitFor;
      if (rollback) return null;
      if (validateMutable) await validateMutable();
      const revision = ++this.revision;
      const receipt = { hash, revision, operationId: envelope.operationId };
      const kinds = changeKinds ?? Array.from({ length: changeCount }, () => changeType);
      for (let ordinal = 0; ordinal < kinds.length; ordinal += 1) this.changes.push({ revision, ordinal, entityType: kinds[ordinal] });
      this.receipts.set(receiptKey, receipt);
      return receipt;
    } finally {
      release();
    }
  }

  async snapshot(waitFor) {
    const release = await this.mutex.acquire();
    try {
      const highWaterRevision = this.revision;
      const items = this.changes.filter((change) => change.revision <= highWaterRevision).map((change) => ({ ...change }));
      if (waitFor) await waitFor;
      return { highWaterRevision, items };
    } finally {
      release();
    }
  }

  changesPage({ afterRevision, throughRevision, limit }) {
    const cycleHighWater = throughRevision ?? this.revision;
    const candidates = this.changes.filter((change) => change.revision > afterRevision && change.revision <= cycleHighWater);
    const initial = candidates.slice(0, limit);
    const lastRevision = initial.at(-1)?.revision;
    const page = lastRevision === undefined ? [] : candidates.filter((change) => change.revision <= lastRevision);
    return { throughRevision: cycleHighWater, pageEndRevision: lastRevision ?? afterRevision, page };
  }
}

await test("OpenAPI is 3.1 with one exact relative server boundary and bearer security", () => {
  assert.equal(openapi.openapi, "3.1.0");
  assert.deepEqual(openapi.servers, [{ url: "/api/ops/v1", description: "Exact same-origin native API boundary" }]);
  assert.deepEqual(openapi.security, [{ BearerAuth: [] }]);
  assert.equal(openapi.components.securitySchemes.BearerAuth.scheme, "bearer");
});

await test("every operation has a unique operationId, JSON errors, and no-store responses", () => {
  const operationIds = new Set();
  let count = 0;
  for (const pathItem of Object.values(openapi.paths)) {
    for (const method of ["get", "post", "put", "patch", "delete"]) {
      const operation = pathItem[method];
      if (!operation) continue;
      count += 1;
      assert.ok(operation.operationId);
      assert.ok(!operationIds.has(operation.operationId), `duplicate operationId ${operation.operationId}`);
      operationIds.add(operation.operationId);
      assert.ok(operation.responses.default || operation.responses["503"], `${operation.operationId} has no JSON failure response`);
      for (const responseOrRef of Object.values(operation.responses)) {
        const response = responseOrRef.$ref ? resolveLocalRef(openapi, responseOrRef.$ref) : responseOrRef;
        assert.equal(response.headers?.["Cache-Control"]?.$ref, "#/components/headers/NoStore", `${operation.operationId} response is missing no-store`);
      }
    }
  }
  assert.equal(Object.keys(openapi.paths).length, 55);
  assert.equal(count, 57);
  assert.ok(openapi.paths["/commercial/visits"]);
  assert.ok(openapi.paths["/commercial/briefs"]);
});

await test("commercial command union is explicit, discriminated, and complete", () => {
  const expected = new Set([
    "create_mission", "update_mission", "start_mission", "pause_mission", "finish_mission", "reopen_mission",
    "add_target", "reorder_targets", "select_target", "skip_target", "postpone_target", "restore_target", "complete_target", "remove_target",
    "create_prospect", "update_prospect", "record_visit", "record_discovery_visit", "promote_discovery_to_lead",
    "correct_location", "prepare_proposal", "mark_proposal_ready", "deliver_proposal", "record_followup", "create_brief_version", "approve_brief", "attach_photo"
  ]);
  const actual = new Set(openapi.components.schemas.CommercialCommand.oneOf.map((entry) => commandConst(entry)));
  assert.deepEqual(actual, expected);
  assert.equal(openapi.components.schemas.CommercialCommand.discriminator.propertyName, "type");
  for (const entry of openapi.components.schemas.CommercialCommand.oneOf) {
    const schema = resolveLocalRef(openapi, entry.$ref);
    const resolved = schema.$ref ? resolveLocalRef(openapi, schema.$ref) : schema;
    assert.equal(resolved.additionalProperties, false, `${schemaNameFromRef(entry.$ref)} is not closed`);
  }
});

await test("subjectRef supports only lead or provisional discovery and old leadKey is absent", async () => {
  const subject = openapi.components.schemas.SubjectRef;
  assert.equal(subject.oneOf.length, 2);
  assert.deepEqual(Object.keys(subject.discriminator.mapping).sort(), ["lead", "provisionalDiscovery"]);
  assert.ok(!(await readFile(openApiPath, "utf8")).includes("leadKey"));
});

await test("synthetic valid command fixtures meet identity and semantic rules", async () => {
  validateCommandFixture(await parseJson(path.join(fixturesDirectory, "valid-record-discovery-visit.json")));
  validateCommandFixture(await parseJson(path.join(fixturesDirectory, "valid-record-visit-proposal-delivery.json")));
  validateCommandFixture(await parseJson(path.join(fixturesDirectory, "valid-visit-no-location.json")));
  validateCommandFixture(await parseJson(path.join(fixturesDirectory, "valid-visit-atomic-target-completion.json")));
});

await test("proposal delivery without evidence is rejected", async () => {
  validateCommandFixture(await parseJson(path.join(fixturesDirectory, "invalid-record-visit-missing-evidence.json")), { expectValid: false });
});

await test("target completion without both target and mission revisions is rejected", async () => {
  validateCommandFixture(await parseJson(path.join(fixturesDirectory, "invalid-target-completion-missing-revision.json")), { expectValid: false });
});

await test("V03 capture semantics are explicit without a mandatory outcome or GPS coordinate", async () => {
  const schemas = openapi.components.schemas;
  for (const name of ["RecordVisitCommand", "RecordDiscoveryVisitCommand"]) {
    const schema = schemas[name];
    assert.ok(!schema.required.includes("outcome"));
    assert.equal(schema.properties.outcome, undefined);
    for (const field of ["technologyStatus", "receptivity", "housingObservation", "achievements", "nextAction", "locationCapture", "targetCompletion"]) assert.ok(schema.properties[field], `${name}.${field}`);
  }
  assert.ok(schemas.TechnologyStatus.enum.includes("unknown"));
  assert.ok(schemas.Receptivity.enum.includes("unknown"));
  const noLocation = await parseJson(path.join(fixturesDirectory, "valid-visit-no-location.json"));
  assert.equal(noLocation.command.locationCapture.status, "denied");
  assert.equal(noLocation.command.locationCapture.sample, undefined);
  for (const prospectSchema of [schemas.CreateProspectCommand, schemas.UpdateProspectCommand]) {
    for (const field of ["technologyStatus", "receptivity", "housingObservation", "notes", "nextAction"]) assert.ok(prospectSchema.properties[field], `prospect.${field}`);
  }
});

await test("V03 visit facts round-trip into the closed typed visit projection", async () => {
  const envelope = await parseJson(path.join(fixturesDirectory, "valid-visit-atomic-target-completion.json"));
  const command = envelope.command;
  const projection = {
    subjectRef: command.subjectRef,
    missionId: command.missionId,
    capturedAt: command.capturedAt,
    technologyStatus: command.technologyStatus,
    receptivity: command.receptivity,
    housingObservation: command.housingObservation ?? null,
    notes: command.notes ?? null,
    achievements: command.achievements ?? [],
    nextAction: command.nextAction ?? null,
    locationCapture: command.locationCapture,
    proposalEvidence: command.proposalEvidence ?? null,
    completedTarget: { missionId: command.targetCompletion.missionId, targetId: command.targetCompletion.targetId },
    photoIds: []
  };
  const visitProjection = openapi.components.schemas.VisitProjection;
  assert.equal(visitProjection.additionalProperties, false);
  assert.deepEqual(new Set(Object.keys(projection)), new Set(visitProjection.required));
  assert.deepEqual(projection.technologyStatus, command.technologyStatus);
  assert.deepEqual(projection.receptivity, command.receptivity);
  assert.deepEqual(projection.housingObservation, command.housingObservation);
  assert.deepEqual(projection.achievements, command.achievements);
  assert.deepEqual(projection.nextAction, command.nextAction);
  assert.deepEqual(projection.locationCapture, command.locationCapture);
});

await test("brief creation, provenance, suggested action, approval, and approved action are typed", async () => {
  const workflow = await parseJson(path.join(fixturesDirectory, "valid-brief-workflow.json"));
  validateCommandFixture(workflow.create);
  validateCommandFixture(workflow.approve);
  assert.equal(workflow.create.command.versionId, workflow.approve.command.versionId);
  assert.equal(workflow.projection.data.versions[0].versionId, workflow.create.command.versionId);
  assert.deepEqual(workflow.projection.data.versions[0].provenance, workflow.create.command.provenance);
  assert.deepEqual(workflow.projection.data.approval.approvedNextAction, workflow.create.command.suggestedNextAction);
  assert.equal(openapi.components.schemas.BriefProjection.additionalProperties, false);
  assert.equal(openapi.components.schemas.BriefVersionProjection.additionalProperties, false);
});

await test("every synchronized upsert projection is closed and type-specific", () => {
  const syncItem = openapi.components.schemas.SyncItem;
  assert.equal(syncItem.oneOf.length, 10);
  for (const entry of syncItem.oneOf) {
    const wrapper = resolveLocalRef(openapi, entry.$ref);
    assert.equal(wrapper.additionalProperties, false, `${schemaNameFromRef(entry.$ref)} wrapper`);
    assert.ok(wrapper.properties.entityType.const);
    const projection = resolveLocalRef(openapi, wrapper.properties.data.$ref);
    assert.equal(projection.additionalProperties, false, `${schemaNameFromRef(wrapper.properties.data.$ref)} projection`);
  }
  assert.equal(openapi.components.schemas.UpsertChange.properties.item.$ref, "#/components/schemas/SyncItem");
  assert.equal(openapi.components.schemas.DeleteChange.properties.data, undefined);
});

await test("commercial read endpoints return only their closed entity page", () => {
  const expected = new Map([
    ["/commercial/missions", ["MissionPage", "MissionSyncItem"]],
    ["/commercial/prospects", ["ProspectPage", "ProspectSyncItem"]],
    ["/commercial/proposals", ["ProposalPage", "ProposalSyncItem"]],
    ["/commercial/followups", ["FollowupPage", "FollowupSyncItem"]],
    ["/commercial/visits", ["VisitPage", "VisitSyncItem"]],
    ["/commercial/briefs", ["BriefPage", "BriefSyncItem"]]
  ]);
  for (const [pathName, [pageName, itemName]] of expected) {
    const response = resolveLocalRef(openapi, openapi.paths[pathName].get.responses["200"].$ref);
    const pageReference = response.content["application/json"].schema.$ref;
    assert.equal(schemaNameFromRef(pageReference), pageName, pathName);
    const page = resolveLocalRef(openapi, pageReference);
    assert.equal(page.additionalProperties, false, `${pageName} is not closed`);
    assert.equal(schemaNameFromRef(page.properties.items.items.$ref), itemName, pathName);
  }
  assert.deepEqual(
    openapi.components.schemas.ProspectSyncItem.oneOf.map((entry) => schemaNameFromRef(entry.$ref)),
    ["LeadSyncItem", "ProvisionalDiscoverySyncItem"]
  );
});

await test("all revision transport is decimal-string and target completion never changes lead state implicitly", async () => {
  const revision = openapi.components.schemas.Revision;
  assert.equal(revision.type, "string");
  assert.equal(revision.pattern, "^(0|[1-9][0-9]{0,18})$");
  const complete = openapi.components.schemas.CompleteTargetCommand;
  assert.ok(complete.required.includes("missionExpectedRevision"));
  assert.ok(complete.required.includes("targetExpectedRevision"));
  assert.equal(complete.properties.leadStatus, undefined);
  assert.equal(openapi.components.schemas.TargetCompletionIntent.properties.leadStatus, undefined);
  const validFiles = ["valid-record-visit-proposal-delivery.json", "valid-visit-no-location.json", "valid-visit-atomic-target-completion.json"];
  for (const name of validFiles) {
    const fixture = await parseJson(path.join(fixturesDirectory, name));
    const visit = (value) => {
      if (!value || typeof value !== "object") return;
      for (const [key, child] of Object.entries(value)) {
        if (/Revision$/.test(key)) assert.match(child, decimalRevisionPattern, `${name}:${key}`);
        visit(child);
      }
    };
    visit(fixture);
  }
});

await test("sync protocol locks authority then re-reads receipt before mutable preconditions", async () => {
  const protocol = await readFile(path.join(remediationDirectory, "sync-protocol.md"), "utf8");
  const lockIndex = protocol.indexOf("SELECT current_revision FROM sync_authority_state");
  const receiptIndex = protocol.indexOf("SELECT * FROM operation_receipts");
  const preconditionIndex = protocol.indexOf("verify current object scope and all mutable aggregate preconditions");
  assert.ok(lockIndex >= 0 && receiptIndex > lockIndex && preconditionIndex > receiptIndex);
  assert.match(protocol, /a nonexistent row cannot be locked/);
});

await test("RFC 8785 canonical key ordering produces replay hash equality and mutation conflict", async () => {
  const scenario = await parseJson(path.join(fixturesDirectory, "idempotency-replay-scenario.json"));
  const originalHash = canonicalHash(scenario.original);
  assert.equal(originalHash, canonicalHash(scenario.sameSemanticDifferentKeyOrder));
  assert.notEqual(originalHash, canonicalHash(scenario.conflictingPayload));
});

await test("photo fixture binds intent and finalize to byte length and hash", async () => {
  const photo = await parseJson(path.join(fixturesDirectory, "photo-saga.json"));
  assert.equal(photo.intent.sha256, photo.finalize.sha256);
  assert.equal(photo.intent.byteLength, photo.finalize.byteLength);
  validateSubjectRef(photo.intent.subjectRef);
  assert.ok(photo.expectedChecks.includes("exif_policy"));
});

await test("change fixture uses decimal-string revisions, typed upserts, a tombstone, and a full-revision checkpoint", async () => {
  const changePage = await parseJson(path.join(fixturesDirectory, "change-page.json"));
  const keys = changePage.changes.map((change) => [BigInt(change.revision), change.ordinal]);
  assert.deepEqual(keys, [...keys].sort((a, b) => Number(a[0] - b[0]) || a[1] - b[1]));
  assert.ok(changePage.changes.every((change) => decimalRevisionPattern.test(change.revision)));
  assert.ok(changePage.changes.every((change) => BigInt(change.revision) <= BigInt(changePage.throughRevision)));
  assert.ok(changePage.changes.some((change) => change.changeType === "delete" && !("data" in change) && !("item" in change)));
  const upsert = changePage.changes.find((change) => change.changeType === "upsert");
  assert.equal(upsert.item.entityType, "visit");
  assert.equal(openapi.components.schemas.SyncItem.oneOf.length, 10);
  assert.equal(changePage.pageEndRevision, changePage.changes.at(-1).revision);
  assert.ok(changePage.checkpoint.length >= 32);
});

await test("initial changes require a scope-bound checkpoint and reject raw watermarks", async () => {
  const parameters = openapi.paths["/sync/changes"].get.parameters.map((entry) => entry.$ref ? resolveLocalRef(openapi, entry.$ref) : entry);
  assert.ok(parameters.some((parameter) => parameter.name === "checkpoint" && parameter.required === true));
  assert.ok(!parameters.some((parameter) => ["sinceRevision", "sinceOrdinal"].includes(parameter.name)));
  const invalid = await parseJson(path.join(fixturesDirectory, "invalid-sync-raw-watermark.json"));
  assert.equal(invalid.expected.status, 410);
  assert.equal(invalid.expected.code, "RESNAPSHOT_REQUIRED");
});

await test("checkpoint authentication binds actor, environment, authority, scope, DTO version, and full revision", () => {
  const claims = {
    environment: "test",
    authorityId: "ops-test",
    actorId: "80000000-0000-4000-8000-000000000001",
    scopeHash: "a".repeat(64),
    revision: "42"
  };
  const checkpoint = mintCheckpoint(claims);
  assert.deepEqual(verifyCheckpoint(checkpoint, claims), { dtoVersion: "ops-v1", ...claims });
  assert.throws(() => verifyCheckpoint(checkpoint, { ...claims, actorId: "other" }), /checkpoint actorId/);
  const tampered = `${checkpoint.slice(0, -1)}${checkpoint.endsWith("a") ? "b" : "a"}`;
  assert.throws(() => verifyCheckpoint(tampered, claims), /checkpoint signature/);
});

await test("serialized authority lock publishes late commits in commit order and rollback publishes nothing", async () => {
  const authority = new AuthorityModel();
  let releaseLate;
  const lateGate = new Promise((resolve) => { releaseLate = resolve; });
  const base = await parseJson(path.join(fixturesDirectory, "valid-record-discovery-visit.json"));
  const later = structuredClone(base);
  later.operationId = "10000000-0000-4000-8000-000000000010";
  const lateCommit = authority.commit({ actorId: "actor", envelope: base, waitFor: lateGate });
  await Promise.resolve();
  const waitingCommit = authority.commit({ actorId: "actor", envelope: later });
  await Promise.resolve();
  assert.equal(authority.revision, 0);
  releaseLate();
  const [first, second] = await Promise.all([lateCommit, waitingCommit]);
  assert.equal(first.revision, 1);
  assert.equal(second.revision, 2);

  let releaseRollback;
  const rollbackGate = new Promise((resolve) => { releaseRollback = resolve; });
  const rolledBack = structuredClone(base);
  rolledBack.operationId = "10000000-0000-4000-8000-000000000011";
  const afterRollback = structuredClone(base);
  afterRollback.operationId = "10000000-0000-4000-8000-000000000012";
  const rollback = authority.commit({ actorId: "actor", envelope: rolledBack, waitFor: rollbackGate, rollback: true });
  await Promise.resolve();
  const commit = authority.commit({ actorId: "actor", envelope: afterRollback });
  releaseRollback();
  const [empty, third] = await Promise.all([rollback, commit]);
  assert.equal(empty, null);
  assert.equal(third.revision, 3);
  assert.deepEqual(authority.changes.map((change) => change.revision), [1, 2, 3]);
});

await test("visit with explicit target completion commits subject, visit, target, mission, activity, changes, and receipt atomically", async () => {
  const authority = new AuthorityModel();
  const envelope = await parseJson(path.join(fixturesDirectory, "valid-visit-atomic-target-completion.json"));
  const receipt = await authority.commit({
    actorId: "actor",
    envelope,
    changeKinds: ["lead", "visit", "target", "mission", "activity"]
  });
  assert.equal(receipt.revision, 1);
  assert.deepEqual(authority.changes.map((change) => change.entityType), ["lead", "visit", "target", "mission", "activity"]);
  assert.ok(authority.changes.every((change) => change.revision === receipt.revision));
  assert.deepEqual(authority.changes.map((change) => change.ordinal), [0, 1, 2, 3, 4]);
  assert.strictEqual(authority.receipts.get(`actor:${envelope.operationId}`), receipt);
  assert.equal(envelope.command.targetCompletion.completeTarget, true);
});

await test("concurrent duplicates re-read the receipt under the authority lock before mutable preconditions", async () => {
  const authority = new AuthorityModel();
  const scenario = await parseJson(path.join(fixturesDirectory, "idempotency-replay-scenario.json"));
  let releaseFirst;
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
  let mutableChecks = 0;
  const first = authority.commit({
    actorId: scenario.actorId,
    envelope: scenario.original,
    waitFor: firstGate,
    validateMutable: () => { mutableChecks += 1; }
  });
  await Promise.resolve();
  const duplicate = authority.commit({
    actorId: scenario.actorId,
    envelope: scenario.sameSemanticDifferentKeyOrder,
    validateMutable: () => { throw new Error("mutable preconditions must not run on replay"); }
  });
  releaseFirst();
  const [accepted, replay] = await Promise.all([first, duplicate]);
  assert.strictEqual(replay, accepted);
  assert.equal(mutableChecks, 1);
  assert.equal(authority.changes.length, 1);

  const conflictAuthority = new AuthorityModel();
  let releaseWinner;
  const winnerGate = new Promise((resolve) => { releaseWinner = resolve; });
  const winner = conflictAuthority.commit({ actorId: scenario.actorId, envelope: scenario.original, waitFor: winnerGate });
  await Promise.resolve();
  const loser = conflictAuthority.commit({ actorId: scenario.actorId, envelope: scenario.conflictingPayload });
  releaseWinner();
  await winner;
  await assert.rejects(() => loser, /IDEMPOTENCY_CONFLICT/);
  assert.equal(conflictAuthority.changes.length, 1);
});

await test("change pages never split one revision and checkpoints advance only at revision boundaries", async () => {
  const authority = new AuthorityModel();
  const scenario = await parseJson(path.join(fixturesDirectory, "idempotency-replay-scenario.json"));
  await authority.commit({ actorId: scenario.actorId, envelope: scenario.original, changeKinds: ["visit", "target", "activity"] });
  const next = structuredClone(scenario.original);
  next.operationId = "10000000-0000-4000-8000-000000000030";
  await authority.commit({ actorId: scenario.actorId, envelope: next, changeKinds: ["brief"] });
  const firstPage = authority.changesPage({ afterRevision: 0, throughRevision: 2, limit: 1 });
  assert.deepEqual(firstPage.page.map((change) => [change.revision, change.ordinal]), [[1, 0], [1, 1], [1, 2]]);
  assert.equal(firstPage.pageEndRevision, 1);
  const secondPage = authority.changesPage({ afterRevision: firstPage.pageEndRevision, throughRevision: 2, limit: 1 });
  assert.deepEqual(secondPage.page.map((change) => [change.revision, change.ordinal]), [[2, 0]]);
  assert.equal(secondPage.pageEndRevision, 2);
});

await test("materialized snapshot and fixed throughRevision pagination cannot skip concurrent commits", async () => {
  const authority = new AuthorityModel();
  const scenario = await parseJson(path.join(fixturesDirectory, "idempotency-replay-scenario.json"));
  await authority.commit({ actorId: scenario.actorId, envelope: scenario.original });
  let releaseSnapshot;
  const snapshotGate = new Promise((resolve) => { releaseSnapshot = resolve; });
  const snapshotPromise = authority.snapshot(snapshotGate);
  await Promise.resolve();
  const concurrent = structuredClone(scenario.original);
  concurrent.operationId = "10000000-0000-4000-8000-000000000013";
  const concurrentCommit = authority.commit({ actorId: scenario.actorId, envelope: concurrent });
  releaseSnapshot();
  const snapshot = await snapshotPromise;
  const committed = await concurrentCommit;
  assert.equal(snapshot.highWaterRevision, 1);
  assert.deepEqual(snapshot.items.map((item) => item.revision), [1]);
  assert.equal(committed.revision, 2);

  const firstPage = authority.changesPage({ afterRevision: 0, limit: 1 });
  assert.equal(firstPage.throughRevision, 2);
  const newer = structuredClone(scenario.original);
  newer.operationId = "10000000-0000-4000-8000-000000000014";
  await authority.commit({ actorId: scenario.actorId, envelope: newer });
  const secondPage = authority.changesPage({ afterRevision: firstPage.page.at(-1).revision, throughRevision: firstPage.throughRevision, limit: 1 });
  assert.deepEqual(secondPage.page.map((item) => item.revision), [2]);
  const nextCycle = authority.changesPage({ afterRevision: firstPage.throughRevision, limit: 10 });
  assert.deepEqual(nextCycle.page.map((item) => item.revision), [3]);
});

await test("permanent operation identity replays the receipt and conflicts on changed payload", async () => {
  const authority = new AuthorityModel();
  const scenario = await parseJson(path.join(fixturesDirectory, "idempotency-replay-scenario.json"));
  const first = await authority.commit({ actorId: scenario.actorId, envelope: scenario.original });
  const replay = await authority.commit({ actorId: scenario.actorId, envelope: scenario.sameSemanticDifferentKeyOrder });
  assert.strictEqual(replay, first);
  await assert.rejects(() => authority.commit({ actorId: scenario.actorId, envelope: scenario.conflictingPayload }), /IDEMPOTENCY_CONFLICT/);
  assert.equal(authority.changes.length, 1);
});

await test("all remediation JSON fixtures parse and package files have no trailing whitespace", async () => {
  const fixtureNames = (await readdir(fixturesDirectory)).filter((name) => name.endsWith(".json"));
  assert.ok(fixtureNames.length >= 6);
  for (const name of fixtureNames) await parseJson(path.join(fixturesDirectory, name));
  const directories = [remediationDirectory, path.join(remediationDirectory, "openapi"), fixturesDirectory, testDirectory];
  for (const directory of directories) {
    for (const name of await readdir(directory)) {
      if (!/\.(md|json|mjs)$/.test(name)) continue;
      const text = await readFile(path.join(directory, name), "utf8");
      assert.ok(!/[ \t]+$/m.test(text), `${name} contains trailing whitespace`);
    }
  }
});

const failed = testResults.filter((result) => !result.ok);
process.stdout.write(`1..${testResults.length}\n`);
process.stdout.write(`# ${testResults.length - failed.length} passed, ${failed.length} failed\n`);
if (failed.length) process.exitCode = 1;
