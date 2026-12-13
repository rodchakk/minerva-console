import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { adaptValidatedCommand } from "./synthetic-request-adapter.mjs";

const labDirectory = path.dirname(fileURLToPath(import.meta.url));
const baselinePaths = [
  path.join(labDirectory, "sql", "001_reconstructed_baseline.sql"),
  path.join(labDirectory, "sql", "002_persistence_sync_remediation.sql"),
];
const expectedServerVersionNum = "170010";
const database = "ops_lab_001";
const freshDatabase = "ops_lab_001_fresh";
const restoreDatabase = "ops_lab_001_restore";
const scopeA = "a".repeat(64);
const scopeB = "b".repeat(64);
const results = [];

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}
function sqlLiteral(value) {
  if (value === null || value === undefined) return "null";
  return `'${String(value).replaceAll("'", "''")}'`;
}

function uuid(prefix, suffix) {
  return `${prefix}-0000-4000-8000-${String(suffix).padStart(12, "0")}`;
}

function ids(n) {
  return {
    authority: uuid("10000000", n),
    actor: uuid("80000000", n),
    otherActor: uuid("81000000", n),
    subject: uuid("50000000", n),
    otherSubject: uuid("51000000", n),
    mission: uuid("40000000", n),
    target: uuid("90000000", n),
    visit: uuid("30000000", n),
    operation: uuid("20000000", n),
    otherOperation: uuid("21000000", n),
  };
}

function commandHash(label) {
  return sha256(JSON.stringify({ label, contract: "ops-v1" }));
}

async function exists(candidate) {
  try {
    await access(candidate);
    return true;
  } catch {
    return false;
  }
}
async function findPostgresBin() {
  const candidates = [
    process.env.OPS_LAB_PG_BIN,
    "D:\\PostgreSQL\\17\\bin",
    "C:\\Program Files\\PostgreSQL\\17\\bin",
    "/usr/lib/postgresql/17/bin",
    "/opt/homebrew/opt/postgresql@17/bin",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (await exists(path.join(candidate, process.platform === "win32" ? "psql.exe" : "psql"))) {
      return candidate;
    }
  }
  throw new Error("PostgreSQL 17 binaries not found. Set OPS_LAB_PG_BIN to an isolated local installation.");
}

function binary(binDirectory, name) {
  return path.join(binDirectory, process.platform === "win32" ? `${name}.exe` : name);
}

function run(executable, args, { input, env = {}, allowFailure = false, stdioMode = "pipe" } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      env: { ...process.env, ...env },
      stdio: stdioMode === "ignore" ? "ignore" : ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => { stdout += chunk; });
    child.stderr?.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      const result = { code, stdout, stderr };
      if (code !== 0 && !allowFailure) {
        reject(new Error(`${path.basename(executable)} exited ${code}\n${stderr}\n${stdout}`));
      } else {
        resolve(result);
      }
    });
    child.stdin?.end(input);
  });
}

async function reservePort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

function parseJsonOutput(result) {
  const line = result.stdout.split(/\r?\n/).map((entry) => entry.trim()).findLast((entry) => entry.startsWith("{") || entry.startsWith("["));
  assert.ok(line, `Expected JSON output, received: ${result.stdout}\n${result.stderr}`);
  return JSON.parse(line);
}

function assertFailure(result, pattern) {
  assert.notEqual(result.code, 0, "query unexpectedly succeeded");
  assert.match(`${result.stderr}\n${result.stdout}`, pattern);
}

async function test(name, body) {
  const started = Date.now();
  try {
    await body();
    const durationMs = Date.now() - started;
    results.push({ name, ok: true, durationMs });
    process.stdout.write(`ok ${results.length} - ${name} (${durationMs} ms)\n`);
  } catch (error) {
    const durationMs = Date.now() - started;
    results.push({ name, ok: false, durationMs, error: error.stack ?? String(error) });
    process.stderr.write(`not ok ${results.length} - ${name}\n${error.stack ?? error}\n`);
  }
}

const sensitiveEnvironmentNames = Object.entries(process.env)
  .filter(([name, value]) => value && /(DATABASE_URL|DIRECT_URL|SUPABASE|NEON|POSTGRES_URL|PGHOST|PGPASSWORD|VERCEL)/i.test(name))
  .map(([name]) => name)
  .sort();
assert.deepEqual(
  sensitiveEnvironmentNames,
  [],
  `Remote/provider environment bindings are forbidden in this lab: ${sensitiveEnvironmentNames.join(", ")}`,
);

const pgBin = await findPostgresBin();
const pg = Object.fromEntries(
  ["initdb", "pg_ctl", "psql", "createdb", "pg_dump", "pg_restore"].map((name) => [name, binary(pgBin, name)]),
);
const tempRoot = await mkdtemp(path.join(tmpdir(), "minerva-ops-lab-002-"));
const clusterDirectory = path.join(tempRoot, "cluster");
const logPath = path.join(tempRoot, "postgres.log");
const backupPath = path.join(tempRoot, "ops-lab.backup");
const port = await reservePort();
let clusterStarted = false;

function connectionArgs(db, user = "postgres") {
  return ["-h", "127.0.0.1", "-p", String(port), "-U", user, "-d", db];
}

async function psql(query, {
  db = database,
  user = "postgres",
  allowFailure = false,
  appName = "ops-lab-runner",
} = {}) {
  return await run(
    pg.psql,
    [...connectionArgs(db, user), "-XAtq", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-f", "-"],
    {
      input: query,
      allowFailure,
      env: { PGAPPNAME: appName, PGPASSWORD: "", PGSSLMODE: "disable" },
    },
  );
}

async function scalar(query, options) {
  const result = await psql(query, options);
  return result.stdout.trim().split(/\r?\n/).at(-1)?.trim() ?? "";
}

async function jsonQuery(query, options) {
  return parseJsonOutput(await psql(query, options));
}

async function createDatabase(name) {
  await run(pg.createdb, ["-h", "127.0.0.1", "-p", String(port), "-U", "postgres", name], {
    env: { PGPASSWORD: "", PGSSLMODE: "disable" },
  });
}

async function applyBaseline(db) {
  for (const baselinePath of baselinePaths) {
    const baseline = await readFile(baselinePath, "utf8");
    await psql(baseline, { db });
  }
}

async function waitForPgSleep(appName, db = database) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const sleeping = await scalar(
      `select coalesce(bool_or(wait_event = 'PgSleep'), false) from pg_stat_activity where application_name = ${sqlLiteral(appName)};`,
      { db },
    );
    if (sleeping === "t") return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`connection ${appName} did not reach deliberate pg_sleep interleave`);
}

async function waitForLock(appName, db = database) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const waiting = await scalar(
      `select coalesce(bool_or(wait_event_type = 'Lock'), false) from pg_stat_activity where application_name = ${sqlLiteral(appName)};`,
      { db },
    );
    if (waiting === "t") return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`connection ${appName} did not block on the authority lock`);
}

async function setupScenario(scenario, {
  authorityRevision = 0n,
  withSubject = true,
  withMission = false,
  withTarget = false,
  subjectRevision = 11n,
  missionRevision = 7n,
  targetRevision = 3n,
  subjectId = scenario.subject,
  targetSubjectId = subjectId,
  scopeHash = scopeA,
} = {}) {
  await psql(`
    insert into ops.sync_authority_state(authority_id, current_revision)
    values (${sqlLiteral(scenario.authority)}::uuid, ${authorityRevision});
    insert into ops.actor_access(authority_id, actor_id, active, can_read, can_command, scope_hash)
    values (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.actor)}::uuid, true, true, true, ${sqlLiteral(scopeHash)});
    ${withSubject ? `insert into ops.subjects(authority_id, subject_id, subject_kind, display_name, technology_status, receptivity, commercial_stage, revision)
    values (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(subjectId)}::uuid, 'lead', 'Synthetic lead', 'unknown', 'unknown', 'open', ${subjectRevision});` : ""}
    ${withMission || withTarget ? `insert into ops.missions(authority_id, mission_id, title, status, revision)
    values (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.mission)}::uuid, 'Synthetic mission', 'active', ${missionRevision});` : ""}
    ${withTarget ? `insert into ops.targets(authority_id, target_id, mission_id, subject_id, status, revision)
    values (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.target)}::uuid, ${sqlLiteral(scenario.mission)}::uuid, ${sqlLiteral(targetSubjectId)}::uuid, 'pending', ${targetRevision});` : ""}
  `);
}

async function addSubject(scenario, subjectId, revision = 11n) {
  await psql(`insert into ops.subjects(authority_id, subject_id, subject_kind, display_name, technology_status, receptivity, commercial_stage, revision)
    values (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(subjectId)}::uuid, 'lead', 'Synthetic second lead', 'unknown', 'unknown', 'open', ${revision});`);
}

function submitVisitSql(scenario, {
  operation = scenario.operation,
  requestHash = commandHash(`visit-${scenario.authority}-${operation}`),
  visit = scenario.visit,
  subject = scenario.subject,
  subjectKind = "lead",
  displayName = "Synthetic lead",
  subjectExpectedRevision = 11n,
  technologyStatus = "no_system",
  receptivity = "good",
  locationStatus = "not_requested",
  latitude = null,
  longitude = null,
  mission = null,
  target = null,
  missionExpectedRevision = null,
  targetExpectedRevision = null,
  holdMs = 0,
} = {}) {
  const numberOrNull = (value) => value === null ? "null" : String(value);
  const uuidOrNull = (value) => value === null ? "null" : `${sqlLiteral(value)}::uuid`;
  return `select ops.submit_visit(
    ${sqlLiteral(scenario.authority)}::uuid,
    ${sqlLiteral(scenario.actor)}::uuid,
    ${sqlLiteral(operation)}::uuid,
    ${sqlLiteral(requestHash)},
    ${sqlLiteral(visit)}::uuid,
    ${sqlLiteral(subject)}::uuid,
    ${sqlLiteral(subjectKind)},
    ${sqlLiteral(displayName)},
    ${numberOrNull(subjectExpectedRevision)},
    ${sqlLiteral(technologyStatus)},
    ${sqlLiteral(receptivity)},
    ${sqlLiteral(locationStatus)},
    ${numberOrNull(latitude)},
    ${numberOrNull(longitude)},
    ${uuidOrNull(mission)},
    ${uuidOrNull(target)},
    ${numberOrNull(missionExpectedRevision)},
    ${numberOrNull(targetExpectedRevision)},
    ${holdMs}
  );`;
}

async function apiVisit(scenario, options = {}, connectionOptions = {}) {
  return await jsonQuery(submitVisitSql(scenario, options), {
    user: "ops_lab_api_login",
    ...connectionOptions,
  });
}

async function snapshotCheckpoint(scenario, pageLimit = 200) {
  const snapshot = await jsonQuery(
    `select ops.create_snapshot_v2(${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.actor)}::uuid, 0);`,
    { user: "ops_lab_api_login" },
  );
  let cursor = null;
  let page;
  do {
    page = await jsonQuery(
      `select ops.read_snapshot_page_v2(
        ${sqlLiteral(scenario.authority)}::uuid,
        ${sqlLiteral(scenario.actor)}::uuid,
        ${sqlLiteral(snapshot.snapshotId)}::uuid,
        ${sqlLiteral(cursor)},
        ${pageLimit}
      );`,
      { user: "ops_lab_api_login" },
    );
    cursor = page.nextCursor;
  } while (page.hasMore);
  return { snapshot, checkpoint: page.checkpoint };
}

async function readChanges(scenario, checkpoint, cursor = null, limit = 100, allowFailure = false, holdMs = 0) {
  const result = await psql(
    `select ops.read_changes_v2(
      ${sqlLiteral(scenario.authority)}::uuid,
      ${sqlLiteral(scenario.actor)}::uuid,
      ${sqlLiteral(checkpoint)},
      ${sqlLiteral(cursor)},
      ${limit},
      ${holdMs}
    );`,
    { user: "ops_lab_api_login", allowFailure },
  );
  return allowFailure ? result : parseJsonOutput(result);
}

function submitVisitV03Sql(adapted, holdMs = 0) {
  return `select ops.submit_visit_v03(
    ${sqlLiteral(adapted.authorityId)}::uuid,
    ${sqlLiteral(adapted.actorId)}::uuid,
    ${sqlLiteral(adapted.operationId)}::uuid,
    ${sqlLiteral(adapted.requestHash)},
    ${sqlLiteral(JSON.stringify(adapted.envelope))}::jsonb,
    ${holdMs}
  );`;
}

try {
  await run(pg.initdb, [
    "-D", clusterDirectory,
    "-U", "postgres",
    "-A", "trust",
    "--encoding=UTF8",
    "--no-locale",
  ]);
  await run(pg.pg_ctl, [
    "-D", clusterDirectory,
    "-l", logPath,
    "-o", `-h 127.0.0.1 -p ${port} -c max_connections=40 -c log_lock_waits=on -c deadlock_timeout=100ms`,
    "-w", "start",
  ], { stdioMode: "ignore" });
  clusterStarted = true;

  await createDatabase(database);
  await createDatabase(freshDatabase);
  await applyBaseline(database);
  await applyBaseline(freshDatabase);

  const serverVersionNum = await scalar("show server_version_num;");
  const serverVersion = await scalar("show server_version;");
  assert.equal(serverVersionNum, expectedServerVersionNum, `lab pins PostgreSQL ${expectedServerVersionNum}`);

  process.stdout.write(`# engine=PostgreSQL ${serverVersion} endpoint=127.0.0.1:${port} disposable=true\n`);
  process.stdout.write(`# credential_scan=clean checked_names=${sensitiveEnvironmentNames.length}\n`);

  await test("fresh builds are deterministic and roles are least-privilege", async () => {
    const dump = async (db) => {
      const result = await run(pg.pg_dump, [
        ...connectionArgs(db),
        "--schema-only",
        "--no-owner",
        "--no-privileges",
      ], { env: { PGPASSWORD: "", PGSSLMODE: "disable" } });
      return result.stdout
        .split(/\r?\n/)
        .filter((line) => !line.startsWith("\\restrict ") && !line.startsWith("\\unrestrict "))
        .join("\n");
    };
    const first = await dump(database);
    const second = await dump(freshDatabase);
    assert.equal(sha256(first), sha256(second));
    const directRead = await psql("select * from ops.subjects;", { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(directRead, /permission denied for table subjects/i);
    const directWrite = await psql("insert into ops.sync_authority_state(authority_id) values ('00000000-0000-4000-8000-000000000001');", { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(directWrite, /permission denied for table sync_authority_state/i);
    const roleEscalation = await psql("set role ops_lab_owner;", { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(roleEscalation, /permission denied to set role.*ops_lab_owner/i);
    const memberships = await scalar(`select string_agg(roleid::regrole::text || ':' || member::regrole::text, ',' order by 1)
      from pg_auth_members where member::regrole::text in ('ops_lab_api_login','ops_lab_migrator_login','ops_lab_migrator');`);
    assert.match(memberships, /ops_lab_api:ops_lab_api_login/);
    assert.match(memberships, /ops_lab_migrator:ops_lab_migrator_login/);
    assert.match(memberships, /ops_lab_owner:ops_lab_migrator/);
  });

  await test("READ COMMITTED transaction order is authority lock, access, receipt, then mutable checks", async () => {
    assert.equal(await scalar("show default_transaction_isolation;"), "read committed");
    const ordered = await scalar(`select
      strpos(lower(prosrc), 'from ops.sync_authority_state') > 0
      and strpos(lower(prosrc), 'from ops.sync_authority_state') < strpos(lower(prosrc), 'ops.current_access')
      and strpos(lower(prosrc), 'ops.current_access') < strpos(lower(prosrc), 'from ops.operation_receipts')
      and strpos(lower(prosrc), 'from ops.operation_receipts') < strpos(lower(prosrc), 'from ops.subjects')
      from pg_proc
      where oid = 'ops.submit_visit(uuid,uuid,uuid,text,uuid,uuid,text,text,bigint,text,text,text,numeric,numeric,uuid,uuid,bigint,bigint,integer)'::regprocedure;`);
    assert.equal(ordered, "t");
  });

  await test("unnamed provisional discovery persists without GPS coordinates", async () => {
    const scenario = ids(101);
    await setupScenario(scenario, { withSubject: false });
    const response = await apiVisit(scenario, {
      subjectKind: "provisional_discovery",
      displayName: null,
      subjectExpectedRevision: null,
      technologyStatus: "unknown",
      receptivity: "unknown",
      locationStatus: "denied",
    });
    assert.equal(response.revision, "1");
    const state = await jsonQuery(`select jsonb_build_object(
      'name', s.display_name,
      'kind', s.subject_kind,
      'location', v.location_status,
      'latitude', v.latitude,
      'longitude', v.longitude
    ) from ops.subjects s join ops.visits v using(authority_id, subject_id)
    where s.authority_id = ${sqlLiteral(scenario.authority)}::uuid;`);
    assert.deepEqual(state, {
      name: null,
      kind: "provisional_discovery",
      location: "denied",
      latitude: null,
      longitude: null,
    });
  });

  await test("visit and target completion commit five entities and one receipt atomically", async () => {
    const scenario = ids(102);
    await setupScenario(scenario, { withTarget: true });
    const response = await apiVisit(scenario, {
      mission: scenario.mission,
      target: scenario.target,
      missionExpectedRevision: 7n,
      targetExpectedRevision: 3n,
    });
    assert.equal(response.revision, "1");
    assert.equal(response.changeCount, 5);
    assert.equal(response.targetCompleted, true);
    const state = await jsonQuery(`select jsonb_build_object(
      'authorityRevision', a.current_revision::text,
      'subjectRevision', s.revision::text,
      'stage', s.commercial_stage,
      'targetRevision', t.revision::text,
      'targetStatus', t.status,
      'missionRevision', m.revision::text,
      'changes', (select count(*) from ops.sync_changes c where c.authority_id = a.authority_id),
      'receipts', (select count(*) from ops.operation_receipts r where r.authority_id = a.authority_id)
    ) from ops.sync_authority_state a
    join ops.subjects s using(authority_id)
    join ops.targets t using(authority_id, subject_id)
    join ops.missions m using(authority_id, mission_id)
    where a.authority_id = ${sqlLiteral(scenario.authority)}::uuid;`);
    assert.deepEqual(state, {
      authorityRevision: "1",
      subjectRevision: "12",
      stage: "open",
      targetRevision: "4",
      targetStatus: "completed",
      missionRevision: "8",
      changes: 5,
      receipts: 1,
    });
  });

  await test("stale revisions and mismatched target links roll back without publication", async () => {
    const stale = ids(103);
    await setupScenario(stale, { withTarget: true });
    const staleResult = await psql(submitVisitSql(stale, {
      subjectExpectedRevision: 10n,
      mission: stale.mission,
      target: stale.target,
      missionExpectedRevision: 7n,
      targetExpectedRevision: 3n,
    }), { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(staleResult, /REVISION_CONFLICT subject/);
    assert.equal(await scalar(`select current_revision || ':' ||
      (select count(*) from ops.operation_receipts where authority_id = ${sqlLiteral(stale.authority)}::uuid) || ':' ||
      (select count(*) from ops.sync_changes where authority_id = ${sqlLiteral(stale.authority)}::uuid)
      from ops.sync_authority_state where authority_id = ${sqlLiteral(stale.authority)}::uuid;`), "0:0:0");

    const mismatch = ids(104);
    await setupScenario(mismatch, { withMission: true });
    await addSubject(mismatch, mismatch.otherSubject);
    await psql(`insert into ops.targets(authority_id, target_id, mission_id, subject_id, status, revision)
      values (
        ${sqlLiteral(mismatch.authority)}::uuid,
        ${sqlLiteral(mismatch.target)}::uuid,
        ${sqlLiteral(mismatch.mission)}::uuid,
        ${sqlLiteral(mismatch.otherSubject)}::uuid,
        'pending',
        3
      );`);
    const mismatchResult = await psql(submitVisitSql(mismatch, {
      mission: mismatch.mission,
      target: mismatch.target,
      missionExpectedRevision: 7n,
      targetExpectedRevision: 3n,
    }), { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(mismatchResult, /TARGET_LINK_MISMATCH/);
    assert.equal(await scalar(`select current_revision from ops.sync_authority_state where authority_id = ${sqlLiteral(mismatch.authority)}::uuid;`), "0");
  });

  await test("authority lock orders late commits and reuses a rolled-back revision", async () => {
    const ordered = ids(105);
    await setupScenario(ordered);
    await addSubject(ordered, ordered.otherSubject);
    const firstSql = submitVisitSql(ordered, { holdMs: 700 });
    const secondSql = submitVisitSql(ordered, {
      operation: ordered.otherOperation,
      requestHash: commandHash("ordered-second"),
      visit: uuid("31000000", 105),
      subject: ordered.otherSubject,
    });
    const firstPromise = psql(firstSql, { user: "ops_lab_api_login", appName: "ops-lab-order-a" });
    await waitForPgSleep("ops-lab-order-a");
    const secondPromise = psql(secondSql, { user: "ops_lab_api_login", appName: "ops-lab-order-b" });
    const [first, second] = await Promise.all([firstPromise, secondPromise]);
    assert.equal(parseJsonOutput(first).revision, "1");
    assert.equal(parseJsonOutput(second).revision, "2");

    const rolled = ids(106);
    await setupScenario(rolled);
    await addSubject(rolled, rolled.otherSubject);
    const rollbackPromise = psql(`begin; ${submitVisitSql(rolled, { holdMs: 500 })} select pg_sleep(0.5); rollback;`, {
      user: "ops_lab_api_login",
      appName: "ops-lab-rollback-a",
    });
    await waitForPgSleep("ops-lab-rollback-a");
    const winnerPromise = psql(submitVisitSql(rolled, {
      operation: rolled.otherOperation,
      requestHash: commandHash("rollback-winner"),
      visit: uuid("31000000", 106),
      subject: rolled.otherSubject,
    }), { user: "ops_lab_api_login", appName: "ops-lab-rollback-b" });
    await Promise.all([rollbackPromise, winnerPromise]);
    const rollbackState = await scalar(`select current_revision || ':' ||
      (select count(*) from ops.operation_receipts where authority_id = ${sqlLiteral(rolled.authority)}::uuid) || ':' ||
      (select count(*) from ops.sync_changes where authority_id = ${sqlLiteral(rolled.authority)}::uuid)
      from ops.sync_authority_state where authority_id = ${sqlLiteral(rolled.authority)}::uuid;`);
    assert.equal(rollbackState, "1:1:3");
  });

  await test("concurrent identical retries replay one receipt before stale preconditions", async () => {
    const scenario = ids(107);
    await setupScenario(scenario);
    const requestHash = commandHash("same-hash-concurrent");
    const firstPromise = psql(submitVisitSql(scenario, { requestHash, holdMs: 700 }), {
      user: "ops_lab_api_login",
      appName: "ops-lab-same-a",
    });
    await waitForPgSleep("ops-lab-same-a");
    const secondPromise = psql(submitVisitSql(scenario, { requestHash }), {
      user: "ops_lab_api_login",
      appName: "ops-lab-same-b",
    });
    const [first, second] = await Promise.all([firstPromise, secondPromise]);
    assert.deepEqual(parseJsonOutput(first), parseJsonOutput(second));
    assert.equal(await scalar(`select
      (select count(*) from ops.operation_receipts where authority_id = ${sqlLiteral(scenario.authority)}::uuid) || ':' ||
      (select count(*) from ops.visits where authority_id = ${sqlLiteral(scenario.authority)}::uuid) || ':' ||
      (select current_revision from ops.sync_authority_state where authority_id = ${sqlLiteral(scenario.authority)}::uuid);`), "1:1:1");
  });

  await test("concurrent changed-hash retry loses with no second domain effect", async () => {
    const scenario = ids(108);
    await setupScenario(scenario);
    const firstPromise = psql(submitVisitSql(scenario, { requestHash: commandHash("winner"), holdMs: 700 }), {
      user: "ops_lab_api_login",
      appName: "ops-lab-conflict-a",
    });
    await waitForPgSleep("ops-lab-conflict-a");
    const loserPromise = psql(submitVisitSql(scenario, { requestHash: commandHash("loser") }), {
      user: "ops_lab_api_login",
      appName: "ops-lab-conflict-b",
      allowFailure: true,
    });
    const [winner, loser] = await Promise.all([firstPromise, loserPromise]);
    assert.equal(parseJsonOutput(winner).revision, "1");
    assertFailure(loser, /IDEMPOTENCY_CONFLICT/);
    assert.equal(await scalar(`select count(*) from ops.visits where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`), "1");
  });

  await test("receipt replay requires current authorization and the original scope", async () => {
    const scenario = ids(109);
    await setupScenario(scenario);
    const requestHash = commandHash("authorized-replay");
    const accepted = await apiVisit(scenario, { requestHash });
    const replay = await apiVisit(scenario, { requestHash, subjectExpectedRevision: 1n });
    assert.deepEqual(replay, accepted, "stale mutable revision was not re-run on authorized replay");

    await psql(`update ops.actor_access set scope_hash = ${sqlLiteral(scopeB)}, permission_revision = permission_revision + 1
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid and actor_id = ${sqlLiteral(scenario.actor)}::uuid;`);
    const changedScope = await psql(submitVisitSql(scenario, { requestHash }), { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(changedScope, /RESNAPSHOT_REQUIRED.*SCOPE_CHANGED_BEFORE_RECEIPT_REPLAY/);

    await psql(`update ops.actor_access set active = false
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid and actor_id = ${sqlLiteral(scenario.actor)}::uuid;`);
    const revoked = await psql(submitVisitSql(scenario, { requestHash }), { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(revoked, /PERMISSION_DENIED/);
  });

  await test("snapshot lock gives a fixed HWM on both sides of a waiting command", async () => {
    const snapshotFirst = ids(110);
    await setupScenario(snapshotFirst);
    const snapshotPromise = psql(`select ops.create_snapshot(
      ${sqlLiteral(snapshotFirst.authority)}::uuid,
      ${sqlLiteral(snapshotFirst.actor)}::uuid,
      700
    );`, { user: "ops_lab_api_login", appName: "ops-lab-snapshot-first" });
    await waitForPgSleep("ops-lab-snapshot-first");
    const commandPromise = psql(submitVisitSql(snapshotFirst), { user: "ops_lab_api_login", appName: "ops-lab-command-waits" });
    const [snapshotResult, commandResult] = await Promise.all([snapshotPromise, commandPromise]);
    assert.equal(parseJsonOutput(snapshotResult).highWaterRevision, "0");
    assert.equal(parseJsonOutput(commandResult).revision, "1");

    const commandFirst = ids(111);
    await setupScenario(commandFirst);
    const delayedCommand = psql(submitVisitSql(commandFirst, { holdMs: 700 }), { user: "ops_lab_api_login", appName: "ops-lab-command-first" });
    await waitForPgSleep("ops-lab-command-first");
    const waitingSnapshot = psql(`select ops.create_snapshot(
      ${sqlLiteral(commandFirst.authority)}::uuid,
      ${sqlLiteral(commandFirst.actor)}::uuid,
      0
    );`, { user: "ops_lab_api_login", appName: "ops-lab-snapshot-waits" });
    const [commandDone, snapshotDone] = await Promise.all([delayedCommand, waitingSnapshot]);
    assert.equal(parseJsonOutput(commandDone).revision, "1");
    assert.equal(parseJsonOutput(snapshotDone).highWaterRevision, "1");
  });

  await test("permission change serializes with snapshot and invalidates later pages", async () => {
    const scenario = ids(112);
    await setupScenario(scenario, { withMission: true });
    const snapshotPromise = psql(`select ops.create_snapshot(
      ${sqlLiteral(scenario.authority)}::uuid,
      ${sqlLiteral(scenario.actor)}::uuid,
      700
    );`, { user: "ops_lab_api_login", appName: "ops-lab-scope-snapshot" });
    await waitForPgSleep("ops-lab-scope-snapshot");
    const scopeChangePromise = psql(`update ops.actor_access
      set scope_hash = ${sqlLiteral(scopeB)}, permission_revision = permission_revision + 1
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid and actor_id = ${sqlLiteral(scenario.actor)}::uuid;`, {
      appName: "ops-lab-scope-change",
    });
    const [snapshotResult] = await Promise.all([snapshotPromise, scopeChangePromise]);
    const snapshot = parseJsonOutput(snapshotResult);
    assert.equal(snapshot.scopeHash, scopeA);
    const page = await psql(`select ops.read_snapshot_page(
      ${sqlLiteral(scenario.authority)}::uuid,
      ${sqlLiteral(scenario.actor)}::uuid,
      ${sqlLiteral(snapshot.snapshotId)}::uuid,
      null,
      1
    );`, { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(page, /RESNAPSHOT_REQUIRED preserveOutbox=true reason=SCOPE_CHANGED/);

    const paged = ids(117);
    await setupScenario(paged, { withTarget: true });
    const pagedSnapshot = await jsonQuery(`select ops.create_snapshot(
      ${sqlLiteral(paged.authority)}::uuid,
      ${sqlLiteral(paged.actor)}::uuid,
      0
    );`, { user: "ops_lab_api_login" });
    const firstPage = await jsonQuery(`select ops.read_snapshot_page(
      ${sqlLiteral(paged.authority)}::uuid,
      ${sqlLiteral(paged.actor)}::uuid,
      ${sqlLiteral(pagedSnapshot.snapshotId)}::uuid,
      null,
      1
    );`, { user: "ops_lab_api_login" });
    assert.equal(firstPage.hasMore, true);
    await psql(`update ops.actor_access set scope_hash = ${sqlLiteral(scopeB)}, permission_revision = permission_revision + 1
      where authority_id = ${sqlLiteral(paged.authority)}::uuid and actor_id = ${sqlLiteral(paged.actor)}::uuid;`);
    const secondPage = await psql(`select ops.read_snapshot_page(
      ${sqlLiteral(paged.authority)}::uuid,
      ${sqlLiteral(paged.actor)}::uuid,
      ${sqlLiteral(pagedSnapshot.snapshotId)}::uuid,
      ${sqlLiteral(firstPage.nextCursor)},
      1
    );`, { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(secondPage, /RESNAPSHOT_REQUIRED preserveOutbox=true reason=SCOPE_CHANGED/);
  });

  await test("change pages keep whole revisions, fixed HWM, and cursor/checkpoint binding", async () => {
    const scenario = ids(113);
    await setupScenario(scenario, { withTarget: true });
    await addSubject(scenario, scenario.otherSubject);
    const { checkpoint: checkpoint0 } = await snapshotCheckpoint(scenario);

    await apiVisit(scenario, {
      mission: scenario.mission,
      target: scenario.target,
      missionExpectedRevision: 7n,
      targetExpectedRevision: 3n,
      requestHash: commandHash("page-atomic"),
    });
    await apiVisit(scenario, {
      operation: scenario.otherOperation,
      requestHash: commandHash("page-second"),
      visit: uuid("31000000", 113),
      subject: scenario.otherSubject,
    });

    const firstPage = await readChanges(scenario, checkpoint0, null, 1);
    assert.equal(firstPage.throughRevision, "2");
    assert.equal(firstPage.pageEndRevision, "1");
    assert.equal(firstPage.changes.length, 5, "limit expanded through the complete revision");
    assert.ok(firstPage.changes.every((change) => change.revision === "1"));

    const mismatch = await readChanges(scenario, checkpoint0, firstPage.nextCursor, 1, true);
    assertFailure(mismatch, /CURSOR_CHECKPOINT_MISMATCH/);

    await addSubject(scenario, uuid("52000000", 113));
    await apiVisit(scenario, {
      operation: uuid("22000000", 113),
      requestHash: commandHash("page-third"),
      visit: uuid("32000000", 113),
      subject: uuid("52000000", 113),
    });

    const secondPage = await readChanges(scenario, firstPage.checkpoint, firstPage.nextCursor, 1);
    assert.equal(secondPage.throughRevision, "2");
    assert.equal(secondPage.pageEndRevision, "2");
    assert.ok(secondPage.changes.every((change) => change.revision === "2"));
    const nextCycle = await readChanges(scenario, secondPage.checkpoint, null, 100);
    assert.equal(nextCycle.throughRevision, "3");
    assert.ok(nextCycle.changes.every((change) => change.revision === "3"));

    const raw = await readChanges(scenario, "1", null, 10, true);
    assertFailure(raw, /RESNAPSHOT_REQUIRED preserveOutbox=true/);
    const tamperedCheckpoint = `${checkpoint0.slice(0, -1)}${checkpoint0.endsWith("A") ? "B" : "A"}`;
    const tampered = await readChanges(scenario, tamperedCheckpoint, null, 10, true);
    assertFailure(tampered, /RESNAPSHOT_REQUIRED preserveOutbox=true reason=INVALID_SIGNATURE/);
  });

  await test("scope change between change pages forces resnapshot while preserving outbox", async () => {
    const scenario = ids(114);
    await setupScenario(scenario);
    await addSubject(scenario, scenario.otherSubject);
    const { checkpoint: checkpoint0 } = await snapshotCheckpoint(scenario);
    await apiVisit(scenario, { requestHash: commandHash("scope-page-one") });
    await apiVisit(scenario, {
      operation: scenario.otherOperation,
      requestHash: commandHash("scope-page-two"),
      visit: uuid("31000000", 114),
      subject: scenario.otherSubject,
    });
    const firstPage = await readChanges(scenario, checkpoint0, null, 1);
    assert.equal(firstPage.hasMore, true);
    await psql(`update ops.actor_access set scope_hash = ${sqlLiteral(scopeB)}, permission_revision = permission_revision + 1
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid and actor_id = ${sqlLiteral(scenario.actor)}::uuid;`);
    const denied = await readChanges(scenario, firstPage.checkpoint, firstPage.nextCursor, 1, true);
    assertFailure(denied, /RESNAPSHOT_REQUIRED preserveOutbox=true/);
  });

  await test("bigint authority revisions cross the JSON boundary as exact decimal strings", async () => {
    const scenario = ids(115);
    await setupScenario(scenario, { authorityRevision: 9007199254740991n, subjectRevision: 1n });
    const response = await apiVisit(scenario, { subjectExpectedRevision: 1n });
    assert.equal(response.revision, "9007199254740992");
    const stored = await scalar(`select pg_typeof(revision)::text || ':' || (response->>'revision') || ':' || jsonb_typeof(response->'revision')
      from ops.operation_receipts where actor_id = ${sqlLiteral(scenario.actor)}::uuid and operation_id = ${sqlLiteral(scenario.operation)}::uuid;`);
    assert.equal(stored, "bigint:9007199254740992:string");
  });

  await test("tombstones survive day 31 and expire only after the 45-day floor", async () => {
    const scenario = ids(116);
    await setupScenario(scenario, { subjectRevision: 1n });
    const requestHash = commandHash("delete-subject");
    const response = await jsonQuery(`select ops.delete_subject(
      ${sqlLiteral(scenario.authority)}::uuid,
      ${sqlLiteral(scenario.actor)}::uuid,
      ${sqlLiteral(scenario.operation)}::uuid,
      ${sqlLiteral(requestHash)},
      ${sqlLiteral(scenario.subject)}::uuid,
      1
    );`, { user: "ops_lab_api_login" });
    assert.equal(response.revision, "1");
    await psql(`update ops.sync_changes set committed_at = clock_timestamp() - interval '31 days'
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`);
    assert.equal(await scalar("select ops.purge_expired_changes(clock_timestamp());"), "0");
    assert.equal(await scalar(`select count(*) from ops.sync_changes where authority_id = ${sqlLiteral(scenario.authority)}::uuid and change_type = 'delete';`), "1");
    await psql(`update ops.sync_changes set committed_at = clock_timestamp() - interval '46 days'
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`);
    assert.equal(await scalar("select ops.purge_expired_changes(clock_timestamp());"), "1");
    assert.equal(await scalar(`select count(*) from ops.operation_receipts where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`), "1", "permanent receipt remains");
  });

  await test("purged tombstones advance a durable authority floor and reject older checkpoints", async () => {
    const scenario = ids(201);
    await setupScenario(scenario, { subjectRevision: 1n });
    const { checkpoint } = await snapshotCheckpoint(scenario);
    await jsonQuery(`select ops.delete_subject_scoped(
      ${sqlLiteral(scenario.authority)}::uuid,
      ${sqlLiteral(scenario.actor)}::uuid,
      ${sqlLiteral(scenario.operation)}::uuid,
      ${sqlLiteral(commandHash("retention-floor-delete"))},
      ${sqlLiteral(scenario.subject)}::uuid,
      1
    );`, { user: "ops_lab_api_login" });
    await psql(`update ops.sync_changes set committed_at = clock_timestamp() - interval '46 days'
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`);
    assert.equal(await scalar("select ops.purge_expired_changes_v2(clock_timestamp(), 0);"), "1");
    assert.equal(await scalar(`select current_revision || ':' || retention_floor_revision || ':' ||
      (select count(*) from ops.sync_changes where authority_id = ${sqlLiteral(scenario.authority)}::uuid)
      from ops.sync_authority_state where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`), "1:1:0");
    const stale = await readChanges(scenario, checkpoint, null, 100, true);
    assertFailure(stale, /RESNAPSHOT_REQUIRED preserveOutbox=true reason=CHECKPOINT_BELOW_RETENTION_FLOOR/);
    assert.equal(await scalar(`select count(*) from ops.operation_receipts where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`), "1");
  });

  await test("cleanup removes only complete revisions and advances the floor atomically", async () => {
    const scenario = ids(202);
    await setupScenario(scenario, { withTarget: true });
    await apiVisit(scenario, {
      mission: scenario.mission,
      target: scenario.target,
      missionExpectedRevision: 7n,
      targetExpectedRevision: 3n,
      requestHash: commandHash("whole-revision-cleanup"),
    });
    await psql(`update ops.sync_changes
      set committed_at = case when ordinal < 4 then clock_timestamp() - interval '46 days' else clock_timestamp() - interval '10 days' end
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid and revision = 1;`);
    assert.equal(await scalar("select ops.purge_expired_changes_v2(clock_timestamp(), 0);"), "0");
    assert.equal(await scalar(`select retention_floor_revision || ':' || count(c.*)
      from ops.sync_authority_state s left join ops.sync_changes c using(authority_id)
      where s.authority_id = ${sqlLiteral(scenario.authority)}::uuid
      group by retention_floor_revision;`), "0:5");
    await psql(`update ops.sync_changes set committed_at = clock_timestamp() - interval '46 days'
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid and revision = 1;`);
    assert.equal(await scalar("select ops.purge_expired_changes_v2(clock_timestamp(), 0);"), "5");
    assert.equal(await scalar(`select retention_floor_revision from ops.sync_authority_state
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`), "1");
  });

  await test("change-page generation and cleanup serialize on the authority row", async () => {
    const scenario = ids(203);
    await setupScenario(scenario, { subjectRevision: 1n });
    const { checkpoint } = await snapshotCheckpoint(scenario);
    await jsonQuery(`select ops.delete_subject_scoped(
      ${sqlLiteral(scenario.authority)}::uuid,
      ${sqlLiteral(scenario.actor)}::uuid,
      ${sqlLiteral(scenario.operation)}::uuid,
      ${sqlLiteral(commandHash("cleanup-page-race"))},
      ${sqlLiteral(scenario.subject)}::uuid,
      1
    );`, { user: "ops_lab_api_login" });
    await psql(`update ops.sync_changes set committed_at = clock_timestamp() - interval '46 days'
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`);

    const pagePromise = psql(`select ops.read_changes_v2(
      ${sqlLiteral(scenario.authority)}::uuid,
      ${sqlLiteral(scenario.actor)}::uuid,
      ${sqlLiteral(checkpoint)}, null, 100, 700
    );`, { user: "ops_lab_api_login", appName: "ops-lab-page-holds" });
    await waitForPgSleep("ops-lab-page-holds");
    const purgePromise = psql("select ops.purge_expired_changes_v2(clock_timestamp(), 0);", {
      appName: "ops-lab-purge-waits",
    });
    await waitForLock("ops-lab-purge-waits");
    const [pageResult, purgeResult] = await Promise.all([pagePromise, purgePromise]);
    const page = parseJsonOutput(pageResult);
    assert.equal(page.changes.length, 1);
    assert.equal(page.changes[0].changeType, "delete");
    assert.equal(purgeResult.stdout.trim(), "1");
    assert.equal(await scalar(`select retention_floor_revision from ops.sync_authority_state
      where authority_id = ${sqlLiteral(scenario.authority)}::uuid;`), "1");
  });

  await test("two restricted actors receive disjoint objects, tombstones, and nonenumerating denials", async () => {
    const scenario = ids(204);
    await psql(`
      insert into ops.sync_authority_state(authority_id) values (${sqlLiteral(scenario.authority)}::uuid);
      insert into ops.actor_access(authority_id, actor_id, active, can_read, can_command, scope_hash, unrestricted_objects)
      values
        (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.actor)}::uuid, true, true, true, ${sqlLiteral(scopeA)}, false),
        (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.otherActor)}::uuid, true, true, true, ${sqlLiteral(scopeB)}, false);
      insert into ops.subjects(authority_id, subject_id, subject_kind, display_name, technology_status, receptivity, commercial_stage, revision)
      values
        (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.subject)}::uuid, 'lead', 'Actor A lead', 'unknown', 'unknown', 'open', 1),
        (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.otherSubject)}::uuid, 'lead', 'Actor B lead', 'unknown', 'unknown', 'open', 1);
      insert into ops.actor_object_scope(authority_id, actor_id, entity_type, entity_id)
      values
        (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.actor)}::uuid, 'lead', ${sqlLiteral(scenario.subject)}::uuid),
        (${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(scenario.otherActor)}::uuid, 'lead', ${sqlLiteral(scenario.otherSubject)}::uuid);
    `);

    const snapshotFor = async (actor) => {
      const snapshot = await jsonQuery(`select ops.create_snapshot_v2(
        ${sqlLiteral(scenario.authority)}::uuid, ${sqlLiteral(actor)}::uuid, 0
      );`, { user: "ops_lab_api_login" });
      return await jsonQuery(`select ops.read_snapshot_page_v2(
        ${sqlLiteral(scenario.authority)}::uuid,
        ${sqlLiteral(actor)}::uuid,
        ${sqlLiteral(snapshot.snapshotId)}::uuid,
        null, 200
      );`, { user: "ops_lab_api_login" });
    };
    const pageA = await snapshotFor(scenario.actor);
    const pageB = await snapshotFor(scenario.otherActor);
    assert.deepEqual(pageA.items.map((item) => item.entityId), [scenario.subject]);
    assert.deepEqual(pageB.items.map((item) => item.entityId), [scenario.otherSubject]);

    const denied = await psql(`select ops.delete_subject_scoped(
      ${sqlLiteral(scenario.authority)}::uuid,
      ${sqlLiteral(scenario.actor)}::uuid,
      ${sqlLiteral(scenario.otherOperation)}::uuid,
      ${sqlLiteral(commandHash("cross-object-delete"))},
      ${sqlLiteral(scenario.otherSubject)}::uuid,
      1
    );`, { user: "ops_lab_api_login", allowFailure: true });
    assertFailure(denied, /OBJECT_SCOPE_DENIED/);
    assert.doesNotMatch(`${denied.stderr}\n${denied.stdout}`, new RegExp(scenario.otherSubject, "i"));

    await jsonQuery(`select ops.delete_subject_scoped(
      ${sqlLiteral(scenario.authority)}::uuid,
      ${sqlLiteral(scenario.actor)}::uuid,
      ${sqlLiteral(scenario.operation)}::uuid,
      ${sqlLiteral(commandHash("own-object-delete"))},
      ${sqlLiteral(scenario.subject)}::uuid,
      1
    );`, { user: "ops_lab_api_login" });
    const changesA = await readChanges(scenario, pageA.checkpoint);
    const actorBScenario = { ...scenario, actor: scenario.otherActor };
    const changesB = await readChanges(actorBScenario, pageB.checkpoint);
    assert.equal(changesA.changes.length, 1);
    assert.equal(changesA.changes[0].entityId, scenario.subject);
    assert.deepEqual(changesB.changes, []);
    assert.equal(changesB.pageEndRevision, "1");
    assert.doesNotMatch(JSON.stringify(changesB), new RegExp(scenario.subject, "i"));
  });

  await test("server adapter derives identity, hashes validated JCS, and emits approved typed projections", async () => {
    const scenario = ids(205);
    await setupScenario(scenario, { withTarget: true });
    const { checkpoint } = await snapshotCheckpoint(scenario);
    const envelope = {
      operationId: scenario.operation,
      issuedAt: "2026-12-13T17:00:00Z",
      command: {
        type: "record_visit",
        visitId: scenario.visit,
        missionId: scenario.mission,
        subjectRef: { kind: "lead", leadId: scenario.subject },
        capturedAt: "2026-12-13T16:59:00Z",
        technologyStatus: "no_system",
        receptivity: "good",
        housingObservation: { count: 100, provenance: "third_party_report", sourceNote: "Reported by the guard." },
        notes: "Contact was receptive.",
        achievements: ["contact_obtained", "business_card_delivered"],
        nextAction: { kind: "prepare_proposal", note: "Use the confirmed contact." },
        locationCapture: {
          status: "captured",
          sample: {
            latitude: 14.634915,
            longitude: -90.506882,
            accuracyMeters: 8.4,
            source: "device_gps",
            capturedAt: "2026-12-13T16:58:50Z",
          },
        },
        targetCompletion: {
          completeTarget: true,
          missionId: scenario.mission,
          targetId: scenario.target,
          missionExpectedRevision: "7",
          targetExpectedRevision: "3",
        },
        subjectExpectedRevision: "11",
      },
    };
    const session = { authorityId: scenario.authority, actorId: scenario.actor, authenticated: true };
    const adapted = adaptValidatedCommand(session, envelope);
    const reordered = {
      command: {
        subjectExpectedRevision: "11",
        targetCompletion: { targetExpectedRevision: "3", missionExpectedRevision: "7", targetId: scenario.target, missionId: scenario.mission, completeTarget: true },
        locationCapture: { sample: { capturedAt: "2026-12-13T16:58:50Z", source: "device_gps", accuracyMeters: 8.4, longitude: -90.506882, latitude: 14.634915 }, status: "captured" },
        nextAction: { note: "Use the confirmed contact.", kind: "prepare_proposal" },
        achievements: ["contact_obtained", "business_card_delivered"],
        notes: "Contact was receptive.",
        housingObservation: { sourceNote: "Reported by the guard.", provenance: "third_party_report", count: 100 },
        receptivity: "good",
        technologyStatus: "no_system",
        capturedAt: "2026-12-13T16:59:00Z",
        subjectRef: { leadId: scenario.subject, kind: "lead" },
        missionId: scenario.mission,
        visitId: scenario.visit,
        type: "record_visit",
      },
      issuedAt: "2026-12-13T17:00:00Z",
      operationId: scenario.operation,
    };
    assert.equal(adaptValidatedCommand(session, reordered).requestHash, adapted.requestHash);
    assert.throws(() => adaptValidatedCommand(session, { ...envelope, actorId: scenario.otherActor }), /body\.actorId is not allowed/);
    assert.throws(() => adaptValidatedCommand({ ...session, authenticated: false }, envelope), /UNAUTHENTICATED/);
    const otherSession = adaptValidatedCommand({ ...session, actorId: scenario.otherActor }, envelope);
    assert.equal(otherSession.actorId, scenario.otherActor);
    assert.equal(otherSession.requestHash, adapted.requestHash);

    const response = await jsonQuery(submitVisitV03Sql(adapted), { user: "ops_lab_api_login" });
    assert.equal(response.revision, "1");
    assert.equal(await scalar(`select actor_id || ':' || request_hash from ops.operation_receipts
      where operation_id = ${sqlLiteral(scenario.operation)}::uuid;`), `${scenario.actor}:${adapted.requestHash}`);

    const changePage = await readChanges(scenario, checkpoint, null, 1);
    assert.equal(changePage.scopeHash, scopeA);
    assert.equal(changePage.changes.length, 5);
    assert.ok(changePage.changes.every((change) => change.changeType === "upsert" && change.item && change.operationId && change.committedAt));
    const openapi = JSON.parse(await readFile(path.resolve(labDirectory, "..", "remediation", "openapi", "ops-v1.openapi.json"), "utf8"));
    const schemaByEntity = {
      lead: "LeadProjection",
      visit: "VisitProjection",
      target: "TargetProjection",
      mission: "MissionProjection",
      activity: "ActivityProjection",
    };
    for (const change of changePage.changes) {
      const schema = openapi.components.schemas[schemaByEntity[change.item.entityType]];
      assert.ok(schema, `known projection for ${change.item.entityType}`);
      assert.ok(schema.required.every((key) => key in change.item.data), `${change.item.entityType} required fields`);
      assert.ok(Object.keys(change.item.data).every((key) => key in schema.properties), `${change.item.entityType} closed fields`);
    }
    const visit = changePage.changes.find((change) => change.item.entityType === "visit").item.data;
    assert.deepEqual(visit.housingObservation, envelope.command.housingObservation);
    assert.deepEqual(visit.achievements, envelope.command.achievements);
    assert.deepEqual(visit.nextAction, envelope.command.nextAction);
    assert.deepEqual(visit.locationCapture, envelope.command.locationCapture);
    assert.deepEqual(visit.completedTarget, { missionId: scenario.mission, targetId: scenario.target });
  });

  await test("checkpoint kid, expiry, overlap rotation, retirement, and unknown keys fail closed", async () => {
    const scenario = ids(206);
    await setupScenario(scenario);
    const { checkpoint: oldCheckpoint } = await snapshotCheckpoint(scenario);
    const oldHeader = JSON.parse(Buffer.from(oldCheckpoint.split(".")[0], "base64url").toString("utf8"));
    assert.deepEqual(oldHeader, { alg: "HS256", kid: "lab-v1", typ: "OPS_SYNC" });

    const unknownHeader = Buffer.from(JSON.stringify({ alg: "HS256", kid: "missing-key", typ: "OPS_SYNC" })).toString("base64url");
    const unknownToken = [unknownHeader, ...oldCheckpoint.split(".").slice(1)].join(".");
    const unknown = await readChanges(scenario, unknownToken, null, 10, true);
    assertFailure(unknown, /RESNAPSHOT_REQUIRED preserveOutbox=true reason=UNKNOWN_KEY_ID/);

    await psql(`
      update ops.token_keys
      set can_sign = false, sign_until = '2026-12-14T12:00:00Z', verify_until = '2026-12-15T12:00:00Z'
      where key_id = 'lab-v1';
      insert into ops.token_keys(key_id, secret, active, can_sign, not_before, sign_until, verify_until)
      values ('lab-v2', decode(repeat('ab', 32), 'hex'), true, true, '2026-12-13T12:00:00Z', '2027-02-01T00:00:00Z', '2027-03-01T00:00:00Z');
    `);
    const { checkpoint: newCheckpoint } = await snapshotCheckpoint(scenario);
    const newHeader = JSON.parse(Buffer.from(newCheckpoint.split(".")[0], "base64url").toString("utf8"));
    assert.equal(newHeader.kid, "lab-v2");
    await psql("update ops.lab_clock set now_at = '2026-12-14T12:00:00Z' where singleton;");
    assert.equal((await readChanges(scenario, oldCheckpoint)).pageEndRevision, "0", "old key verifies during overlap");
    assert.equal((await readChanges(scenario, newCheckpoint)).pageEndRevision, "0");

    await psql("update ops.lab_clock set now_at = '2026-12-16T12:00:00Z' where singleton;");
    const retired = await readChanges(scenario, oldCheckpoint, null, 10, true);
    assertFailure(retired, /RESNAPSHOT_REQUIRED preserveOutbox=true reason=KEY_RETIRED/);
    assert.equal((await readChanges(scenario, newCheckpoint)).pageEndRevision, "0");

    await psql("update ops.lab_clock set now_at = '2027-01-13T12:00:00Z' where singleton;");
    const expired = await readChanges(scenario, newCheckpoint, null, 10, true);
    assertFailure(expired, /RESNAPSHOT_REQUIRED preserveOutbox=true reason=TOKEN_EXPIRED/);
    await psql("update ops.lab_clock set now_at = '2026-12-13T12:00:00Z' where singleton;");
  });

  await test("local custom-format backup restores data, receipts, grants, and function owners", async () => {
    await run(pg.pg_dump, [
      ...connectionArgs(database),
      "--format=custom",
      "--file", backupPath,
    ], { env: { PGPASSWORD: "", PGSSLMODE: "disable" } });
    await createDatabase(restoreDatabase);
    await run(pg.pg_restore, [
      ...connectionArgs(restoreDatabase),
      "--exit-on-error",
      backupPath,
    ], { env: { PGPASSWORD: "", PGSSLMODE: "disable" } });

    const digestQuery = `select md5(jsonb_build_object(
      'authorities', (select count(*) from ops.sync_authority_state),
      'authorityRevisionSum', (select sum(current_revision)::text from ops.sync_authority_state),
      'subjects', (select count(*) from ops.subjects),
      'visits', (select count(*) from ops.visits),
      'receipts', (select count(*) from ops.operation_receipts),
      'receiptRevisionSum', (select sum(revision)::text from ops.operation_receipts),
      'changes', (select count(*) from ops.sync_changes),
      'snapshots', (select count(*) from ops.sync_snapshots)
    )::text);`;
    assert.equal(await scalar(digestQuery), await scalar(digestQuery, { db: restoreDatabase }));
    assert.equal(await scalar(`select pg_get_userbyid(proowner) from pg_proc
      where oid = 'ops.submit_visit(uuid,uuid,uuid,text,uuid,uuid,text,text,bigint,text,text,text,numeric,numeric,uuid,uuid,bigint,bigint,integer)'::regprocedure;`, { db: restoreDatabase }), "ops_lab_owner");
    const restoredDirectRead = await psql("select * from ops.operation_receipts;", {
      db: restoreDatabase,
      user: "ops_lab_api_login",
      allowFailure: true,
    });
    assertFailure(restoredDirectRead, /permission denied for table operation_receipts/i);
  });

  const failed = results.filter((result) => !result.ok);
  const summary = {
    mission: "OPS-LAB-002",
    serverVersion,
    serverVersionNum,
    endpoint: "127.0.0.1",
    disposableCluster: true,
    remoteCredentialBindings: sensitiveEnvironmentNames,
    tests: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    schemaSha256: sha256(Buffer.concat(await Promise.all(baselinePaths.map((file) => readFile(file))))),
    backupFormat: "PostgreSQL custom",
  };
  process.stdout.write(`1..${results.length}\n`);
  process.stdout.write(`# summary ${JSON.stringify(summary)}\n`);
  if (failed.length) process.exitCode = 1;
} finally {
  if (clusterStarted) {
    await run(pg.pg_ctl, ["-D", clusterDirectory, "-m", "fast", "-w", "stop"], { allowFailure: true });
  }
  const resolvedTemp = path.resolve(tempRoot);
  const resolvedRoot = path.resolve(tmpdir());
  if (!resolvedTemp.startsWith(`${resolvedRoot}${path.sep}`) || !path.basename(resolvedTemp).startsWith("minerva-ops-lab-002-")) {
    throw new Error(`Refusing to remove unexpected path ${resolvedTemp}`);
  }
  if (process.env.OPS_LAB_KEEP_TEMP === "1") {
    process.stdout.write(`# retained_temp=${resolvedTemp}\n`);
  } else {
    await rm(resolvedTemp, { recursive: true, force: true });
  }
}
