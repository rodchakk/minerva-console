import { createHash } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REVISION = /^(0|[1-9][0-9]{0,18})$/;
const SHA256 = /^[0-9a-f]{64}$/;
const TECHNOLOGY_STATUSES = new Set(["no_system", "existing_system", "unknown"]);
const RECEPTIVITIES = new Set(["good", "neutral", "poor", "unknown"]);
const ACHIEVEMENTS = new Set([
  "proposal_delivered",
  "contact_obtained",
  "meeting_held",
  "business_card_delivered",
]);
const NEXT_ACTIONS = new Set([
  "prepare_proposal",
  "deliver_proposal",
  "follow_up",
  "arrange_demo",
  "identify_contact",
  "no_further_action",
]);

function fail(path, reason) {
  throw new Error(`INVALID_COMMAND ${path} ${reason}`);
}

function plainObject(value, path) {
  if (value === null || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
    fail(path, "must be a plain object");
  }
  return value;
}

function exactKeys(value, allowed, required, path) {
  plainObject(value, path);
  for (const key of Object.keys(value)) if (!allowed.has(key)) fail(`${path}.${key}`, "is not allowed");
  for (const key of required) if (!(key in value)) fail(`${path}.${key}`, "is required");
}

function string(value, path, { max, nullable = false } = {}) {
  if (nullable && value === null) return;
  if (typeof value !== "string") fail(path, "must be a string");
  if (max !== undefined && value.length > max) fail(path, `exceeds ${max} characters`);
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) fail(path, "contains an unpaired surrogate");
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      fail(path, "contains an unpaired surrogate");
    }
  }
}

function uuid(value, path) {
  if (typeof value !== "string" || !UUID.test(value)) fail(path, "must be a UUID");
}

function revision(value, path) {
  if (typeof value !== "string" || !REVISION.test(value) || BigInt(value) > 9223372036854775807n) {
    fail(path, "must be a PostgreSQL bigint decimal string");
  }
}

function dateTime(value, path) {
  string(value, path);
  if (!Number.isFinite(Date.parse(value)) || !/(?:Z|[+-][0-9]{2}:[0-9]{2})$/.test(value)) fail(path, "must be an offset date-time");
}

function optional(value, key, validator, path) {
  if (key in value) validator(value[key], `${path}.${key}`);
}

function validateSubjectRef(value, path) {
  plainObject(value, path);
  if (value.kind === "lead") {
    exactKeys(value, new Set(["kind", "leadId"]), ["kind", "leadId"], path);
    uuid(value.leadId, `${path}.leadId`);
    return;
  }
  if (value.kind === "provisionalDiscovery") {
    exactKeys(value, new Set(["kind", "provisionalDiscoveryId"]), ["kind", "provisionalDiscoveryId"], path);
    uuid(value.provisionalDiscoveryId, `${path}.provisionalDiscoveryId`);
    return;
  }
  fail(`${path}.kind`, "must identify a supported subject kind");
}

function validateHousing(value, path) {
  exactKeys(value, new Set(["count", "provenance", "sourceNote"]), ["count", "provenance"], path);
  if (!Number.isInteger(value.count) || value.count < 0 || value.count > 1_000_000) fail(`${path}.count`, "is out of range");
  if (!["operator_estimate", "third_party_report", "verified_source", "unknown"].includes(value.provenance)) fail(`${path}.provenance`, "is invalid");
  optional(value, "sourceNote", (entry, entryPath) => string(entry, entryPath, { max: 500, nullable: true }), path);
}

function validateNextAction(value, path) {
  exactKeys(value, new Set(["kind", "note"]), ["kind"], path);
  if (!NEXT_ACTIONS.has(value.kind)) fail(`${path}.kind`, "is invalid");
  optional(value, "note", (entry, entryPath) => string(entry, entryPath, { max: 500, nullable: true }), path);
}

function validateLocation(value, path) {
  plainObject(value, path);
  if (value.status === "captured") {
    exactKeys(value, new Set(["status", "sample"]), ["status", "sample"], path);
    exactKeys(value.sample, new Set(["latitude", "longitude", "accuracyMeters", "source", "capturedAt"]), ["latitude", "longitude", "source", "capturedAt"], `${path}.sample`);
    const { latitude, longitude, accuracyMeters, source, capturedAt } = value.sample;
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) fail(`${path}.sample.latitude`, "is out of range");
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) fail(`${path}.sample.longitude`, "is out of range");
    if (accuracyMeters !== undefined && accuracyMeters !== null && (!Number.isFinite(accuracyMeters) || accuracyMeters < 0)) fail(`${path}.sample.accuracyMeters`, "is invalid");
    if (!["device_gps", "user_selected", "imported", "corrected"].includes(source)) fail(`${path}.sample.source`, "is invalid");
    dateTime(capturedAt, `${path}.sample.capturedAt`);
    return;
  }
  exactKeys(value, new Set(["status", "reason"]), ["status"], path);
  if (!["denied", "unavailable", "not_requested"].includes(value.status)) fail(`${path}.status`, "is invalid");
  optional(value, "reason", (entry, entryPath) => string(entry, entryPath, { max: 240, nullable: true }), path);
}

function validateProposalEvidence(value, path) {
  exactKeys(value, new Set(["proposalId", "deliveredAt", "method", "evidencePhotoId"]), ["proposalId", "deliveredAt", "method"], path);
  uuid(value.proposalId, `${path}.proposalId`);
  dateTime(value.deliveredAt, `${path}.deliveredAt`);
  if (!["in_person", "email", "messaging", "other"].includes(value.method)) fail(`${path}.method`, "is invalid");
  optional(value, "evidencePhotoId", (entry, entryPath) => entry === null ? undefined : uuid(entry, entryPath), path);
}

function validateTargetCompletion(value, command, path) {
  exactKeys(value, new Set(["completeTarget", "missionId", "targetId", "missionExpectedRevision", "targetExpectedRevision"]), ["completeTarget", "missionId", "targetId", "missionExpectedRevision", "targetExpectedRevision"], path);
  if (value.completeTarget !== true) fail(`${path}.completeTarget`, "must be true");
  uuid(value.missionId, `${path}.missionId`);
  uuid(value.targetId, `${path}.targetId`);
  revision(value.missionExpectedRevision, `${path}.missionExpectedRevision`);
  revision(value.targetExpectedRevision, `${path}.targetExpectedRevision`);
  if (command.missionId !== value.missionId) fail(`${path}.missionId`, "must match command.missionId");
}

function validateVisitFacts(command, path) {
  dateTime(command.capturedAt, `${path}.capturedAt`);
  if (!TECHNOLOGY_STATUSES.has(command.technologyStatus)) fail(`${path}.technologyStatus`, "is invalid");
  if (!RECEPTIVITIES.has(command.receptivity)) fail(`${path}.receptivity`, "is invalid");
  optional(command, "housingObservation", validateHousing, path);
  optional(command, "notes", (value, valuePath) => string(value, valuePath, { max: 4000, nullable: true }), path);
  optional(command, "nextAction", validateNextAction, path);
  validateLocation(command.locationCapture, `${path}.locationCapture`);
  if ("achievements" in command) {
    if (!Array.isArray(command.achievements) || command.achievements.length > 4 || new Set(command.achievements).size !== command.achievements.length || command.achievements.some((entry) => !ACHIEVEMENTS.has(entry))) {
      fail(`${path}.achievements`, "must contain unique approved V03 achievements");
    }
  }
  optional(command, "proposalEvidence", validateProposalEvidence, path);
  if (command.achievements?.includes("proposal_delivered") && !("proposalEvidence" in command)) fail(`${path}.proposalEvidence`, "is required for proposal delivery");
  optional(command, "targetCompletion", (value, valuePath) => validateTargetCompletion(value, command, valuePath), path);
  optional(command, "missionId", (value, valuePath) => value === null ? undefined : uuid(value, valuePath), path);
}

function validateCommand(command) {
  plainObject(command, "body.command");
  const common = ["type", "visitId", "missionId", "capturedAt", "technologyStatus", "receptivity", "housingObservation", "notes", "achievements", "nextAction", "locationCapture", "proposalEvidence", "targetCompletion"];
  if (command.type === "record_visit") {
    exactKeys(command, new Set([...common, "subjectRef", "subjectExpectedRevision"]), ["type", "visitId", "subjectRef", "capturedAt", "technologyStatus", "receptivity", "locationCapture", "subjectExpectedRevision"], "body.command");
    uuid(command.visitId, "body.command.visitId");
    validateSubjectRef(command.subjectRef, "body.command.subjectRef");
    revision(command.subjectExpectedRevision, "body.command.subjectExpectedRevision");
  } else if (command.type === "record_discovery_visit") {
    exactKeys(command, new Set([...common, "provisionalDiscoveryId", "observedName"]), ["type", "provisionalDiscoveryId", "visitId", "capturedAt", "technologyStatus", "receptivity", "locationCapture"], "body.command");
    uuid(command.provisionalDiscoveryId, "body.command.provisionalDiscoveryId");
    uuid(command.visitId, "body.command.visitId");
    optional(command, "observedName", (value, valuePath) => string(value, valuePath, { max: 200, nullable: true }), "body.command");
  } else {
    fail("body.command.type", "is not implemented by the experimental adapter");
  }
  validateVisitFacts(command, "body.command");
}

export function canonicalizeJcs(value) {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string") {
    string(value, "JCS string");
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) fail("JCS number", "must be finite");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalizeJcs).join(",")}]`;
  plainObject(value, "JCS value");
  return `{${Object.keys(value).sort().map((key) => `${canonicalizeJcs(key)}:${canonicalizeJcs(value[key])}`).join(",")}}`;
}

export function adaptValidatedCommand(trustedSession, requestBody) {
  exactKeys(trustedSession, new Set(["authorityId", "actorId", "authenticated"]), ["authorityId", "actorId", "authenticated"], "trustedSession");
  if (trustedSession.authenticated !== true) throw new Error("UNAUTHENTICATED");
  uuid(trustedSession.authorityId, "trustedSession.authorityId");
  uuid(trustedSession.actorId, "trustedSession.actorId");
  exactKeys(requestBody, new Set(["operationId", "issuedAt", "command"]), ["operationId", "issuedAt", "command"], "body");
  uuid(requestBody.operationId, "body.operationId");
  dateTime(requestBody.issuedAt, "body.issuedAt");
  validateCommand(requestBody.command);

  const canonicalEnvelope = canonicalizeJcs(requestBody);
  const requestHash = createHash("sha256").update(canonicalEnvelope, "utf8").digest("hex");
  if (!SHA256.test(requestHash)) throw new Error("INTERNAL_HASH_FAILURE");
  return Object.freeze({
    authorityId: trustedSession.authorityId,
    actorId: trustedSession.actorId,
    operationId: requestBody.operationId,
    commandType: requestBody.command.type,
    requestHash,
    canonicalEnvelope,
    envelope: JSON.parse(JSON.stringify(requestBody)),
  });
}
