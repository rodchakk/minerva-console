
-- Store only an authenticated encrypted copy of the Patronato token, scoped independently from resident links.
alter table public.community_registration_access_tokens
  add column if not exists encrypted_patronato_token_payload text;
alter table public.community_registration_access_tokens
  add constraint cr_tokens_encrypted_patronato_payload_scope
  check (encrypted_patronato_token_payload is null or
    (token_type='patronato_review' and campaign_unit_id is null and submission_id is null
     and encrypted_patronato_token_payload=btrim(encrypted_patronato_token_payload)
     and encrypted_patronato_token_payload ~ '^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{58}$'));

create or replace function public.create_community_registration_patronato_access_v2(
  p_campaign_id uuid,
  p_patronato_token_hash text,
  p_expires_at timestamptz,
  p_actor_user_id uuid,
  p_encrypted_token_payload text,
  p_expected_active_token_id uuid
)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  v_campaign public.community_registration_campaigns%rowtype;
  v_token_id uuid;
  v_active_token_id uuid;
  v_revoked_count integer := 0;
begin
  perform public._cr_service_role_only_v1();
  perform public._cr_validate_actor_v1(p_actor_user_id);
  if p_actor_user_id is null or not public.is_superadmin(p_actor_user_id) then
    raise exception 'ENTRY_CR_UNAUTHORIZED' using errcode='42501';
  end if;
  if p_encrypted_token_payload is null or p_encrypted_token_payload !~ '^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{58}$' then
    raise exception 'ENTRY_CR_INVALID_ENCRYPTED_PAYLOAD' using errcode='22023';
  end if;
  if p_patronato_token_hash is null or p_patronato_token_hash !~ '^[0-9a-f]{64}$' then
    perform public._cr_raise_v1('ENTRY_CR_PATRONATO_ACCESS_INVALID','42501');
  end if;
  if p_expires_at is null or p_expires_at <= now() then
    perform public._cr_raise_v1('ENTRY_CR_PATRONATO_ACCESS_EXPIRED','42501');
  end if;
  select * into v_campaign from public.community_registration_campaigns where id=p_campaign_id for update;
  if not found or v_campaign.status not in ('open','review') then
    perform public._cr_raise_v1('ENTRY_CR_INVALID_REVIEW_STATE','P0409');
  end if;
  select id into v_active_token_id from public.community_registration_access_tokens
    where campaign_id=v_campaign.id and token_type='patronato_review' and status='active' for update;
  -- Reject an accidental or stale rotation; replacement must identify the previously displayed credential.
  if v_active_token_id is distinct from p_expected_active_token_id then
    raise exception 'ENTRY_CR_PATRONATO_LINK_CHANGED' using errcode='P0409';
  end if;
  update public.community_registration_access_tokens
    set status='revoked', revoked_at=now(), encrypted_patronato_token_payload=null
    where campaign_id=v_campaign.id and token_type='patronato_review' and status='active';
  get diagnostics v_revoked_count=row_count;

  insert into public.community_registration_access_tokens
    (campaign_id,token_type,token_hash,status,expires_at,created_by,encrypted_patronato_token_payload)
    values(v_campaign.id,'patronato_review',p_patronato_token_hash,'active',p_expires_at,p_actor_user_id,p_encrypted_token_payload)
    returning id into v_token_id;
  insert into public.community_registration_events
    (campaign_id,event_type,actor_type,actor_user_id,access_token_id,metadata)
    values(v_campaign.id,'patronato_access_created','entry_admin',p_actor_user_id,v_token_id,
      jsonb_build_object('campaign_status',v_campaign.status,'expires_at',p_expires_at,'revoked_previous_count',v_revoked_count));
  return jsonb_build_object('patronato_access_id',v_token_id,'campaign_status',v_campaign.status,
    'public_slug',v_campaign.public_slug,'expires_at',p_expires_at,'revoked_previous_count',v_revoked_count);
end;
$function$;
revoke all on function public.create_community_registration_patronato_access_v2(uuid,text,timestamptz,uuid,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.create_community_registration_patronato_access_v2(uuid,text,timestamptz,uuid,text,uuid) to service_role;
notify pgrst, 'reload schema';
