// Read-only ENTRY restored schema drift gate. No hosted targets; no data dump.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
const env=process.env;
assert.ok(["127.0.0.1","localhost","::1"].includes(env.PGHOST),"Loopback PGHOST required");
assert.match(env.PGDATABASE??"",/^entry_[a-z0-9_]*restore[a-z0-9_]*$/,"Dedicated ENTRY restore database required");
assert.match(env.PGPORT??"",/^\d+$/,"Explicit local PGPORT required");
assert.ok(env.PGUSER,"Explicit PGUSER required");
assert.ok(!env.PGSERVICE&&!env.PGSERVICEFILE&&!env.PGHOSTADDR,"Unset alternate libpq targets");
const manifestPath=process.argv[2];
assert.ok(manifestPath,"Supply the manifest captured at the backup cut (JSON); never silently accept an older observation");
const baseline=JSON.parse(readFileSync(manifestPath,"utf8"));
assert.equal(baseline.project,"ENTRY");
assert.equal(baseline.server_major,17);
assert.equal(
 baseline.catalog_format,
 "v3-logical-catalog-deterministic-acl-and-dropped-column-normalization",
 "Manifest was captured with an older, physically unstable catalog format",
);
assert.ok(Array.isArray(baseline.fingerprints)&&baseline.fingerprints.length>=35);
const query=readFileSync(new URL("../supabase/tests/candidates/entry_restore_catalog_v2.sql",import.meta.url),"utf8");
const psql=(q)=>execFileSync("psql",["-XqAt","-F","\t","-v","ON_ERROR_STOP=1"],{input:"BEGIN READ ONLY;\n"+q+"\nCOMMIT;\n",encoding:"utf8",env:{...env,PGOPTIONS:"-c default_transaction_read_only=on -c search_path=pg_catalog"},stdio:["pipe","pipe","inherit"]}).trim();
assert.equal(psql("SELECT current_setting('server_version_num')::int/10000;"),"17");
const actual=psql(query).split(/\r?\n/).map(line=>{
 const [schema_name,kind,count,fingerprint]=line.split("\t");
 return {schema_name,kind,count:Number(count),fingerprint};
});
function key(r){return r.schema_name+"/"+r.kind;}
function validate(rows){const keys=new Set();for(const r of rows){assert.ok(r.schema_name&&r.kind&&Number.isInteger(r.count)&&r.count>0&&/^[a-f0-9]{64}$/.test(r.fingerprint),"Invalid catalog fingerprint");assert.ok(!keys.has(key(r)),"Duplicate group");keys.add(key(r));}}
validate(baseline.fingerprints);validate(actual);
const expected=new Map(baseline.fingerprints.map(r=>[key(r),r]));
const found=new Map(actual.map(r=>[key(r),r]));
const differences=[];
for(const [k,e] of expected){const a=found.get(k);if(!a||a.count!==e.count||a.fingerprint!==e.fingerprint)differences.push({group:k,expected_count:e.count,restored_count:a?.count??null,reason:a?"fingerprint_or_count":"missing"});}
for(const [k,a] of found)if(!expected.has(k))differences.push({group:k,expected_count:0,restored_count:a.count,reason:"extra"});
if(differences.length){console.error(JSON.stringify({status:"NO-GO",differences},null,2));process.exitCode=1;}
else console.log(JSON.stringify({status:"CATALOG_MATCH_ONLY",groups:actual.length,warning:"Not a certified backup, row/sequence data check, Storage object integrity test, Auth/session or operational certification. Do not authorize release from this result alone."},null,2));
