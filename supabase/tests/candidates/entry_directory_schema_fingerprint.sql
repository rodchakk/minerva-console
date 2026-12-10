-- Schema-only fingerprint. No table contents, credentials, or function bodies are returned.
with ns as (
 select oid,nspname from pg_namespace where nspname in ('public','private','entry_internal')
), items as (
 select 'table' as kind, n.nspname||'.'||c.relname as key, jsonb_build_array(c.relkind,c.relrowsecurity,c.relforcerowsecurity,coalesce(c.relacl::text,''))::text as def
 from pg_class c join ns n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m')
 union all
 select 'column', n.nspname||'.'||c.relname||'.'||a.attname,jsonb_build_array(a.attnum,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,coalesce(pg_get_expr(d.adbin,d.adrelid),''),coalesce(a.attacl::text,''))::text
 from pg_class c join ns n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum where c.relkind in ('r','p','v','m') and a.attnum>0 and not a.attisdropped
 union all
 select 'constraint',n.nspname||'.'||c.relname||'.'||k.conname,pg_get_constraintdef(k.oid)||':'||k.convalidated::text from pg_constraint k join pg_class c on c.oid=k.conrelid join ns n on n.oid=c.relnamespace
 union all
 select 'index',schemaname||'.'||indexname,indexdef from pg_indexes where schemaname in ('public','private','entry_internal')
 union all
 select 'function',n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',jsonb_build_array(pg_get_functiondef(p.oid),coalesce(p.proacl::text,''))::text from pg_proc p join ns n on n.oid=p.pronamespace where p.prokind in ('f','p')
 union all
 select 'policy',schemaname||'.'||tablename||'.'||policyname,jsonb_build_array(permissive,roles,cmd,qual,with_check)::text from pg_policies where schemaname in ('public','private','entry_internal','storage','realtime')
 union all
 select 'trigger',n.nspname||'.'||c.relname||'.'||t.tgname,pg_get_triggerdef(t.oid)||':'||t.tgenabled::text from pg_trigger t join pg_class c on c.oid=t.tgrelid join ns n on n.oid=c.relnamespace where not t.tgisinternal
 union all
 select 'enum',n.nspname||'.'||t.typname||'.'||e.enumlabel,e.enumsortorder::text from pg_enum e join pg_type t on t.oid=e.enumtypid join ns n on n.oid=t.typnamespace
 union all
 select 'publication',pubname||'.'||schemaname||'.'||tablename,jsonb_build_array(attnames,rowfilter)::text from pg_publication_tables where schemaname in ('public','private','entry_internal')
)
select kind,count(*)::integer as count,md5(string_agg(key||':'||md5(def),chr(10) order by key)) as fingerprint from items group by kind order by kind;
