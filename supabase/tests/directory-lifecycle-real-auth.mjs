// Real GoTrue, PostgREST and Storage; minimal synthetic ENTRY schema.
// Never accepts remote URLs or an existing hosted project.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
const config=JSON.parse(readFileSync(process.env.ENTRY_DIRECTORY_REAL_AUTH_LAB,"utf8"));
const apiUrl=new URL(config.API_URL);
const dbUrl=new URL(config.DB_URL);
assert.equal(apiUrl.protocol,"http:");
assert.ok(["127.0.0.1","localhost","[::1]"].includes(apiUrl.hostname));
assert.ok(["127.0.0.1","localhost","[::1]"].includes(dbUrl.hostname));
assert.ok(apiUrl.port && dbUrl.port && apiUrl.port!==dbUrl.port);
assert.equal(apiUrl.username+apiUrl.password,"");
assert.ok(config.ANON_KEY && config.SERVICE_ROLE_KEY);
const container=process.env.ENTRY_DIRECTORY_DB_CONTAINER??"supabase_db_entry-directory-lifecycle-ci";
assert.match(container,/^supabase_db_entry-directory-[a-z0-9-]+$/);
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
function sql(input){
  return execFileSync("docker",["exec","-i",container,"psql","-XAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres"],{input,encoding:"utf8",stdio:["pipe","pipe","pipe"]}).trim();
}
async function request(path,token,body,method=body===undefined?"GET":"POST",contentType="application/json"){
  const response=await fetch(config.API_URL+path,{method,headers:{apikey:config.ANON_KEY,Authorization:"Bearer "+token,"Content-Type":contentType},body:body===undefined?undefined:contentType==="application/json"?JSON.stringify(body):body});
  const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{data=raw}
  return {status:response.status,data};
}
async function identity(){
  const email=randomUUID()+"@example.test",password=randomUUID()+"!Aa9";
  const r=await request("/auth/v1/admin/users",config.SERVICE_ROLE_KEY,{email,password,email_confirm:true});
  assert.equal(r.status,200,"create real Auth user");
  return {id:r.data.id,email,password};
}
async function signIn(u){
  const r=await request("/auth/v1/token?grant_type=password",config.ANON_KEY,{email:u.email,password:u.password});
  assert.equal(r.status,200,"real Auth password login");
  return {token:r.data.access_token,refresh:r.data.refresh_token};
}
const rpc=(name,token,body={})=>request("/rest/v1/rpc/"+name,token,body);
function result(r,label){assert.equal(r.status,200,label+" ("+r.status+")");return r.data;}
async function eventually(predicate,label){
  for(let i=0;i<40;i++){if(await predicate())return;await new Promise(r=>setTimeout(r,250));}
  throw Error(label);
}
const relationships=read("./fixtures/entry-unit-relationships.sql").split("\\ir /tmp/migration.sql")[0]
  .split("\n").filter(l=>!/^create (schema auth|table auth\.users|function auth\.(uid|jwt))/.test(l)).join("\n");
// Preserve the exact existing relationship schema migration; skip its mock Auth.
sql(relationships);
sql(read("../migrations/20261106090000_entry_unit_relationships_mvp.sql"));
const fixture=read("./fixtures/entry-directory-lifecycle-v3.sql");
const ddl=fixture.split("\n").filter(l=>/^(create table public\.|alter table public\.)/.test(l)).join("\n");
sql(ddl);
sql(`create schema if not exists entry_internal; create table entry_internal.visit_admin_closures_v1(house_id uuid not null,entry_log_id uuid primary key default gen_random_uuid()); alter table public.authorized_frequent_visitors add constraint lab_revoked_by_profile_fk foreign key(revoked_by) references public.profiles(user_id);`);
sql(read("./candidates/entry_directory_lifecycle_v3.sql"));
sql(read("./candidates/entry_directory_lifecycle_lab_adapter.sql"));
sql(`
create table public.emergency_alerts(id uuid primary key default gen_random_uuid(),community_id uuid not null,created_by uuid not null);
grant usage on schema public to authenticated;
grant select on public.community_members,public.house_residents,public.visit_passes,public.visit_groups,public.visit_group_members,public.authorized_frequent_visitors,public.facility_reservations,public.user_push_tokens,public.entry_logs,public.emergency_alerts,public.community_messages to authenticated;
do $$ declare t text; begin
 foreach t in array array['community_members','house_residents','visit_passes','visit_groups','visit_group_members','authorized_frequent_visitors','facility_reservations','user_push_tokens','entry_logs','emergency_alerts','community_messages'] loop
   execute format('alter table public.%I enable row level security',t);
   -- Intentionally permissive fixture baseline to test the restrictive gate.
   execute format('create policy synthetic_read on public.%I for select to authenticated using (true)',t);
 end loop;
end $$;
insert into storage.buckets(id,name,public) values('lifecycle-lab','lifecycle-lab',false);
create policy synthetic_storage_read on storage.objects for select to authenticated using(bucket_id='lifecycle-lab');
`);
sql(read("./candidates/entry_directory_session_scope_lab.sql"));
const admin=await identity(), resident=await identity(), unused=await identity(), historical=await identity();
const origin=randomUUID(),destination=randomUUID(),houseA=randomUUID(),houseB=randomUUID(),empty=randomUUID();
sql(`
insert into public.superadmin_users(user_id,is_active) values('${admin.id}',true);
insert into public.communities(id) values('${origin}'),('${destination}');
insert into public.community_settings(community_id,allow_unit_relationships) values('${origin}',true),('${destination}',true);
insert into public.houses(id,community_id,house_label) values('${houseA}','${origin}','Synthetic origin'),('${houseB}','${destination}','Synthetic destination'),('${empty}','${origin}','Synthetic empty');
insert into public.community_members(community_id,user_id,role,is_active) values
('${origin}','${resident.id}','RESIDENT',true),('${origin}','${unused.id}','GUARD',false),('${origin}','${historical.id}','GUARD',false);
insert into public.profiles(user_id,community_id,house_id,role,is_active,full_name) values
('${resident.id}','${origin}','${houseA}','RESIDENT',true,'Synthetic Resident'),
('${unused.id}','${origin}',null,'GUARD',false,'Synthetic Unused Guard'),
('${historical.id}','${origin}',null,'GUARD',false,'Synthetic Historical Guard');
insert into public.house_residents(community_id,house_id,user_id,is_primary,is_primary_contact,is_active) values('${origin}','${houseA}','${resident.id}',true,true,true);
insert into public.lifecycle_test_debts(community_id,community_member_id,balance) select community_id,id,500 from public.community_members where user_id='${resident.id}';
insert into public.visit_passes(community_id,house_id,created_by,status) values('${origin}','${houseA}','${resident.id}','CLOSED'),('${origin}','${houseA}','${resident.id}','ACTIVE');
insert into public.emergency_alerts(community_id,created_by) values('${origin}','${resident.id}');
insert into public.lifecycle_test_guard_history(guard_id) values('${historical.id}');
insert into public.community_messages(community_id,source_type,author_label,title,body,author_user_id,created_by,target_user_id,created_at,published_at,expires_at)
select community_id,'community','ENTRY','Bienvenido(a) a ENTRY',entry_lifecycle_private.welcome_body(full_name),user_id,user_id,user_id,created_at,created_at,created_at+interval '365 days' from public.profiles where user_id='${unused.id}';
insert into public.community_admin_activity_log(community_id,actor_user_id,action_type,target_type,target_id)
select community_id,target_user_id,'community_message_sent','community_message',id from public.community_messages where target_user_id='${unused.id}';
notify pgrst,'reload schema';
`);
const adminLogin=await signIn(admin),oldResident=await signIn(resident),oldUnused=await signIn(unused);
await eventually(async()=> (await rpc("entry_directory_transfer_eligible_lab_v3",adminLogin.token,{p_community_id:origin,p_user_id:resident.id})).status===200,"RPC not available");
const before=result(await request("/rest/v1/visit_passes?select=id,community_id",oldResident.token),"origin visits before transfer");
assert.equal(before.filter(x=>x.community_id===origin).length,2);
assert.equal(result(await request("/rest/v1/emergency_alerts?select=id",oldResident.token),"origin alerts before transfer").length,1);
const upload=await request("/storage/v1/object/lifecycle-lab/sample.txt",config.SERVICE_ROLE_KEY,"synthetic storage sample","POST","text/plain");
assert.ok([200,201].includes(upload.status),"create private synthetic storage object");
const path="/storage/v1/object/authenticated/lifecycle-lab/sample.txt";
assert.equal((await request(path,oldResident.token)).status,200,"storage before transfer");
assert.equal(result(await rpc("entry_directory_user_delete_eligible_v3",adminLogin.token,{p_community_id:origin,p_user_id:unused.id}),"active session gate"),false);
const logout=await request("/auth/v1/logout?scope=global",oldUnused.token,{});assert.ok([200,204].includes(logout.status),"GoTrue global logout");
await eventually(()=>Promise.resolve(sql(`select count(*) from auth.sessions where user_id='${unused.id}'`)==="0"),"GoTrue session not removed");
assert.equal(result(await rpc("entry_directory_user_delete_eligible_v3",adminLogin.token,{p_community_id:origin,p_user_id:historical.id}),"historical guard gate"),false);
assert.equal(result(await rpc("entry_directory_user_delete_eligible_v3",adminLogin.token,{p_community_id:origin,p_user_id:unused.id}),"unused guard eligible"),true);
assert.equal(result(await rpc("entry_directory_delete_user_v3",adminLogin.token,{p_community_id:origin,p_user_id:unused.id,p_confirmation:"DELETE"}),"delete unused Auth account"),true);
assert.equal(sql(`select count(*) from auth.users where id='${unused.id}'`),"0");
assert.equal(sql(`select count(*) from public.superadmin_audit_log where target_id='${unused.id}' and action='entry.directory.user.delete'`),"1");
assert.ok((await request("/rest/v1/community_members?select=id",oldUnused.token)).status>=400,"deleted account token rejected");
assert.notEqual((await request(path,oldUnused.token)).status,200,"deleted account storage token rejected");
assert.ok((await request("/auth/v1/token?grant_type=password",config.ANON_KEY,{email:unused.email,password:unused.password})).status>=400,"deleted credentials fail");
assert.equal(result(await rpc("entry_directory_delete_unit_v3",adminLogin.token,{p_community_id:origin,p_house_id:empty,p_confirmation:"DELETE"}),"delete empty unit"),true);
const transfer={p_origin:origin,p_destination:destination,p_house_id:houseB,p_user_id:resident.id,p_confirmation:"TRANSFER"};
const frequent=randomUUID();
sql(`insert into public.authorized_frequent_visitors(id,community_id,created_by,is_active) values('${frequent}','${origin}','${resident.id}',true);
insert into public.entry_logs(community_id,frequent_visitor_id,action,action_at) values('${origin}','${frequent}','CHECK_IN',now()-interval '2 hours');`);
assert.equal(result(await rpc("entry_directory_transfer_eligible_lab_v3",adminLogin.token,{p_community_id:origin,p_user_id:resident.id}),"open frequent blocks eligibility"),false);
assert.ok((await rpc("entry_directory_transfer_resident_lab_v3",adminLogin.token,transfer)).status>=400,"open frequent blocks transfer");
sql(`insert into public.entry_logs(community_id,frequent_visitor_id,action) values('${origin}','${frequent}','CHECK_OUT');`);
assert.equal(result(await rpc("entry_directory_transfer_resident_lab_v3",adminLogin.token,transfer),"transfer resident"),true);
assert.equal(sql(`select count(*) from public.authorized_frequent_visitors where id='${frequent}' and community_id='${origin}' and not is_active and revoked_at is not null and revoked_by is null`),"1","Console-only superadmin respects actual revoked_by profile FK");
assert.equal(sql(`select count(*) from public.entry_logs where frequent_visitor_id='${frequent}'`),"2","physical movement history retained");
assert.equal(sql(`select count(*) from auth.sessions where user_id='${resident.id}'`),"0");
assert.equal(sql(`select count(*) from public.lifecycle_test_debts where community_id='${origin}' and balance=500`),"1");
assert.equal(sql(`select count(*) from public.visit_passes where community_id='${origin}' and created_by='${resident.id}' and status in ('CLOSED','INVALIDATED')`),"2");
assert.ok((await request("/rest/v1/visit_passes?select=id",oldResident.token)).status>=400,"old access JWT rejected by PostgREST");
assert.notEqual((await request(path,oldResident.token)).status,200,"old access JWT rejected by Storage");
assert.ok((await request("/auth/v1/token?grant_type=refresh_token",config.ANON_KEY,{refresh_token:oldResident.refresh})).status>=400,"old refresh token rejected");
const newResident=await signIn(resident);
assert.equal(result(await rpc("entry_directory_session_valid_v3",newResident.token),"new session"),true);
const own=result(await request("/rest/v1/community_members?select=user_id,community_id,is_active&user_id=eq."+resident.id,newResident.token),"fresh membership read");
assert.deepEqual(own.map(x=>x.community_id),[destination]);
assert.equal(result(await request("/rest/v1/visit_passes?select=id&community_id=eq."+origin,newResident.token),"fresh token cannot read archived origin").length,0);
assert.equal(result(await request("/rest/v1/emergency_alerts?select=id",newResident.token),"fresh token cannot read origin emergency alerts").length,0);
assert.equal(result(await request("/rest/v1/emergency_alerts?select=id",adminLogin.token),"staff retains origin alert").length,1);
assert.equal((await request(path,newResident.token)).status,200,"fresh Storage token works");
assert.equal(sql(`select count(*) from auth.users where id='${resident.id}'`),"1");
console.log("PASS: actual Auth users and sessions, deleted-user JWT denial, resident transfer, revoked old access/refresh JWT, restrictive REST origin policy and private Storage session guard. Synthetic ENTRY subset, not full production schema.");

// Exercise the catalog query on the real isolated Supabase platform. No
// external database, no actual production dump and no persistent lab changes.
const catalogQuery=read("./candidates/entry_restore_catalog_v2.sql");
function catalog(extra=""){
 const output=execFileSync("docker",["exec","-i",container,"psql","-XqAt","-F","\t","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres"],{input:"BEGIN;\n"+extra+"\n"+catalogQuery+"\nROLLBACK;\n",encoding:"utf8",stdio:["pipe","pipe","pipe"]}).trim();
 const rows=output.split(/\r?\n/).map(line=>{const [schema_name,kind,count,fingerprint]=line.split("\t");return {schema_name,kind,count:Number(count),fingerprint};});
 assert.ok(rows.length>=35);
 assert.ok(rows.every(r=>r.schema_name&&r.kind&&Number.isInteger(r.count)&&r.count>0&&/^[a-f0-9]{64}$/.test(r.fingerprint)));
 assert.equal(new Set(rows.map(r=>r.schema_name+"/"+r.kind)).size,rows.length);
 return rows;
}
const baselineCatalog=catalog();
assert.deepEqual(catalog(),baselineCatalog,"stable catalog fingerprints");
const changes=catalog("CREATE VIEW public.entry_catalog_drift_fixture WITH(security_invoker=true) AS SELECT 1 AS marker;");
assert.ok(changes.some(x=>x.schema_name==="public"&&x.kind==="view"&&!baselineCatalog.some(y=>y.schema_name===x.schema_name&&y.kind===x.kind&&y.fingerprint===x.fingerprint)),"view drift detected");
assert.deepEqual(catalog(),baselineCatalog,"rollback restores exact catalog");
console.log("PASS: SHA-256 catalog drift query stable on actual local Supabase, detects view definition changes and matches after rollback; NOT a hosted backup restore.");

