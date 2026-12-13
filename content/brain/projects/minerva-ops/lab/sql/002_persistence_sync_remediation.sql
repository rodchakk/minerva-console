\set ON_ERROR_STOP on

-- OPS-LAB-002 corrective experiment. This extends the reconstructed disposable
-- baseline; it is not a production migration and contains synthetic keys only.

set role ops_lab_owner;

alter table ops.sync_authority_state
  add column retention_floor_revision bigint not null default 0,
  add constraint sync_authority_retention_floor_nonnegative check (retention_floor_revision >= 0),
  add constraint sync_authority_retention_floor_bounded check (retention_floor_revision <= current_revision);

alter table ops.actor_access
  add column unrestricted_objects boolean not null default true;

create table ops.actor_object_scope (
  authority_id uuid not null,
  actor_id uuid not null,
  entity_type text not null,
  entity_id uuid not null,
  primary key (authority_id, actor_id, entity_type, entity_id),
  foreign key (authority_id, actor_id)
    references ops.actor_access(authority_id, actor_id) on delete cascade,
  constraint actor_object_scope_type check (
    entity_type in ('mission', 'target', 'lead', 'provisionalDiscovery', 'visit', 'activity')
  )
);

create index actor_object_scope_object_idx
  on ops.actor_object_scope(authority_id, entity_type, entity_id, actor_id);

alter table ops.subjects
  add column housing_observation jsonb,
  add column notes text,
  add column next_action jsonb,
  add column promoted_lead_id uuid,
  add column source_system text,
  add column source_ref text,
  add constraint subjects_notes_length check (notes is null or length(notes) <= 4000);

alter table ops.missions
  add column scheduled_for timestamptz,
  add column selected_target_id uuid;

alter table ops.targets
  add column position integer not null default 0,
  add column postponed_until timestamptz,
  add constraint targets_position_nonnegative check (position >= 0);

alter table ops.visits
  add column housing_observation jsonb,
  add column notes text,
  add column location_capture jsonb,
  add column proposal_evidence jsonb,
  add column completed_target jsonb,
  add column photo_ids uuid[] not null default '{}',
  add constraint visits_notes_length check (notes is null or length(notes) <= 4000);

update ops.visits
set location_capture = case
  when location_status = 'captured' then jsonb_build_object(
    'status', 'captured',
    'sample', jsonb_build_object(
      'latitude', latitude,
      'longitude', longitude,
      'accuracyMeters', null,
      'source', 'device_gps',
      'capturedAt', captured_at
    )
  )
  else jsonb_build_object('status', location_status, 'reason', null)
end;

create function ops.fill_legacy_location_capture()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if new.location_capture is null then
    new.location_capture := case
      when new.location_status = 'captured' then jsonb_build_object(
        'status', 'captured',
        'sample', jsonb_build_object(
          'latitude', new.latitude,
          'longitude', new.longitude,
          'accuracyMeters', null,
          'source', 'device_gps',
          'capturedAt', new.captured_at
        )
      )
      else jsonb_build_object('status', new.location_status, 'reason', null)
    end;
  end if;
  return new;
end
$function$;

create trigger visits_fill_legacy_location_capture
before insert or update on ops.visits
for each row execute function ops.fill_legacy_location_capture();

alter table ops.visits alter column location_capture set not null;

alter table ops.activities
  add column summary text not null default 'Operational activity recorded.',
  add constraint activities_summary_length check (length(summary) <= 500);

alter table ops.token_keys
  add column can_sign boolean not null default false,
  add column not_before timestamptz not null default '2020-01-01T00:00:00Z',
  add column sign_until timestamptz not null default '2100-01-01T00:00:00Z',
  add column verify_until timestamptz not null default '2100-02-01T00:00:00Z',
  add constraint token_keys_id_format check (key_id ~ '^[A-Za-z0-9._-]{1,64}$'),
  add constraint token_keys_windows check (not_before < sign_until and sign_until <= verify_until),
  add constraint token_keys_secret_length check (octet_length(secret) >= 32);

update ops.token_keys set can_sign = active;

create unique index token_keys_one_signer_idx on ops.token_keys(can_sign) where can_sign;

create table ops.lab_clock (
  singleton boolean primary key default true check (singleton),
  now_at timestamptz not null
);

insert into ops.lab_clock(singleton, now_at)
values (true, '2026-12-13T12:00:00Z');

create function ops.lab_now()
returns timestamptz
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select now_at from ops.lab_clock where singleton
$function$;

create function ops.object_in_scope(
  p_authority_id uuid,
  p_actor_id uuid,
  p_entity_type text,
  p_entity_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select coalesce((
    select a.unrestricted_objects or exists (
      select 1
      from ops.actor_object_scope s
      where s.authority_id = a.authority_id
        and s.actor_id = a.actor_id
        and s.entity_type = p_entity_type
        and s.entity_id = p_entity_id
    )
    from ops.actor_access a
    where a.authority_id = p_authority_id and a.actor_id = p_actor_id
  ), false)
$function$;

create function ops.assert_object_scope(
  p_authority_id uuid,
  p_actor_id uuid,
  p_entity_type text,
  p_entity_id uuid
)
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if not ops.object_in_scope(p_authority_id, p_actor_id, p_entity_type, p_entity_id) then
    raise exception using errcode = 'P0001', message = 'OBJECT_SCOPE_DENIED';
  end if;
end
$function$;

create function ops.subject_ref(p_authority_id uuid, p_subject_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select case s.subject_kind
    when 'lead' then jsonb_build_object('kind', 'lead', 'leadId', s.subject_id)
    else jsonb_build_object('kind', 'provisionalDiscovery', 'provisionalDiscoveryId', s.subject_id)
  end
  from ops.subjects s
  where s.authority_id = p_authority_id and s.subject_id = p_subject_id
$function$;

create function ops.project_entity(
  p_authority_id uuid,
  p_entity_type text,
  p_entity_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  v_projection jsonb;
begin
  if p_entity_type in ('lead', 'provisionalDiscovery') then
    select case when s.subject_kind = 'lead' then
      jsonb_build_object(
        'name', s.display_name,
        'technologyStatus', s.technology_status,
        'receptivity', s.receptivity,
        'housingObservation', s.housing_observation,
        'notes', s.notes,
        'nextAction', s.next_action,
        'sourceSystem', s.source_system,
        'sourceRef', s.source_ref
      )
    else
      jsonb_build_object(
        'observedName', s.display_name,
        'technologyStatus', s.technology_status,
        'receptivity', s.receptivity,
        'housingObservation', s.housing_observation,
        'notes', s.notes,
        'nextAction', s.next_action,
        'promotedLeadId', s.promoted_lead_id
      )
    end into v_projection
    from ops.subjects s
    where s.authority_id = p_authority_id and s.subject_id = p_entity_id;
  elsif p_entity_type = 'mission' then
    select jsonb_build_object(
      'title', m.title,
      'status', m.status,
      'scheduledFor', m.scheduled_for,
      'orderedTargetIds', coalesce((
        select jsonb_agg(t.target_id order by t.position, t.target_id)
        from ops.targets t
        where t.authority_id = m.authority_id and t.mission_id = m.mission_id
      ), '[]'::jsonb),
      'selectedTargetId', m.selected_target_id
    ) into v_projection
    from ops.missions m
    where m.authority_id = p_authority_id and m.mission_id = p_entity_id;
  elsif p_entity_type = 'target' then
    select jsonb_build_object(
      'missionId', t.mission_id,
      'subjectRef', ops.subject_ref(t.authority_id, t.subject_id),
      'status', t.status,
      'position', t.position,
      'postponedUntil', t.postponed_until,
      'completedAt', t.completed_at
    ) into v_projection
    from ops.targets t
    where t.authority_id = p_authority_id and t.target_id = p_entity_id;
  elsif p_entity_type = 'visit' then
    select jsonb_build_object(
      'subjectRef', ops.subject_ref(v.authority_id, v.subject_id),
      'missionId', v.mission_id,
      'capturedAt', v.captured_at,
      'technologyStatus', v.technology_status,
      'receptivity', v.receptivity,
      'housingObservation', v.housing_observation,
      'notes', v.notes,
      'achievements', to_jsonb(v.achievements),
      'nextAction', v.next_action,
      'locationCapture', v.location_capture,
      'proposalEvidence', v.proposal_evidence,
      'completedTarget', v.completed_target,
      'photoIds', to_jsonb(v.photo_ids)
    ) into v_projection
    from ops.visits v
    where v.authority_id = p_authority_id and v.visit_id = p_entity_id;
  elsif p_entity_type = 'activity' then
    select jsonb_build_object(
      'activityType', a.activity_type,
      'subjectRef', ops.subject_ref(a.authority_id, a.subject_id),
      'missionId', a.mission_id,
      'targetId', a.target_id,
      'occurredAt', a.occurred_at,
      'summary', a.summary
    ) into v_projection
    from ops.activities a
    where a.authority_id = p_authority_id and a.activity_id = p_entity_id;
  end if;
  return v_projection;
end
$function$;

create function ops.sign_token_v2(p_claims text, p_ttl interval)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  v_key ops.token_keys;
  v_now timestamptz := ops.lab_now();
  v_iat bigint;
  v_exp bigint;
  v_header text;
  v_header_segment text;
  v_payload_segment text;
  v_signing_input text;
begin
  if p_ttl <= interval '0 seconds' or p_ttl > interval '30 days' then
    raise exception using errcode = 'P0001', message = 'INVALID_TOKEN_TTL';
  end if;
  select * into v_key
  from ops.token_keys
  where can_sign and active and v_now >= not_before and v_now < sign_until;
  if not found then
    raise exception using errcode = 'P0001', message = 'NO_ACTIVE_SIGNING_KEY';
  end if;
  v_iat := floor(extract(epoch from v_now));
  v_exp := floor(extract(epoch from v_now + p_ttl));
  v_header := jsonb_build_object('alg', 'HS256', 'kid', v_key.key_id, 'typ', 'OPS_SYNC')::text;
  v_header_segment := ops.base64url_encode(convert_to(v_header, 'UTF8'));
  v_payload_segment := ops.base64url_encode(convert_to(p_claims || '|' || v_iat || '|' || v_exp, 'UTF8'));
  v_signing_input := v_header_segment || '.' || v_payload_segment;
  return v_signing_input || '.' || ops.base64url_encode(
    public.hmac(convert_to(v_signing_input, 'UTF8'), v_key.secret, 'sha256')
  );
end
$function$;

create function ops.verify_token_v2(p_token text, p_kind text)
returns text[]
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  v_segments text[];
  v_header jsonb;
  v_parts text[];
  v_key ops.token_keys;
  v_signature text;
  v_expected text;
  v_iat bigint;
  v_exp bigint;
  v_now_epoch bigint := floor(extract(epoch from ops.lab_now()));
begin
  v_segments := string_to_array(p_token, '.');
  if coalesce(array_length(v_segments, 1), 0) <> 3 then
    perform ops.raise_resnapshot('INVALID_TOKEN');
  end if;
  begin
    v_header := convert_from(ops.base64url_decode(v_segments[1]), 'UTF8')::jsonb;
    v_parts := string_to_array(convert_from(ops.base64url_decode(v_segments[2]), 'UTF8'), '|');
  exception when others then
    perform ops.raise_resnapshot('INVALID_TOKEN_ENCODING');
  end;
  if v_header->>'alg' <> 'HS256' or v_header->>'typ' <> 'OPS_SYNC' then
    perform ops.raise_resnapshot('INVALID_TOKEN_HEADER');
  end if;
  select * into v_key from ops.token_keys where key_id = v_header->>'kid';
  if not found then
    perform ops.raise_resnapshot('UNKNOWN_KEY_ID');
  end if;
  v_expected := ops.base64url_encode(public.hmac(
    convert_to(v_segments[1] || '.' || v_segments[2], 'UTF8'), v_key.secret, 'sha256'
  ));
  v_signature := v_segments[3];
  if v_signature is null or v_signature <> v_expected then
    perform ops.raise_resnapshot('INVALID_SIGNATURE');
  end if;
  if coalesce(array_length(v_parts, 1), 0) < 4 or v_parts[1] <> p_kind then
    perform ops.raise_resnapshot('INVALID_TOKEN_KIND');
  end if;
  begin
    v_iat := v_parts[array_length(v_parts, 1) - 1]::bigint;
    v_exp := v_parts[array_length(v_parts, 1)]::bigint;
  exception when others then
    perform ops.raise_resnapshot('INVALID_TOKEN_TIME');
  end;
  if to_timestamp(v_iat) < v_key.not_before or to_timestamp(v_iat) >= v_key.sign_until then
    perform ops.raise_resnapshot('KEY_NOT_VALID_AT_ISSUE');
  end if;
  if ops.lab_now() >= v_key.verify_until then
    perform ops.raise_resnapshot('KEY_RETIRED');
  end if;
  if v_iat > v_now_epoch + 60 then
    perform ops.raise_resnapshot('TOKEN_NOT_YET_VALID');
  end if;
  if v_exp <= v_now_epoch then
    perform ops.raise_resnapshot('TOKEN_EXPIRED');
  end if;
  return v_parts;
end
$function$;

create function ops.mint_checkpoint_v2(
  p_authority_id uuid,
  p_actor_id uuid,
  p_scope_hash text,
  p_revision bigint
)
returns text
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select ops.sign_token_v2(
    concat_ws('|', 'cp', p_authority_id, p_actor_id, p_scope_hash, p_revision, 'ops-v1'),
    interval '30 days'
  )
$function$;

create function ops.create_snapshot_v2(
  p_authority_id uuid,
  p_actor_id uuid,
  p_hold_ms integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_access ops.actor_access;
  v_snapshot_id uuid := public.gen_random_uuid();
  v_hwm bigint;
  v_count bigint;
begin
  if p_hold_ms < 0 or p_hold_ms > 5000 then
    raise exception using errcode = 'P0001', message = 'INVALID_TEST_HOLD';
  end if;
  select current_revision into v_hwm
  from ops.sync_authority_state
  where authority_id = p_authority_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'AUTHORITY_NOT_FOUND';
  end if;
  v_access := ops.current_access(p_authority_id, p_actor_id, 'read');
  if p_hold_ms > 0 then perform pg_sleep(p_hold_ms::numeric / 1000); end if;

  insert into ops.sync_snapshots(snapshot_id, authority_id, actor_id, scope_hash, high_water_revision)
  values (v_snapshot_id, p_authority_id, p_actor_id, v_access.scope_hash, v_hwm);

  insert into ops.sync_snapshot_items(snapshot_id, item_ordinal, entity_type, entity_id, entity_revision, data)
  select v_snapshot_id,
         row_number() over (order by source.entity_type, source.entity_id) - 1,
         source.entity_type,
         source.entity_id,
         source.entity_revision,
         ops.project_entity(p_authority_id, source.entity_type, source.entity_id)
  from (
    select case when s.subject_kind = 'lead' then 'lead' else 'provisionalDiscovery' end entity_type,
           s.subject_id entity_id, s.revision entity_revision
    from ops.subjects s
    where s.authority_id = p_authority_id and s.deleted_at is null
    union all
    select 'mission', m.mission_id, m.revision from ops.missions m where m.authority_id = p_authority_id
    union all
    select 'target', t.target_id, t.revision from ops.targets t where t.authority_id = p_authority_id
    union all
    select 'visit', v.visit_id, 1 from ops.visits v where v.authority_id = p_authority_id
    union all
    select 'activity', a.activity_id, 1 from ops.activities a where a.authority_id = p_authority_id
  ) source
  where ops.object_in_scope(p_authority_id, p_actor_id, source.entity_type, source.entity_id);

  get diagnostics v_count = row_count;
  return jsonb_build_object(
    'snapshotId', v_snapshot_id,
    'highWaterRevision', v_hwm::text,
    'scopeHash', v_access.scope_hash,
    'itemCount', v_count::text
  );
end
$function$;

create function ops.read_snapshot_page_v2(
  p_authority_id uuid,
  p_actor_id uuid,
  p_snapshot_id uuid,
  p_cursor text,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_access ops.actor_access;
  v_snapshot ops.sync_snapshots;
  v_parts text[];
  v_after bigint := -1;
  v_items jsonb;
  v_last bigint;
  v_has_more boolean;
  v_next text;
  v_checkpoint text;
begin
  if p_limit < 1 or p_limit > 200 then
    raise exception using errcode = 'P0001', message = 'INVALID_PAGE_LIMIT';
  end if;
  v_access := ops.current_access(p_authority_id, p_actor_id, 'read');
  select * into v_snapshot
  from ops.sync_snapshots
  where snapshot_id = p_snapshot_id and authority_id = p_authority_id and actor_id = p_actor_id;
  if not found or v_snapshot.expires_at <= clock_timestamp() then
    perform ops.raise_resnapshot('SNAPSHOT_EXPIRED_OR_MISSING');
  end if;
  if v_snapshot.scope_hash <> v_access.scope_hash then perform ops.raise_resnapshot('SCOPE_CHANGED'); end if;

  if p_cursor is not null then
    v_parts := ops.verify_token_v2(p_cursor, 'sp');
    if array_length(v_parts, 1) <> 9
      or v_parts[2]::uuid <> p_authority_id
      or v_parts[3]::uuid <> p_actor_id
      or v_parts[4] <> v_access.scope_hash
      or v_parts[5]::uuid <> p_snapshot_id
      or v_parts[7] <> 'ops-v1' then
      perform ops.raise_resnapshot('SNAPSHOT_CURSOR_MISMATCH');
    end if;
    v_after := v_parts[6]::bigint;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'entityType', page.entity_type,
    'entityId', page.entity_id,
    'entityRevision', page.entity_revision::text,
    'data', page.data
  ) order by page.item_ordinal), '[]'::jsonb), max(page.item_ordinal)
  into v_items, v_last
  from (
    select * from ops.sync_snapshot_items
    where snapshot_id = p_snapshot_id and item_ordinal > v_after
    order by item_ordinal limit p_limit
  ) page;

  v_last := coalesce(v_last, v_after);
  select exists(select 1 from ops.sync_snapshot_items where snapshot_id = p_snapshot_id and item_ordinal > v_last)
  into v_has_more;
  if v_has_more then
    v_next := ops.sign_token_v2(concat_ws('|', 'sp', p_authority_id, p_actor_id, v_access.scope_hash, p_snapshot_id, v_last, 'ops-v1'), interval '24 hours');
  else
    v_checkpoint := ops.mint_checkpoint_v2(p_authority_id, p_actor_id, v_access.scope_hash, v_snapshot.high_water_revision);
  end if;
  return jsonb_build_object(
    'snapshotId', p_snapshot_id,
    'highWaterRevision', v_snapshot.high_water_revision::text,
    'scopeHash', v_snapshot.scope_hash,
    'expiresAt', v_snapshot.expires_at,
    'items', v_items,
    'hasMore', v_has_more,
    'nextCursor', v_next,
    'checkpoint', v_checkpoint
  );
end
$function$;

create function ops.read_changes_v2(
  p_authority_id uuid,
  p_actor_id uuid,
  p_checkpoint text,
  p_cursor text,
  p_limit integer,
  p_hold_ms integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_access ops.actor_access;
  v_cp text[];
  v_cursor text[];
  v_after bigint;
  v_through bigint;
  v_floor bigint;
  v_cutoff bigint;
  v_items jsonb;
  v_has_more boolean;
  v_new_checkpoint text;
  v_next text;
  v_checkpoint_digest text;
begin
  if p_limit < 1 or p_limit > 200 then raise exception using errcode = 'P0001', message = 'INVALID_PAGE_LIMIT'; end if;
  if p_hold_ms < 0 or p_hold_ms > 5000 then raise exception using errcode = 'P0001', message = 'INVALID_TEST_HOLD'; end if;

  select current_revision, retention_floor_revision into v_through, v_floor
  from ops.sync_authority_state
  where authority_id = p_authority_id
  for share;
  if not found then raise exception using errcode = 'P0001', message = 'AUTHORITY_NOT_FOUND'; end if;
  v_access := ops.current_access(p_authority_id, p_actor_id, 'read');
  v_cp := ops.verify_token_v2(p_checkpoint, 'cp');
  if array_length(v_cp, 1) <> 8
    or v_cp[2]::uuid <> p_authority_id
    or v_cp[3]::uuid <> p_actor_id
    or v_cp[4] <> v_access.scope_hash
    or v_cp[6] <> 'ops-v1' then
    perform ops.raise_resnapshot('CHECKPOINT_SCOPE_OR_VERSION_MISMATCH');
  end if;
  v_after := v_cp[5]::bigint;
  if v_after < v_floor then perform ops.raise_resnapshot('CHECKPOINT_BELOW_RETENTION_FLOOR'); end if;
  v_checkpoint_digest := encode(public.digest(convert_to(p_checkpoint, 'UTF8'), 'sha256'), 'hex');

  if p_cursor is not null then
    v_cursor := ops.verify_token_v2(p_cursor, 'ch');
    if array_length(v_cursor, 1) <> 10
      or v_cursor[2]::uuid <> p_authority_id
      or v_cursor[3]::uuid <> p_actor_id
      or v_cursor[4] <> v_access.scope_hash
      or v_cursor[5] <> v_checkpoint_digest
      or v_cursor[8] <> 'ops-v1'
      or v_cursor[7]::bigint <> v_after then
      perform ops.raise_resnapshot('CURSOR_CHECKPOINT_MISMATCH');
    end if;
    v_through := v_cursor[6]::bigint;
  end if;
  if p_hold_ms > 0 then perform pg_sleep(p_hold_ms::numeric / 1000); end if;

  select bounded.revision into v_cutoff
  from (
    select grouped.revision, sum(grouped.change_count) over (order by grouped.revision) running_count
    from (
      select c.revision, count(*) change_count
      from ops.sync_changes c
      where c.authority_id = p_authority_id and c.revision > v_after and c.revision <= v_through
        and ops.object_in_scope(p_authority_id, p_actor_id, c.entity_type, c.entity_id)
      group by c.revision
    ) grouped
  ) bounded
  where bounded.running_count >= p_limit
  order by bounded.revision limit 1;

  if v_cutoff is null then
    select max(c.revision) into v_cutoff
    from ops.sync_changes c
    where c.authority_id = p_authority_id and c.revision > v_after and c.revision <= v_through
      and ops.object_in_scope(p_authority_id, p_actor_id, c.entity_type, c.entity_id);
  end if;
  v_cutoff := coalesce(v_cutoff, v_through);

  select coalesce(jsonb_agg(
    case when c.change_type = 'delete' then jsonb_build_object(
      'revision', c.revision::text,
      'ordinal', c.ordinal,
      'changeType', 'delete',
      'entityType', c.entity_type,
      'entityId', c.entity_id,
      'entityRevision', c.entity_revision::text,
      'operationId', c.operation_id,
      'committedAt', c.committed_at
    ) else jsonb_build_object(
      'revision', c.revision::text,
      'ordinal', c.ordinal,
      'changeType', 'upsert',
      'item', jsonb_build_object(
        'entityType', c.entity_type,
        'entityId', c.entity_id,
        'entityRevision', c.entity_revision::text,
        'data', c.data
      ),
      'operationId', c.operation_id,
      'committedAt', c.committed_at
    ) end order by c.revision, c.ordinal
  ), '[]'::jsonb) into v_items
  from ops.sync_changes c
  where c.authority_id = p_authority_id and c.revision > v_after and c.revision <= v_cutoff
    and ops.object_in_scope(p_authority_id, p_actor_id, c.entity_type, c.entity_id);

  select exists(
    select 1 from ops.sync_changes c
    where c.authority_id = p_authority_id and c.revision > v_cutoff and c.revision <= v_through
      and ops.object_in_scope(p_authority_id, p_actor_id, c.entity_type, c.entity_id)
  ) into v_has_more;

  -- A final filtered page advances across hidden revisions to the fixed HWM.
  -- Intermediate pages still stop at the last complete visible revision.
  if not v_has_more then v_cutoff := v_through; end if;

  v_new_checkpoint := ops.mint_checkpoint_v2(p_authority_id, p_actor_id, v_access.scope_hash, v_cutoff);
  if v_has_more then
    v_next := ops.sign_token_v2(concat_ws(
      '|', 'ch', p_authority_id, p_actor_id, v_access.scope_hash,
      encode(public.digest(convert_to(v_new_checkpoint, 'UTF8'), 'sha256'), 'hex'),
      v_through, v_cutoff, 'ops-v1'
    ), interval '24 hours');
  end if;

  return jsonb_build_object(
    'throughRevision', v_through::text,
    'pageEndRevision', v_cutoff::text,
    'scopeHash', v_access.scope_hash,
    'changes', v_items,
    'hasMore', v_has_more,
    'nextCursor', v_next,
    'checkpoint', v_new_checkpoint
  );
end
$function$;

create function ops.purge_expired_changes_v2(p_now timestamptz, p_hold_ms integer default 0)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_authority record;
  v_first_retained bigint;
  v_purge_through bigint;
  v_deleted bigint;
  v_total bigint := 0;
begin
  if p_hold_ms < 0 or p_hold_ms > 5000 then raise exception using errcode = 'P0001', message = 'INVALID_TEST_HOLD'; end if;
  for v_authority in
    select distinct s.authority_id
    from ops.sync_authority_state s
    join ops.sync_changes c using (authority_id)
    where c.committed_at < p_now - interval '45 days'
    order by s.authority_id
  loop
    perform 1 from ops.sync_authority_state
    where authority_id = v_authority.authority_id
    for update;
    if p_hold_ms > 0 then perform pg_sleep(p_hold_ms::numeric / 1000); end if;

    select min(revision) into v_first_retained
    from (
      select revision
      from ops.sync_changes
      where authority_id = v_authority.authority_id
      group by revision
      having max(committed_at) >= p_now - interval '45 days'
    ) retained;

    select max(revision) into v_purge_through
    from ops.sync_changes
    where authority_id = v_authority.authority_id
      and (v_first_retained is null or revision < v_first_retained);

    if v_purge_through is not null then
      delete from ops.sync_changes
      where authority_id = v_authority.authority_id and revision <= v_purge_through;
      get diagnostics v_deleted = row_count;
      if v_deleted > 0 then
        update ops.sync_authority_state
        set retention_floor_revision = greatest(retention_floor_revision, v_purge_through),
            updated_at = clock_timestamp()
        where authority_id = v_authority.authority_id;
        v_total := v_total + v_deleted;
      end if;
    end if;
  end loop;
  return v_total;
end
$function$;

create function ops.submit_visit_v03(
  p_authority_id uuid,
  p_actor_id uuid,
  p_operation_id uuid,
  p_request_hash text,
  p_envelope jsonb,
  p_hold_ms integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_command jsonb := p_envelope->'command';
  v_type text := v_command->>'type';
  v_subject_id uuid;
  v_subject_kind text;
  v_display_name text;
  v_subject_expected_revision bigint;
  v_visit_id uuid;
  v_mission_id uuid;
  v_target_id uuid;
  v_mission_expected_revision bigint;
  v_target_expected_revision bigint;
  v_location_status text;
  v_latitude numeric;
  v_longitude numeric;
  v_response jsonb;
  v_revision bigint;
begin
  if p_envelope->>'operationId' <> p_operation_id::text then
    raise exception using errcode = 'P0001', message = 'OPERATION_ID_MISMATCH';
  end if;
  if v_type not in ('record_visit', 'record_discovery_visit') then
    raise exception using errcode = 'P0001', message = 'UNSUPPORTED_COMMAND';
  end if;
  v_visit_id := (v_command->>'visitId')::uuid;
  v_mission_id := nullif(v_command->>'missionId', '')::uuid;
  v_location_status := v_command#>>'{locationCapture,status}';
  if v_location_status = 'captured' then
    v_latitude := (v_command#>>'{locationCapture,sample,latitude}')::numeric;
    v_longitude := (v_command#>>'{locationCapture,sample,longitude}')::numeric;
  end if;
  if v_type = 'record_visit' then
    v_subject_kind := case when v_command#>>'{subjectRef,kind}' = 'lead' then 'lead' else 'provisional_discovery' end;
    v_subject_id := coalesce(
      nullif(v_command#>>'{subjectRef,leadId}', '')::uuid,
      nullif(v_command#>>'{subjectRef,provisionalDiscoveryId}', '')::uuid
    );
    v_subject_expected_revision := (v_command->>'subjectExpectedRevision')::bigint;
    perform ops.assert_object_scope(p_authority_id, p_actor_id,
      case when v_subject_kind = 'lead' then 'lead' else 'provisionalDiscovery' end, v_subject_id);
  else
    v_subject_kind := 'provisional_discovery';
    v_subject_id := (v_command->>'provisionalDiscoveryId')::uuid;
    v_display_name := v_command->>'observedName';
  end if;
  if v_command ? 'targetCompletion' then
    v_target_id := (v_command#>>'{targetCompletion,targetId}')::uuid;
    v_mission_id := (v_command#>>'{targetCompletion,missionId}')::uuid;
    v_mission_expected_revision := (v_command#>>'{targetCompletion,missionExpectedRevision}')::bigint;
    v_target_expected_revision := (v_command#>>'{targetCompletion,targetExpectedRevision}')::bigint;
    perform ops.assert_object_scope(p_authority_id, p_actor_id, 'mission', v_mission_id);
    perform ops.assert_object_scope(p_authority_id, p_actor_id, 'target', v_target_id);
  end if;

  v_response := ops.submit_visit(
    p_authority_id, p_actor_id, p_operation_id, p_request_hash,
    v_visit_id, v_subject_id, v_subject_kind, v_display_name,
    v_subject_expected_revision, v_command->>'technologyStatus', v_command->>'receptivity',
    v_location_status, v_latitude, v_longitude, v_mission_id, v_target_id,
    v_mission_expected_revision, v_target_expected_revision, p_hold_ms
  );
  v_revision := (v_response->>'revision')::bigint;

  update ops.subjects set
    housing_observation = v_command->'housingObservation',
    notes = v_command->>'notes',
    next_action = v_command->'nextAction'
  where authority_id = p_authority_id and subject_id = v_subject_id;

  update ops.visits set
    captured_at = (v_command->>'capturedAt')::timestamptz,
    housing_observation = v_command->'housingObservation',
    notes = v_command->>'notes',
    achievements = coalesce(array(select jsonb_array_elements_text(v_command->'achievements')), '{}'),
    next_action = v_command->'nextAction',
    location_capture = v_command->'locationCapture',
    proposal_evidence = v_command->'proposalEvidence',
    completed_target = case when v_target_id is null then null else jsonb_build_object('missionId', v_mission_id, 'targetId', v_target_id) end
  where authority_id = p_authority_id and visit_id = v_visit_id;

  update ops.activities set
    occurred_at = (v_command->>'capturedAt')::timestamptz,
    summary = case when v_target_id is not null then 'Target completed with a recorded visit.'
                   when v_type = 'record_discovery_visit' then 'Provisional discovery visit recorded.'
                   else 'Visit recorded.' end
  where authority_id = p_authority_id and authority_revision = v_revision;

  update ops.sync_changes c
  set data = ops.project_entity(c.authority_id, c.entity_type, c.entity_id)
  where c.authority_id = p_authority_id and c.revision = v_revision and c.change_type = 'upsert';

  return v_response;
end
$function$;

create function ops.delete_subject_scoped(
  p_authority_id uuid,
  p_actor_id uuid,
  p_operation_id uuid,
  p_request_hash text,
  p_subject_id uuid,
  p_subject_expected_revision bigint
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_kind text;
begin
  select case when subject_kind = 'lead' then 'lead' else 'provisionalDiscovery' end into v_kind
  from ops.subjects where authority_id = p_authority_id and subject_id = p_subject_id;
  if not found then raise exception using errcode = 'P0001', message = 'OBJECT_SCOPE_DENIED'; end if;
  perform ops.assert_object_scope(p_authority_id, p_actor_id, v_kind, p_subject_id);
  return ops.delete_subject(p_authority_id, p_actor_id, p_operation_id, p_request_hash, p_subject_id, p_subject_expected_revision);
end
$function$;

reset role;

revoke all on all tables in schema ops from public, ops_lab_api, ops_lab_migrator;
revoke all on all functions in schema ops from public, ops_lab_api, ops_lab_migrator;
grant execute on function ops.submit_visit(uuid, uuid, uuid, text, uuid, uuid, text, text, bigint, text, text, text, numeric, numeric, uuid, uuid, bigint, bigint, integer) to ops_lab_api;
grant execute on function ops.delete_subject(uuid, uuid, uuid, text, uuid, bigint) to ops_lab_api;
grant execute on function ops.create_snapshot(uuid, uuid, integer) to ops_lab_api;
grant execute on function ops.read_snapshot_page(uuid, uuid, uuid, text, integer) to ops_lab_api;
grant execute on function ops.read_changes(uuid, uuid, text, text, integer) to ops_lab_api;
grant execute on function ops.submit_visit_v03(uuid, uuid, uuid, text, jsonb, integer) to ops_lab_api;
grant execute on function ops.delete_subject_scoped(uuid, uuid, uuid, text, uuid, bigint) to ops_lab_api;
grant execute on function ops.create_snapshot_v2(uuid, uuid, integer) to ops_lab_api;
grant execute on function ops.read_snapshot_page_v2(uuid, uuid, uuid, text, integer) to ops_lab_api;
grant execute on function ops.read_changes_v2(uuid, uuid, text, text, integer, integer) to ops_lab_api;
