
-- Archive inactive guard identities without deleting Auth, profiles, memberships or history.
alter table public.profiles add column if not exists archived_at timestamptz;
alter table public.profiles add constraint profiles_archived_guard_inactive_check
  check (archived_at is null or (role = 'GUARD'::public.user_role and is_active is false
    and house_id is null and deactivated_by_community is false and deactivated_by_unit is false));

create or replace function entry_internal.enforce_archived_guard_profile_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.archived_at is null then return new; end if;
    raise exception 'Archive an existing inactive guard account' using errcode='42501';
  end if;
  if old.archived_at is not null and
     (new.user_id is distinct from old.user_id or new.community_id is distinct from old.community_id
      or new.role is distinct from old.role or new.house_id is distinct from old.house_id) then
    raise exception 'Restore archived account before changing identity context' using errcode='42501';
  end if;
  if new.archived_at is not distinct from old.archived_at then return new; end if;
  if not (
    (auth.uid() is not null and public.is_superadmin(auth.uid()))
    or (session_user in ('postgres','supabase_admin') and current_setting('role',true) in ('none','postgres','supabase_admin'))
  ) then
    raise exception 'Superadmin access required' using errcode='42501';
  end if;
  if new.is_active is not false or old.is_active is not false then
    raise exception 'Deactivate the account before archiving or restoring';
  end if;
  if new.archived_at is not null then
    perform 1 from public.community_members cm where cm.user_id=new.user_id for update;
    if (select count(*) from public.community_members cm where cm.user_id=new.user_id) <> 1
       or not exists(select 1 from public.community_members cm where cm.user_id=new.user_id
         and cm.community_id=new.community_id and cm.role='GUARD' and cm.is_active is false
         and cm.deactivated_by_community is false)
       or exists(select 1 from public.house_residents hr where hr.user_id=new.user_id and hr.is_active)
       or exists(select 1 from public.superadmin_users s where s.user_id=new.user_id and s.is_active)
       or exists(select 1 from auth.sessions s where s.user_id=new.user_id)
       or exists(select 1 from public.user_push_tokens t where t.user_id=new.user_id and t.is_active)
    then raise exception 'Guard must have a single inactive membership, no active sessions, push tokens or household links'; end if;
  end if;
  return new;
end;
$$;
revoke all on function entry_internal.enforce_archived_guard_profile_v1() from public, anon, authenticated, service_role;
create trigger trg_entry_archived_guard_profile before insert or update on public.profiles
  for each row execute function entry_internal.enforce_archived_guard_profile_v1();

create or replace function entry_internal.enforce_archived_guard_membership_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_archived_at timestamptz;
begin
  if new.is_active is true and (tg_op='INSERT' or old.is_active is not true or new.user_id is distinct from old.user_id) then
    -- Serialize active membership changes against profile archiving.
    select p.archived_at into v_archived_at from public.profiles p where p.user_id=new.user_id for update;
    if v_archived_at is not null then
      raise exception 'Restore archived account before enabling access' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function entry_internal.enforce_archived_guard_membership_v1() from public, anon, authenticated, service_role;
create trigger trg_entry_archived_guard_membership before insert or update of is_active, user_id, role, community_id on public.community_members
  for each row execute function entry_internal.enforce_archived_guard_membership_v1();

create or replace function public.sa_set_community_user_archived_v1(p_community_id uuid, p_target_user_id uuid, p_archived boolean)
returns jsonb language plpgsql security definer set search_path = '' set row_security = off as $$
declare v_actor uuid := auth.uid(); v_profile public.profiles%rowtype; v_result jsonb;
begin
  if v_actor is null or not public.is_superadmin(v_actor) then
    raise exception 'Superadmin access required' using errcode='42501';
  end if;
  if p_archived is null or p_target_user_id=v_actor then raise exception 'Invalid archive request'; end if;
  select p.* into v_profile from public.profiles p where p.user_id=p_target_user_id and p.community_id=p_community_id for update;
  if not found or v_profile.role <> 'GUARD' or v_profile.is_active is not false then
    raise exception 'Only inactive guard accounts in this community can be archived or restored';
  end if;
  if (v_profile.archived_at is not null) = p_archived then return jsonb_build_object('ok',true,'archived',p_archived); end if;
  update public.profiles set archived_at=case when p_archived then now() else null end
    where user_id=p_target_user_id and community_id=p_community_id;
  v_result := jsonb_build_object('ok',true,'community_id',p_community_id,'user_id',p_target_user_id,'archived',p_archived,'is_active',false);
  insert into public.superadmin_audit_log(actor_user_id,action,target_type,target_id,metadata)
    values(v_actor,case when p_archived then 'community_user.archive' else 'community_user.restore' end,'user',p_target_user_id,v_result);
  return v_result;
end;
$$;
revoke all on function public.sa_set_community_user_archived_v1(uuid,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.sa_set_community_user_archived_v1(uuid,uuid,boolean) to authenticated;
CREATE OR REPLACE FUNCTION public.sa_list_community_users(p_community_id uuid, p_include_inactive boolean DEFAULT true)
 RETURNS TABLE(user_id uuid, full_name text, email text, username text, phone text, role text, is_active boolean, house_id uuid, house_label text, auth_type text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
 SET row_security TO 'off'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  if not public.is_superadmin(auth.uid()) then
    raise exception 'Superadmin access required' using errcode = '42501';
  end if;

  if not exists (select 1 from public.communities c where c.id = p_community_id) then
    raise exception 'Community not found';
  end if;

  return query
  with base as (
    select
      cm.user_id,
      cm.community_id,
      cm.role::text as role,
      cm.is_active,
      cm.created_at,
      coalesce(hr.house_id, p.house_id) as house_id,
      coalesce(
        nullif(trim(p.full_name), ''),
        nullif(trim((au.raw_user_meta_data ->> 'full_name')), ''),
        '—'
      ) as full_name,
      coalesce(
        nullif(trim(au.email), ''),
        nullif(trim(p.synthetic_email), ''),
        '—'
      ) as email,
      nullif(trim(p.username), '') as username,
      coalesce(
        nullif(trim(p.phone), ''),
        nullif(trim(au.phone), ''),
        '—'
      ) as phone,
      nullif(trim(p.auth_type), '') as auth_type
    from public.community_members cm
    left join public.profiles p
      on p.user_id = cm.user_id
     and p.community_id = cm.community_id
    left join public.house_residents hr
      on hr.user_id = cm.user_id
     and hr.community_id = cm.community_id
     and hr.is_active = true
    left join auth.users au
      on au.id = cm.user_id
     and au.deleted_at is null
    where cm.community_id = p_community_id
      and (p_include_inactive or cm.is_active = true)
      and p.archived_at is null
  )
  select
    b.user_id,
    b.full_name,
    b.email,
    b.username,
    b.phone,
    b.role,
    b.is_active,
    b.house_id,
    coalesce(h.house_label, '—') as house_label,
    b.auth_type,
    b.created_at
  from base b
  left join public.houses h
    on h.id = b.house_id
   and h.community_id = p_community_id
  order by
    case b.role
      when 'ADMIN' then 0
      when 'GUARD' then 1
      when 'RESIDENT' then 2
      when 'UNASSIGNED' then 3
      else 4
    end,
    b.full_name asc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sa_list_archived_community_users_v1(p_community_id uuid)
 RETURNS TABLE(user_id uuid, full_name text, email text, username text, phone text, role text, is_active boolean, house_id uuid, house_label text, auth_type text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
 SET row_security TO 'off'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  if not public.is_superadmin(auth.uid()) then
    raise exception 'Superadmin access required' using errcode = '42501';
  end if;

  if not exists (select 1 from public.communities c where c.id = p_community_id) then
    raise exception 'Community not found';
  end if;

  return query
  with base as (
    select
      cm.user_id,
      cm.community_id,
      cm.role::text as role,
      cm.is_active,
      cm.created_at,
      coalesce(hr.house_id, p.house_id) as house_id,
      coalesce(
        nullif(trim(p.full_name), ''),
        nullif(trim((au.raw_user_meta_data ->> 'full_name')), ''),
        '—'
      ) as full_name,
      coalesce(
        nullif(trim(au.email), ''),
        nullif(trim(p.synthetic_email), ''),
        '—'
      ) as email,
      nullif(trim(p.username), '') as username,
      coalesce(
        nullif(trim(p.phone), ''),
        nullif(trim(au.phone), ''),
        '—'
      ) as phone,
      nullif(trim(p.auth_type), '') as auth_type
    from public.community_members cm
    left join public.profiles p
      on p.user_id = cm.user_id
     and p.community_id = cm.community_id
    left join public.house_residents hr
      on hr.user_id = cm.user_id
     and hr.community_id = cm.community_id
     and hr.is_active = true
    left join auth.users au
      on au.id = cm.user_id
     and au.deleted_at is null
    where cm.community_id = p_community_id
      and p.archived_at is not null
  )
  select
    b.user_id,
    b.full_name,
    b.email,
    b.username,
    b.phone,
    b.role,
    b.is_active,
    b.house_id,
    coalesce(h.house_label, '—') as house_label,
    b.auth_type,
    b.created_at
  from base b
  left join public.houses h
    on h.id = b.house_id
   and h.community_id = p_community_id
  order by
    case b.role
      when 'ADMIN' then 0
      when 'GUARD' then 1
      when 'RESIDENT' then 2
      when 'UNASSIGNED' then 3
      else 4
    end,
    b.full_name asc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_community_users_admin(p_community_id uuid, p_include_inactive boolean DEFAULT true)
 RETURNS TABLE(user_id uuid, full_name text, email text, username text, phone text, role text, is_active boolean, house_id uuid, house_label text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if not exists (
    select 1
    from public.community_members cm
    where cm.community_id = p_community_id
      and cm.user_id = auth.uid()
      and cm.role = 'ADMIN'
      and cm.is_active = true
  ) then
    raise exception 'Not authorized to list community users';
  end if;

  return query
  with base as (
    select
      cm.user_id,
      cm.community_id,
      cm.role::text as role,
      cm.is_active,
      cm.created_at,
      coalesce(hr.house_id, p.house_id) as house_id,

      coalesce(
        nullif(trim(p.full_name), ''),
        nullif(trim((au.raw_user_meta_data ->> 'full_name')), ''),
        '—'
      ) as full_name,

      coalesce(
        nullif(trim(au.email), ''),
        nullif(trim(p.synthetic_email), ''),
        '—'
      ) as email,

      nullif(trim(p.username), '') as username,

      coalesce(
        nullif(trim(p.phone), ''),
        nullif(trim(au.phone), ''),
        '—'
      ) as phone

    from public.community_members cm
    left join public.profiles p
      on p.user_id = cm.user_id
     and p.community_id = cm.community_id
    left join public.house_residents hr
      on hr.user_id = cm.user_id
     and hr.community_id = cm.community_id
     and hr.is_active = true
    left join auth.users au
      on au.id = cm.user_id
     and au.deleted_at is null
    where cm.community_id = p_community_id
      and (p_include_inactive or cm.is_active = true)
      and p.archived_at is null
  )
  select
    b.user_id,
    b.full_name,
    b.email,
    b.username,
    b.phone,
    b.role,
    b.is_active,
    b.house_id,
    coalesce(h.house_label, '—') as house_label,
    b.created_at
  from base b
  left join public.houses h
    on h.id = b.house_id
   and h.community_id = p_community_id
  order by
    case b.role
      when 'ADMIN' then 0
      when 'GUARD' then 1
      when 'RESIDENT' then 2
      else 3
    end,
    b.full_name asc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_manageable_users(p_search text DEFAULT NULL::text, p_role user_role DEFAULT NULL::user_role)
 RETURNS TABLE(out_user_id uuid, out_community_id uuid, out_role user_role, out_full_name text, out_phone text, out_is_active boolean, out_house_id uuid, out_house_label text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor_user_id uuid;
  v_actor_profile public.profiles%rowtype;
  v_search text;
  v_is_admin_member boolean := false;
begin
  v_actor_user_id := auth.uid();

  if v_actor_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select pr.*
  into v_actor_profile
  from public.profiles as pr
  where pr.user_id = v_actor_user_id
    and pr.is_active = true
  limit 1;

  if v_actor_profile.user_id is null then
    raise exception 'Active profile not found';
  end if;

  select exists (
    select 1
    from public.community_members cm
    where cm.user_id = v_actor_user_id
      and cm.community_id = v_actor_profile.community_id
      and cm.role = 'ADMIN'::public.user_role
      and cm.is_active = true
  )
  into v_is_admin_member;

  if not v_is_admin_member then
    raise exception 'Only admins can list manageable users';
  end if;

  v_search := nullif(trim(coalesce(p_search, '')), '');

  if p_role is not null
     and p_role <> 'RESIDENT'::public.user_role
     and p_role <> 'GUARD'::public.user_role then
    raise exception 'Only RESIDENT or GUARD can be used as filter';
  end if;

  return query
  select
    pr.user_id as out_user_id,
    pr.community_id as out_community_id,
    pr.role as out_role,
    pr.full_name as out_full_name,
    pr.phone as out_phone,
    pr.is_active as out_is_active,
    pr.house_id as out_house_id,
    h.house_label as out_house_label
  from public.profiles as pr
  left join public.houses as h
    on h.id = pr.house_id
   and h.community_id = pr.community_id
  where pr.community_id = v_actor_profile.community_id
    and pr.archived_at is null
    and pr.role in ('RESIDENT'::public.user_role, 'GUARD'::public.user_role)
    and (p_role is null or pr.role = p_role)
    and (
      v_search is null
      or pr.full_name ilike '%' || v_search || '%'
      or coalesce(pr.phone, '') ilike '%' || v_search || '%'
      or coalesce(h.house_label, '') ilike '%' || v_search || '%'
    )
  order by
    case
      when pr.role = 'GUARD'::public.user_role then 1
      when pr.role = 'RESIDENT'::public.user_role then 2
      else 99
    end,
    pr.full_name asc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sa_list_users(p_community_id uuid DEFAULT NULL::uuid, p_search text DEFAULT NULL::text)
 RETURNS TABLE(user_id uuid, full_name text, email text, phone text, role text, is_active boolean, community_id uuid, community_name text, house_id uuid, house_label text, created_at timestamp with time zone, last_sign_in timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_search text := nullif(trim(coalesce(p_search, '')), '');
  v_search_digits text := nullif(regexp_replace(coalesce(p_search, ''), '[^0-9]', '', 'g'), '');
begin
  if not public.is_superadmin() then
    raise exception 'Superadmin access required' using errcode = '42501';
  end if;

  if p_community_id is null then
    return query
    select
      p.user_id,
      p.full_name,
      au.email::text,
      p.phone,
      coalesce(cm.role::text, p.role::text) as role,
      p.is_active,
      p.community_id,
      c.name::text,
      p.house_id,
      h.house_label::text,
      p.created_at,
      au.last_sign_in_at
    from public.profiles p
    join auth.users au on au.id = p.user_id
    left join public.communities c on c.id = p.community_id
    left join public.houses h
      on h.id = p.house_id
     and h.community_id = p.community_id
    left join public.community_members cm
      on cm.user_id = p.user_id
     and cm.community_id = p.community_id
     and cm.is_active = true
    where p.archived_at is null and (
      v_search is null
      or p.full_name ilike '%' || v_search || '%'
      or au.email ilike '%' || v_search || '%'
      or coalesce(p.username, '') ilike '%' || v_search || '%'
      or coalesce(p.phone, '') ilike '%' || v_search || '%'
      or coalesce(h.house_label, '') ilike '%' || v_search || '%'
      or coalesce(c.name, '') ilike '%' || v_search || '%'
      or coalesce(c.city, '') ilike '%' || v_search || '%'
      or coalesce(cm.role::text, p.role::text, '') ilike '%' || v_search || '%'
      or (
        v_search_digits is not null
        and length(v_search_digits) >= 4
        and regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g')
          like '%' || v_search_digits || '%'
      )
    )
    order by p.created_at desc
    limit 200;
  else
    return query
    select
      p.user_id,
      p.full_name,
      au.email::text,
      p.phone,
      coalesce(cm.role::text, p.role::text) as role,
      p.is_active,
      p.community_id,
      c.name::text,
      p.house_id,
      h.house_label::text,
      p.created_at,
      au.last_sign_in_at
    from public.profiles p
    join auth.users au on au.id = p.user_id
    left join public.communities c on c.id = p.community_id
    left join public.houses h
      on h.id = p.house_id
     and h.community_id = p.community_id
    left join public.community_members cm
      on cm.user_id = p.user_id
     and cm.community_id = p.community_id
     and cm.is_active = true
    where p.community_id = p_community_id
      and p.archived_at is null
      and (
        v_search is null
        or p.full_name ilike '%' || v_search || '%'
        or au.email ilike '%' || v_search || '%'
        or coalesce(p.username, '') ilike '%' || v_search || '%'
        or coalesce(p.phone, '') ilike '%' || v_search || '%'
        or coalesce(h.house_label, '') ilike '%' || v_search || '%'
        or coalesce(c.name, '') ilike '%' || v_search || '%'
        or coalesce(c.city, '') ilike '%' || v_search || '%'
        or coalesce(cm.role::text, p.role::text, '') ilike '%' || v_search || '%'
        or (
          v_search_digits is not null
          and length(v_search_digits) >= 4
          and regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g')
            like '%' || v_search_digits || '%'
        )
      )
    order by p.created_at desc;
  end if;
end;
$function$;

revoke all on function public.sa_list_archived_community_users_v1(uuid) from public, anon, authenticated, service_role;
grant execute on function public.sa_list_archived_community_users_v1(uuid) to authenticated;
notify pgrst, 'reload schema';
