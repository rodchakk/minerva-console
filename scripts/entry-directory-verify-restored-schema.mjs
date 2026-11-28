// Read-only, local restore gate. No hosted database access. Requires psql and
// local PostgreSQL env variables (PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSFILE).
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
const host=process.env.PGHOST;
assert.ok(["127.0.0.1","localhost","::1"].includes(host),"Loopback PGHOST required.");
assert.ok(process.env.PGDATABASE && process.env.PGPORT && process.env.PGUSER,"Explicit local database parameters required.");
assert.ok(!process.env.PGSERVICE && !process.env.PGSERVICEFILE && !process.env.PGHOSTADDR,"Unset alternate libpq targets.");
assert.match(process.env.PGDATABASE,/^entry_[a-z0-9_]*restore[a-z0-9_]*$/,"Dedicated entry_*restore* database required.");
const baseline=JSON.parse(readFileSync(new URL("../supabase/tests/candidates/entry_directory_schema_baseline_20261128.json",import.meta.url),"utf8"));
const query=readFileSync(new URL("../supabase/tests/candidates/entry_directory_schema_fingerprint.sql",import.meta.url),"utf8");
const psql=(q)=>execFileSync("psql",["-XAt","-F","\t","-v","ON_ERROR_STOP=1"],{input:q,encoding:"utf8",env:{...process.env,PGOPTIONS:"-c default_transaction_read_only=on -c search_path=public,extensions"},stdio:["pipe","pipe","inherit"]}).trim();
assert.equal(psql("select current_setting('server_version_num')::int / 10000;"),"17","PostgreSQL 17 required.");
const actual=psql(query).split(/\r?\n/).map(line=>{const [kind,count,fingerprint]=line.split("\t");return {kind,count:Number(count),fingerprint};});
const expected=baseline.fingerprints;
const mismatches=expected.filter(e=>!actual.some(a=>a.kind===e.kind&&a.count===e.count&&a.fingerprint===e.fingerprint));
const extra=actual.filter(a=>!expected.some(e=>e.kind===a.kind));
if(mismatches.length||extra.length){console.error(JSON.stringify({status:"NO-GO",mismatches:mismatches.map(e=>e.kind),extra:extra.map(e=>e.kind)},null,2));process.exit(1);}
console.log(JSON.stringify({status:"SCHEMA_MATCH_ONLY",fingerprints:actual,warning:"Not backup restore certification or production approval. Continue full application, authorization and concurrency tests."},null,2));
