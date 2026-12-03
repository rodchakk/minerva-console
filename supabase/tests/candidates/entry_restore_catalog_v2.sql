-- Read-only drift gate. Only grouped SHA-256 catalog fingerprints leave the DB.
-- No rows, passwords, tokens, role secret settings, cron commands or function source.
SET LOCAL search_path TO pg_catalog;
WITH ns AS (
 SELECT oid,nspname,nspowner,nspacl FROM pg_namespace
 WHERE nspname IN ('public','private','entry_internal','entry_lifecycle_private','auth','storage','realtime')
), items AS (
 SELECT nspname AS schema_name,'schema' AS kind,nspname AS key,
 jsonb_build_array(pg_get_userbyid(nspowner),coalesce((SELECT string_agg(x::text,',' ORDER BY x::text) FROM unnest(coalesce(nspacl,acldefault('n',nspowner))) AS x),''))::text AS def FROM ns
 UNION ALL
 SELECT n.nspname,'relation',c.relname,jsonb_build_array(c.relkind,pg_get_userbyid(c.relowner),c.relrowsecurity,c.relforcerowsecurity,c.relreplident,coalesce((SELECT string_agg(x::text,',' ORDER BY x::text) FROM unnest(coalesce(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 'S'::"char" ELSE 'r'::"char" END,c.relowner))) AS x),''),coalesce(c.reloptions::text,''))::text
 FROM pg_class c JOIN ns n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p','v','m','S','f')
 UNION ALL
 SELECT n.nspname,'column',c.relname||'.'||a.attname,jsonb_build_array(format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,coalesce(pg_get_expr(d.adbin,d.adrelid),''),coalesce((SELECT string_agg(x::text,',' ORDER BY x::text) FROM unnest(a.attacl) AS x),''))::text
 FROM pg_class c JOIN ns n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
 LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
 WHERE c.relkind IN ('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL
 SELECT n.nspname,'view',c.relname,pg_get_viewdef(c.oid,false)
 FROM pg_class c JOIN ns n ON n.oid=c.relnamespace WHERE c.relkind IN ('v','m')
 UNION ALL
 SELECT n.nspname,'sequence',c.relname,jsonb_build_array(format_type(s.seqtypid,NULL),s.seqstart,s.seqincrement,s.seqmax,s.seqmin,s.seqcache,s.seqcycle)::text
 FROM pg_sequence s JOIN pg_class c ON c.oid=s.seqrelid JOIN ns n ON n.oid=c.relnamespace
 UNION ALL
 SELECT n.nspname,'constraint',c.relname||'.'||k.conname,jsonb_build_array(pg_get_constraintdef(k.oid),k.convalidated,k.condeferrable,k.condeferred)::text
 FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN ns n ON n.oid=c.relnamespace
 UNION ALL
 SELECT n.nspname,'index',c.relname,jsonb_build_array(pg_get_indexdef(i.indexrelid),i.indisvalid,i.indisready,i.indislive)::text
 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN ns n ON n.oid=c.relnamespace
 UNION ALL
 SELECT n.nspname,'function',p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',
 jsonb_build_array(pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner),coalesce((SELECT string_agg(x::text,',' ORDER BY x::text) FROM unnest(coalesce(p.proacl,acldefault('f',p.proowner))) AS x),''))::text
 FROM pg_proc p JOIN ns n ON n.oid=p.pronamespace WHERE p.prokind IN ('f','p')
 UNION ALL
 SELECT schemaname,'policy',tablename||'.'||policyname,jsonb_build_array(permissive,roles,cmd,qual,with_check)::text
 FROM pg_policies WHERE schemaname IN (SELECT nspname FROM ns)
 UNION ALL
 SELECT n.nspname,'trigger',c.relname||'.'||t.tgname,jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled)::text
 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN ns n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal
 UNION ALL
 SELECT n.nspname,'enum',t.typname||'.'||e.enumlabel,e.enumsortorder::text
 FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid JOIN ns n ON n.oid=t.typnamespace
 UNION ALL
 SELECT schemaname,'publication',pubname||'.'||tablename,jsonb_build_array(attnames,rowfilter)::text
 FROM pg_publication_tables WHERE schemaname IN (SELECT nspname FROM ns)
 UNION ALL
 SELECT 'platform','extension',extname,jsonb_build_array(extversion,nspname)::text
 FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
 UNION ALL
 SELECT 'platform','api_role',rolname,jsonb_build_array(rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls)::text
 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator')
 UNION ALL
 SELECT 'platform','api_membership',pg_get_userbyid(roleid)||':'||pg_get_userbyid(member)||':'||pg_get_userbyid(grantor),
 jsonb_build_array(admin_option,inherit_option,set_option)::text FROM pg_auth_members
 WHERE pg_get_userbyid(member) IN ('anon','authenticated','service_role','authenticator')
 OR pg_get_userbyid(roleid) IN ('anon','authenticated','service_role','authenticator')
)
SELECT schema_name,kind,count(*)::integer AS count,
 encode(sha256(convert_to(string_agg(key||':'||encode(sha256(convert_to(def,'UTF8')),'hex'),chr(10) ORDER BY key,encode(sha256(convert_to(def,'UTF8')),'hex')),'UTF8')),'hex') AS fingerprint
FROM items GROUP BY schema_name,kind ORDER BY schema_name,kind;
