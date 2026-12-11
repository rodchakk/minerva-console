import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
  if (!command.location?.source && ["record_visit", "record_discovery_visit"].includes(command.type)) failures.push("location.source");
  if (command.type === "record_discovery_visit" && !uuidPattern.test(command.provisionalDiscoveryId ?? "")) failures.push("provisionalDiscoveryId");
  if (command.type === "record_visit" && command.outcome === "proposal_delivered" && !command.proposalEvidence) failures.push("proposalEvidence");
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

  async commit({ actorId, envelope, waitFor, rollback = false, changeType = "upsert" }) {
    const hash = canonicalHash(envelope);
    const receiptKey = `${actorId}:${envelope.operationId}`;
    const existing = this.receipts.get(receiptKey);
    if (existing) {
      if (existing.hash !== hash) throw new Error("IDEMPOTENCY_CONFLICT");
      return existing;
    }
    const release = await this.mutex.acquire();
    try {
      const afterWait = this.receipts.get(receiptKey);
      if (afterWait) {
        if (afterWait.hash !== hash) throw new Error("IDEMPOTENCY_CONFLICT");
        return afterWait;
      }
      if (waitFor) await waitFor;
      if (rollback) return null;
      const revision = ++this.revision;
      const receipt = { hash, revision, operationId: envelope.operationId };
      this.changes.push({ revision, ordinal: 0, changeType });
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
    const page = this.changes.filter((change) => change.revision > afterRevision && change.revision <= cycleHighWater).slice(0, limit);
    return { throughRevision: cycleHighWater, page };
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
  assert.ok(count >= 55, `expected broad action coverage, found ${count}`);
});

await test("commercial command union is explicit, discriminated, and complete", () => {
  const expected = new Set([
    "create_mission", "update_mission", "start_mission", "pause_mission", "finish_mission", "reopen_mission",
    "add_target", "reorder_targets", "select_target", "skip_target", "postpone_target", "restore_target", "remove_target",
    "create_prospect", "update_prospect", "record_visit", "record_discovery_visit", "promote_discovery_to_lead",
    "correct_location", "prepare_proposal", "mark_proposal_ready", "deliver_proposal", "record_followup", "approve_brief", "attach_photo"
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
});

await test("proposal delivery without evidence is rejected", async () => {
  validateCommandFixture(await parseJson(path.join(fixturesDirectory, "invalid-record-visit-missing-evidence.json")), { expectValid: false });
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

await test("change fixture is lexicographically ordered and contains a tombstone", async () => {
  const changePage = await parseJson(path.join(fixturesDirectory, "change-page.json"));
  const keys = changePage.changes.map((change) => [change.revision, change.ordinal]);
  assert.deepEqual(keys, [...keys].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  assert.ok(changePage.changes.some((change) => change.changeType === "delete" && change.data === null));
  assert.ok(changePage.changes.every((change) => change.revision <= changePage.throughRevision));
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
