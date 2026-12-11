\set ON_ERROR_STOP on

-- OPS-LAB-001 reconstructed baseline. This is new experimental DDL, not recovered
-- historical DDL. It is applied only to a disposable, loopback-only PostgreSQL 17
-- cluster containing synthetic data.

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'ops_lab_owner') then
    create role ops_lab_owner nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'ops_lab_api') then
    create role ops_lab_api nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'ops_lab_migrator') then
    create role ops_lab_migrator nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'ops_lab_api_login') then
    create role ops_lab_api_login login inherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'ops_lab_migrator_login') then
    create role ops_lab_migrator_login login inherit;
  end if;
end
$roles$;

grant ops_lab_api to ops_lab_api_login;
grant ops_lab_migrator to ops_lab_migrator_login;
grant ops_lab_owner to ops_lab_migrator with set true, inherit false;

do $database_acl$
begin
  execute format('revoke all on database %I from public', current_database());
  execute format('grant connect on database %I to ops_lab_api, ops_lab_migrator', current_database());
end
$database_acl$;

create extension if not exists pgcrypto;

revoke all on schema public from public;
grant usage on schema public to ops_lab_owner;
grant execute on function public.digest(bytea, text) to ops_lab_owner;
grant execute on function public.hmac(bytea, bytea, text) to ops_lab_owner;
grant execute on function public.gen_random_uuid() to ops_lab_owner;

create schema ops authorization ops_lab_owner;
revoke all on schema ops from public;

set role ops_lab_owner;

create table ops.sync_authority_state (
  authority_id uuid primary key,
  current_revision bigint not null default 0,
  updated_at timestamptz not null default clock_timestamp(),
  constraint sync_authority_state_revision_nonnegative check (current_revision >= 0)
);

create table ops.actor_access (
  authority_id uuid not null references ops.sync_authority_state(authority_id) on delete cascade,
  actor_id uuid not null,
  active boolean not null default true,
  can_read boolean not null default false,
  can_command boolean not null default false,
  scope_hash text not null,
  permission_revision bigint not null default 1,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (authority_id, actor_id),
  constraint actor_access_scope_hash_format check (scope_hash ~ '^[0-9a-f]{64}$'),
  constraint actor_access_permission_revision_positive check (permission_revision > 0)
);

create index actor_access_actor_idx on ops.actor_access(actor_id, authority_id);

create table ops.subjects (
  authority_id uuid not null references ops.sync_authority_state(authority_id) on delete cascade,
  subject_id uuid not null,
  subject_kind text not null,
  display_name text,
  technology_status text not null,
  receptivity text not null,
  commercial_stage text not null default 'open',
  revision bigint not null,
  deleted_at timestamptz,
  primary key (authority_id, subject_id),
  constraint subjects_kind check (subject_kind in ('lead', 'provisional_discovery')),
  constraint subjects_technology check (technology_status in ('no_system', 'existing_system', 'unknown')),
  constraint subjects_receptivity check (receptivity in ('good', 'neutral', 'poor', 'unknown')),
  constraint subjects_revision_positive check (revision > 0),
  constraint provisional_name_optional check (subject_kind = 'provisional_discovery' or display_name is not null)
);

create table ops.missions (
  authority_id uuid not null references ops.sync_authority_state(authority_id) on delete cascade,
  mission_id uuid not null,
  title text not null,
  status text not null default 'active',
  revision bigint not null,
  primary key (authority_id, mission_id),
  constraint missions_status check (status in ('planned', 'active', 'paused', 'finished')),
  constraint missions_revision_positive check (revision > 0)
);

create table ops.targets (
  authority_id uuid not null,
  target_id uuid not null,
  mission_id uuid not null,
  subject_id uuid not null,
  status text not null default 'pending',
  revision bigint not null,
  completed_at timestamptz,
  primary key (authority_id, target_id),
  foreign key (authority_id, mission_id) references ops.missions(authority_id, mission_id) on delete cascade,
  foreign key (authority_id, subject_id) references ops.subjects(authority_id, subject_id),
  constraint targets_status check (status in ('pending', 'in_progress', 'completed', 'postponed', 'skipped')),
  constraint targets_revision_positive check (revision > 0)
);

create index targets_mission_idx on ops.targets(authority_id, mission_id);
create index targets_subject_idx on ops.targets(authority_id, subject_id);

create table ops.visits (
  authority_id uuid not null,
  visit_id uuid not null,
  subject_id uuid not null,
  mission_id uuid,
  captured_at timestamptz not null,
  technology_status text not null,
  receptivity text not null,
  achievements text[] not null default '{}',
  next_action jsonb,
  location_status text not null,
  latitude numeric(9,6),
  longitude numeric(9,6),
  authority_revision bigint not null,
  primary key (authority_id, visit_id),
  foreign key (authority_id, subject_id) references ops.subjects(authority_id, subject_id),
  foreign key (authority_id, mission_id) references ops.missions(authority_id, mission_id),
  constraint visits_technology check (technology_status in ('no_system', 'existing_system', 'unknown')),
  constraint visits_receptivity check (receptivity in ('good', 'neutral', 'poor', 'unknown')),
  constraint visits_location_status check (location_status in ('captured', 'denied', 'unavailable', 'not_requested')),
  constraint visits_location_shape check (
    (location_status = 'captured' and latitude is not null and longitude is not null)
    or (location_status <> 'captured' and latitude is null and longitude is null)
  ),
  constraint visits_latitude check (latitude is null or latitude between -90 and 90),
  constraint visits_longitude check (longitude is null or longitude between -180 and 180),
  constraint visits_authority_revision_positive check (authority_revision > 0)
);

create index visits_subject_idx on ops.visits(authority_id, subject_id);
create index visits_mission_idx on ops.visits(authority_id, mission_id) where mission_id is not null;

create table ops.activities (
  authority_id uuid not null references ops.sync_authority_state(authority_id) on delete cascade,
  activity_id uuid not null,
  activity_type text not null,
  subject_id uuid not null,
  mission_id uuid,
  target_id uuid,
  occurred_at timestamptz not null,
  authority_revision bigint not null,
  primary key (authority_id, activity_id),
  constraint activities_type check (activity_type in ('visit_recorded', 'discovery_recorded', 'target_completed', 'subject_deleted'))
);

create index activities_subject_idx on ops.activities(authority_id, subject_id);
create index activities_mission_idx on ops.activities(authority_id, mission_id) where mission_id is not null;

create table ops.operation_receipts (
  actor_id uuid not null,
  operation_id uuid not null,
  authority_id uuid not null references ops.sync_authority_state(authority_id) on delete cascade,
  request_hash text not null,
  command_type text not null,
  scope_hash text not null,
  revision bigint not null,
  response jsonb not null,
  committed_at timestamptz not null default clock_timestamp(),
  primary key (actor_id, operation_id),
  constraint operation_receipts_request_hash_format check (request_hash ~ '^[0-9a-f]{64}$'),
  constraint operation_receipts_scope_hash_format check (scope_hash ~ '^[0-9a-f]{64}$'),
  constraint operation_receipts_revision_positive check (revision > 0)
);

create index operation_receipts_authority_revision_idx on ops.operation_receipts(authority_id, revision);

create table ops.sync_changes (
  authority_id uuid not null references ops.sync_authority_state(authority_id) on delete cascade,
  revision bigint not null,
  ordinal integer not null,
  entity_type text not null,
  entity_id uuid not null,
  entity_revision bigint not null,
  change_type text not null,
  data jsonb,
  operation_id uuid not null,
  committed_at timestamptz not null default clock_timestamp(),
  primary key (authority_id, revision, ordinal),
  constraint sync_changes_revision_positive check (revision > 0),
  constraint sync_changes_ordinal_bound check (ordinal between 0 and 499),
  constraint sync_changes_type check (change_type in ('upsert', 'delete')),
  constraint sync_changes_payload_shape check (
    (change_type = 'upsert' and data is not null)
    or (change_type = 'delete' and data is null)
  )
);

create index sync_changes_operation_idx on ops.sync_changes(operation_id);
create index sync_changes_committed_at_idx on ops.sync_changes(committed_at);

create table ops.sync_snapshots (
  snapshot_id uuid primary key,
  authority_id uuid not null references ops.sync_authority_state(authority_id) on delete cascade,
  actor_id uuid not null,
  scope_hash text not null,
  high_water_revision bigint not null,
  dto_version text not null default 'ops-v1',
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '24 hours'),
  constraint sync_snapshots_scope_hash_format check (scope_hash ~ '^[0-9a-f]{64}$'),
  constraint sync_snapshots_revision_nonnegative check (high_water_revision >= 0)
);

create index sync_snapshots_actor_idx on ops.sync_snapshots(authority_id, actor_id, created_at);

create table ops.sync_snapshot_items (
  snapshot_id uuid not null references ops.sync_snapshots(snapshot_id) on delete cascade,
  item_ordinal bigint not null,
  entity_type text not null,
  entity_id uuid not null,
  entity_revision bigint not null,
  data jsonb not null,
  primary key (snapshot_id, item_ordinal),
  unique (snapshot_id, entity_type, entity_id)
);

create table ops.token_keys (
  key_id text primary key,
  secret bytea not null,
  active boolean not null default true
);

insert into ops.token_keys(key_id, secret)
values ('lab-v1', decode('6f70732d6c61622d3030312d73796e7468657469632d6f6e6c792d6e6f742d70726f64', 'hex'));

create function ops.raise_resnapshot(p_reason text)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  raise exception using
    errcode = 'P0001',
    message = 'RESNAPSHOT_REQUIRED preserveOutbox=true reason=' || p_reason;
end
$function$;

create function ops.base64url_encode(p_value bytea)
returns text
language sql
immutable
security definer
set search_path = pg_catalog
as $function$
  select replace(replace(replace(replace(encode(p_value, 'base64'), E'\n', ''), '+', '-'), '/', '_'), '=', '')
$function$;

create function ops.base64url_decode(p_value text)
returns bytea
language sql
immutable
security definer
set search_path = pg_catalog
as $function$
  select decode(
    translate(p_value, '-_', '+/') || repeat('=', (4 - length(p_value) % 4) % 4),
    'base64'
  )
$function$;

create function ops.sign_token(p_payload text)
returns text
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select ops.base64url_encode(convert_to(p_payload, 'UTF8')) || '.' ||
         ops.base64url_encode(public.hmac(convert_to(p_payload, 'UTF8'), k.secret, 'sha256'))
  from ops.token_keys k
  where k.key_id = 'lab-v1' and k.active
$function$;

create function ops.verify_token(p_token text, p_kind text)
returns text[]
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  v_token_parts text[];
  v_parts text[];
  v_payload text;
  v_signature text;
  v_expected text;
begin
  v_token_parts := string_to_array(p_token, '.');
  if coalesce(array_length(v_token_parts, 1), 0) <> 2 then
    perform ops.raise_resnapshot('INVALID_TOKEN');
  end if;
  begin
    v_payload := convert_from(ops.base64url_decode(v_token_parts[1]), 'UTF8');
  exception when others then
    perform ops.raise_resnapshot('INVALID_TOKEN_ENCODING');
  end;
  v_parts := string_to_array(v_payload, '|');
  if coalesce(array_length(v_parts, 1), 0) < 2 or v_parts[1] <> p_kind then
    perform ops.raise_resnapshot('INVALID_TOKEN_KIND');
  end if;
  v_signature := v_token_parts[2];
  v_expected := split_part(ops.sign_token(v_payload), '.', 2);
  if v_signature is null or v_signature <> v_expected then
    perform ops.raise_resnapshot('INVALID_SIGNATURE');
  end if;
  return v_parts;
end
$function$;

create function ops.mint_checkpoint(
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
  select ops.sign_token(concat_ws('|', 'cp', p_authority_id, p_actor_id, p_scope_hash, p_revision, 'ops-v1'))
$function$;

create function ops.current_access(
  p_authority_id uuid,
  p_actor_id uuid,
  p_permission text
)
returns ops.actor_access
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_access ops.actor_access;
begin
  select * into v_access
  from ops.actor_access
  where authority_id = p_authority_id and actor_id = p_actor_id
  for share;

  if not found or not v_access.active
    or (p_permission = 'read' and not v_access.can_read)
    or (p_permission = 'command' and not v_access.can_command) then
    raise exception using errcode = 'P0001', message = 'PERMISSION_DENIED';
  end if;
  return v_access;
end
$function$;

create function ops.submit_visit(
  p_authority_id uuid,
  p_actor_id uuid,
  p_operation_id uuid,
  p_request_hash text,
  p_visit_id uuid,
  p_subject_id uuid,
  p_subject_kind text,
  p_display_name text,
  p_subject_expected_revision bigint,
  p_technology_status text,
  p_receptivity text,
  p_location_status text,
  p_latitude numeric,
  p_longitude numeric,
  p_mission_id uuid,
  p_target_id uuid,
  p_mission_expected_revision bigint,
  p_target_expected_revision bigint,
  p_hold_ms integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_access ops.actor_access;
  v_receipt ops.operation_receipts;
  v_subject ops.subjects;
  v_mission ops.missions;
  v_target ops.targets;
  v_revision bigint;
  v_response jsonb;
  v_activity_id uuid := public.gen_random_uuid();
  v_is_discovery boolean := p_subject_expected_revision is null;
  v_change_count integer;
begin
  if p_request_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'P0001', message = 'INVALID_REQUEST_HASH';
  end if;
  if p_hold_ms < 0 or p_hold_ms > 5000 then
    raise exception using errcode = 'P0001', message = 'INVALID_TEST_HOLD';
  end if;
  if p_location_status = 'captured' and (p_latitude is null or p_longitude is null) then
    raise exception using errcode = 'P0001', message = 'LOCATION_REQUIRED';
  end if;
  if p_location_status <> 'captured' and (p_latitude is not null or p_longitude is not null) then
    raise exception using errcode = 'P0001', message = 'LOCATION_FORBIDDEN';
  end if;

  select current_revision into v_revision
  from ops.sync_authority_state
  where authority_id = p_authority_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'AUTHORITY_NOT_FOUND';
  end if;

  -- Current authorization is resolved before any receipt can be disclosed.
  v_access := ops.current_access(p_authority_id, p_actor_id, 'command');

  -- Mandatory receipt re-read occurs under the authority lock and before mutable
  -- aggregate preconditions.
  select * into v_receipt
  from ops.operation_receipts
  where actor_id = p_actor_id and operation_id = p_operation_id;

  if found then
    if v_receipt.authority_id <> p_authority_id then
      raise exception using errcode = 'P0001', message = 'OBJECT_SCOPE_DENIED';
    end if;
    if v_receipt.scope_hash <> v_access.scope_hash then
      perform ops.raise_resnapshot('SCOPE_CHANGED_BEFORE_RECEIPT_REPLAY');
    end if;
    if v_receipt.request_hash <> p_request_hash then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_CONFLICT';
    end if;
    return v_receipt.response;
  end if;

  if p_hold_ms > 0 then
    perform pg_sleep(p_hold_ms::numeric / 1000);
  end if;

  if v_is_discovery then
    if p_subject_kind <> 'provisional_discovery' then
      raise exception using errcode = 'P0001', message = 'DISCOVERY_KIND_REQUIRED';
    end if;
    if exists (
      select 1 from ops.subjects where authority_id = p_authority_id and subject_id = p_subject_id
    ) then
      raise exception using errcode = 'P0001', message = 'STATE_CONFLICT';
    end if;
  else
    select * into v_subject
    from ops.subjects
    where authority_id = p_authority_id and subject_id = p_subject_id and deleted_at is null
    for update;
    if not found then
      raise exception using errcode = 'P0001', message = 'SUBJECT_NOT_FOUND';
    end if;
    if v_subject.revision <> p_subject_expected_revision then
      raise exception using errcode = 'P0001', message = 'REVISION_CONFLICT subject';
    end if;
  end if;

  if (p_mission_id is null) <> (p_target_id is null) then
    raise exception using errcode = 'P0001', message = 'TARGET_COMPLETION_INCOMPLETE';
  end if;

  if p_target_id is not null then
    if p_mission_expected_revision is null or p_target_expected_revision is null then
      raise exception using errcode = 'P0001', message = 'TARGET_COMPLETION_REVISIONS_REQUIRED';
    end if;
    select * into v_mission
    from ops.missions
    where authority_id = p_authority_id and mission_id = p_mission_id
    for update;
    if not found or v_mission.revision <> p_mission_expected_revision then
      raise exception using errcode = 'P0001', message = 'REVISION_CONFLICT mission';
    end if;
    select * into v_target
    from ops.targets
    where authority_id = p_authority_id and target_id = p_target_id
    for update;
    if not found or v_target.revision <> p_target_expected_revision then
      raise exception using errcode = 'P0001', message = 'REVISION_CONFLICT target';
    end if;
    if v_target.mission_id <> p_mission_id or v_target.subject_id <> p_subject_id then
      raise exception using errcode = 'P0001', message = 'TARGET_LINK_MISMATCH';
    end if;
  end if;

  if v_revision = 9223372036854775807 then
    raise exception using errcode = 'P0001', message = 'REVISION_EXHAUSTED';
  end if;
  v_revision := v_revision + 1;

  if v_is_discovery then
    insert into ops.subjects(
      authority_id, subject_id, subject_kind, display_name,
      technology_status, receptivity, revision
    ) values (
      p_authority_id, p_subject_id, p_subject_kind, p_display_name,
      p_technology_status, p_receptivity, 1
    ) returning * into v_subject;
  else
    update ops.subjects
    set technology_status = p_technology_status,
        receptivity = p_receptivity,
        revision = revision + 1
    where authority_id = p_authority_id and subject_id = p_subject_id
    returning * into v_subject;
  end if;

  insert into ops.visits(
    authority_id, visit_id, subject_id, mission_id, captured_at,
    technology_status, receptivity, location_status, latitude, longitude,
    authority_revision
  ) values (
    p_authority_id, p_visit_id, p_subject_id, p_mission_id, clock_timestamp(),
    p_technology_status, p_receptivity, p_location_status, p_latitude, p_longitude,
    v_revision
  );

  if p_target_id is not null then
    update ops.targets
    set status = 'completed', revision = revision + 1, completed_at = clock_timestamp()
    where authority_id = p_authority_id and target_id = p_target_id
    returning * into v_target;

    update ops.missions
    set revision = revision + 1
    where authority_id = p_authority_id and mission_id = p_mission_id
    returning * into v_mission;
  end if;

  insert into ops.activities(
    authority_id, activity_id, activity_type, subject_id, mission_id,
    target_id, occurred_at, authority_revision
  ) values (
    p_authority_id, v_activity_id,
    case when p_target_id is not null then 'target_completed'
         when v_is_discovery then 'discovery_recorded'
         else 'visit_recorded' end,
    p_subject_id, p_mission_id, p_target_id, clock_timestamp(), v_revision
  );

  insert into ops.sync_changes(
    authority_id, revision, ordinal, entity_type, entity_id,
    entity_revision, change_type, data, operation_id
  ) values
  (
    p_authority_id, v_revision, 0,
    case when v_subject.subject_kind = 'lead' then 'lead' else 'provisionalDiscovery' end,
    p_subject_id, v_subject.revision, 'upsert',
    jsonb_build_object(
      'entityRevision', v_subject.revision::text,
      'subjectKind', v_subject.subject_kind,
      'displayName', v_subject.display_name,
      'technologyStatus', v_subject.technology_status,
      'receptivity', v_subject.receptivity,
      'commercialStage', v_subject.commercial_stage
    ),
    p_operation_id
  ),
  (
    p_authority_id, v_revision, 1, 'visit', p_visit_id, 1, 'upsert',
    jsonb_build_object(
      'entityRevision', '1',
      'subjectId', p_subject_id,
      'missionId', p_mission_id,
      'technologyStatus', p_technology_status,
      'receptivity', p_receptivity,
      'locationStatus', p_location_status,
      'latitude', p_latitude,
      'longitude', p_longitude
    ),
    p_operation_id
  );

  if p_target_id is not null then
    insert into ops.sync_changes(
      authority_id, revision, ordinal, entity_type, entity_id,
      entity_revision, change_type, data, operation_id
    ) values
    (
      p_authority_id, v_revision, 2, 'target', p_target_id, v_target.revision, 'upsert',
      jsonb_build_object('entityRevision', v_target.revision::text, 'status', v_target.status),
      p_operation_id
    ),
    (
      p_authority_id, v_revision, 3, 'mission', p_mission_id, v_mission.revision, 'upsert',
      jsonb_build_object('entityRevision', v_mission.revision::text, 'status', v_mission.status),
      p_operation_id
    ),
    (
      p_authority_id, v_revision, 4, 'activity', v_activity_id, 1, 'upsert',
      jsonb_build_object('entityRevision', '1', 'activityType', 'target_completed'),
      p_operation_id
    );
    v_change_count := 5;
  else
    insert into ops.sync_changes(
      authority_id, revision, ordinal, entity_type, entity_id,
      entity_revision, change_type, data, operation_id
    ) values (
      p_authority_id, v_revision, 2, 'activity', v_activity_id, 1, 'upsert',
      jsonb_build_object(
        'entityRevision', '1',
        'activityType', case when v_is_discovery then 'discovery_recorded' else 'visit_recorded' end
      ),
      p_operation_id
    );
    v_change_count := 3;
  end if;

  v_response := jsonb_build_object(
    'operationId', p_operation_id,
    'status', 'committed',
    'revision', v_revision::text,
    'subjectRevision', v_subject.revision::text,
    'changeCount', v_change_count,
    'targetCompleted', p_target_id is not null
  );

  insert into ops.operation_receipts(
    actor_id, operation_id, authority_id, request_hash, command_type,
    scope_hash, revision, response
  ) values (
    p_actor_id, p_operation_id, p_authority_id, p_request_hash,
    case when v_is_discovery then 'record_discovery_visit' else 'record_visit' end,
    v_access.scope_hash, v_revision, v_response
  );

  update ops.sync_authority_state
  set current_revision = v_revision, updated_at = clock_timestamp()
  where authority_id = p_authority_id;

  return v_response;
end
$function$;

create function ops.delete_subject(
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
  v_access ops.actor_access;
  v_receipt ops.operation_receipts;
  v_subject ops.subjects;
  v_revision bigint;
  v_response jsonb;
begin
  select current_revision into v_revision
  from ops.sync_authority_state
  where authority_id = p_authority_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'AUTHORITY_NOT_FOUND';
  end if;
  v_access := ops.current_access(p_authority_id, p_actor_id, 'command');
  select * into v_receipt
  from ops.operation_receipts
  where actor_id = p_actor_id and operation_id = p_operation_id;
  if found then
    if v_receipt.scope_hash <> v_access.scope_hash then
      perform ops.raise_resnapshot('SCOPE_CHANGED_BEFORE_RECEIPT_REPLAY');
    end if;
    if v_receipt.request_hash <> p_request_hash then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_CONFLICT';
    end if;
    return v_receipt.response;
  end if;

  select * into v_subject
  from ops.subjects
  where authority_id = p_authority_id and subject_id = p_subject_id and deleted_at is null
  for update;
  if not found or v_subject.revision <> p_subject_expected_revision then
    raise exception using errcode = 'P0001', message = 'REVISION_CONFLICT subject';
  end if;
  if exists (
    select 1 from ops.visits where authority_id = p_authority_id and subject_id = p_subject_id
  ) then
    raise exception using errcode = 'P0001', message = 'STATE_CONFLICT subject_has_visits';
  end if;
  if v_revision = 9223372036854775807 then
    raise exception using errcode = 'P0001', message = 'REVISION_EXHAUSTED';
  end if;
  v_revision := v_revision + 1;

  update ops.subjects
  set revision = revision + 1, deleted_at = clock_timestamp()
  where authority_id = p_authority_id and subject_id = p_subject_id
  returning * into v_subject;

  insert into ops.sync_changes(
    authority_id, revision, ordinal, entity_type, entity_id,
    entity_revision, change_type, data, operation_id
  ) values (
    p_authority_id, v_revision, 0,
    case when v_subject.subject_kind = 'lead' then 'lead' else 'provisionalDiscovery' end,
    p_subject_id, v_subject.revision, 'delete', null, p_operation_id
  );

  v_response := jsonb_build_object(
    'operationId', p_operation_id,
    'status', 'committed',
    'revision', v_revision::text,
    'subjectRevision', v_subject.revision::text,
    'changeCount', 1
  );
  insert into ops.operation_receipts(
    actor_id, operation_id, authority_id, request_hash, command_type,
    scope_hash, revision, response
  ) values (
    p_actor_id, p_operation_id, p_authority_id, p_request_hash,
    'delete_subject_lab', v_access.scope_hash, v_revision, v_response
  );
  update ops.sync_authority_state
  set current_revision = v_revision, updated_at = clock_timestamp()
  where authority_id = p_authority_id;
  return v_response;
end
$function$;

create function ops.create_snapshot(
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
  select current_revision into v_hwm
  from ops.sync_authority_state
  where authority_id = p_authority_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'AUTHORITY_NOT_FOUND';
  end if;
  v_access := ops.current_access(p_authority_id, p_actor_id, 'read');
  if p_hold_ms > 0 then
    perform pg_sleep(p_hold_ms::numeric / 1000);
  end if;

  insert into ops.sync_snapshots(
    snapshot_id, authority_id, actor_id, scope_hash, high_water_revision
  ) values (
    v_snapshot_id, p_authority_id, p_actor_id, v_access.scope_hash, v_hwm
  );

  insert into ops.sync_snapshot_items(
    snapshot_id, item_ordinal, entity_type, entity_id, entity_revision, data
  )
  select v_snapshot_id,
         row_number() over (order by source.entity_type, source.entity_id) - 1,
         source.entity_type,
         source.entity_id,
         source.entity_revision,
         source.data
  from (
    select case when s.subject_kind = 'lead' then 'lead' else 'provisionalDiscovery' end as entity_type,
           s.subject_id as entity_id,
           s.revision as entity_revision,
           jsonb_build_object(
             'entityRevision', s.revision::text,
             'subjectKind', s.subject_kind,
             'displayName', s.display_name,
             'technologyStatus', s.technology_status,
             'receptivity', s.receptivity,
             'commercialStage', s.commercial_stage
           ) as data
    from ops.subjects s
    where s.authority_id = p_authority_id and s.deleted_at is null
    union all
    select 'mission', m.mission_id, m.revision,
           jsonb_build_object('entityRevision', m.revision::text, 'title', m.title, 'status', m.status)
    from ops.missions m where m.authority_id = p_authority_id
    union all
    select 'target', t.target_id, t.revision,
           jsonb_build_object(
             'entityRevision', t.revision::text,
             'missionId', t.mission_id,
             'subjectId', t.subject_id,
             'status', t.status
           )
    from ops.targets t where t.authority_id = p_authority_id
  ) source;

  get diagnostics v_count = row_count;
  return jsonb_build_object(
    'snapshotId', v_snapshot_id,
    'highWaterRevision', v_hwm::text,
    'scopeHash', v_access.scope_hash,
    'itemCount', v_count::text
  );
end
$function$;

create function ops.read_snapshot_page(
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
  if v_snapshot.scope_hash <> v_access.scope_hash then
    perform ops.raise_resnapshot('SCOPE_CHANGED');
  end if;

  if p_cursor is not null then
    v_parts := ops.verify_token(p_cursor, 'sp');
    if array_length(v_parts, 1) <> 7
      or v_parts[2]::uuid <> p_authority_id
      or v_parts[3]::uuid <> p_actor_id
      or v_parts[4] <> v_access.scope_hash
      or v_parts[5]::uuid <> p_snapshot_id
      or v_parts[7] <> 'ops-v1' then
      perform ops.raise_resnapshot('SNAPSHOT_CURSOR_MISMATCH');
    end if;
    v_after := v_parts[6]::bigint;
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'entityType', page.entity_type,
             'entityId', page.entity_id,
             'entityRevision', page.entity_revision::text,
             'data', page.data
           ) order by page.item_ordinal
         ), '[]'::jsonb),
         max(page.item_ordinal)
  into v_items, v_last
  from (
    select * from ops.sync_snapshot_items
    where snapshot_id = p_snapshot_id and item_ordinal > v_after
    order by item_ordinal
    limit p_limit
  ) page;

  v_last := coalesce(v_last, v_after);
  select exists(
    select 1 from ops.sync_snapshot_items
    where snapshot_id = p_snapshot_id and item_ordinal > v_last
  ) into v_has_more;

  if v_has_more then
    v_next := ops.sign_token(concat_ws('|', 'sp', p_authority_id, p_actor_id, v_access.scope_hash, p_snapshot_id, v_last, 'ops-v1'));
  else
    v_checkpoint := ops.mint_checkpoint(p_authority_id, p_actor_id, v_access.scope_hash, v_snapshot.high_water_revision);
  end if;

  return jsonb_build_object(
    'snapshotId', p_snapshot_id,
    'highWaterRevision', v_snapshot.high_water_revision::text,
    'items', v_items,
    'hasMore', v_has_more,
    'nextCursor', v_next,
    'checkpoint', v_checkpoint
  );
end
$function$;

create function ops.read_changes(
  p_authority_id uuid,
  p_actor_id uuid,
  p_checkpoint text,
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
  v_cp text[];
  v_cursor text[];
  v_after bigint;
  v_through bigint;
  v_cutoff bigint;
  v_items jsonb;
  v_has_more boolean;
  v_new_checkpoint text;
  v_next text;
  v_checkpoint_digest text;
begin
  if p_limit < 1 or p_limit > 200 then
    raise exception using errcode = 'P0001', message = 'INVALID_PAGE_LIMIT';
  end if;
  v_access := ops.current_access(p_authority_id, p_actor_id, 'read');
  v_cp := ops.verify_token(p_checkpoint, 'cp');
  if array_length(v_cp, 1) <> 6
    or v_cp[2]::uuid <> p_authority_id
    or v_cp[3]::uuid <> p_actor_id
    or v_cp[4] <> v_access.scope_hash
    or v_cp[6] <> 'ops-v1' then
    perform ops.raise_resnapshot('CHECKPOINT_SCOPE_OR_VERSION_MISMATCH');
  end if;
  v_after := v_cp[5]::bigint;
  v_checkpoint_digest := encode(public.digest(convert_to(p_checkpoint, 'UTF8'), 'sha256'), 'hex');

  if p_cursor is null then
    select current_revision into v_through
    from ops.sync_authority_state
    where authority_id = p_authority_id;
  else
    v_cursor := ops.verify_token(p_cursor, 'ch');
    if array_length(v_cursor, 1) <> 8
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

  select bounded.revision into v_cutoff
  from (
    select grouped.revision,
           sum(grouped.change_count) over (order by grouped.revision) as running_count
    from (
      select revision, count(*) as change_count
      from ops.sync_changes
      where authority_id = p_authority_id and revision > v_after and revision <= v_through
      group by revision
    ) grouped
  ) bounded
  where bounded.running_count >= p_limit
  order by bounded.revision
  limit 1;

  if v_cutoff is null then
    select max(revision) into v_cutoff
    from ops.sync_changes
    where authority_id = p_authority_id and revision > v_after and revision <= v_through;
  end if;
  v_cutoff := coalesce(v_cutoff, v_through);

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'revision', c.revision::text,
      'ordinal', c.ordinal,
      'entityType', c.entity_type,
      'entityId', c.entity_id,
      'entityRevision', c.entity_revision::text,
      'changeType', c.change_type,
      'data', c.data
    ) order by c.revision, c.ordinal
  ), '[]'::jsonb)
  into v_items
  from ops.sync_changes c
  where c.authority_id = p_authority_id
    and c.revision > v_after
    and c.revision <= v_cutoff;

  select exists(
    select 1 from ops.sync_changes
    where authority_id = p_authority_id and revision > v_cutoff and revision <= v_through
  ) into v_has_more;

  v_new_checkpoint := ops.mint_checkpoint(p_authority_id, p_actor_id, v_access.scope_hash, v_cutoff);
  if v_has_more then
    v_next := ops.sign_token(concat_ws(
      '|', 'ch', p_authority_id, p_actor_id, v_access.scope_hash,
      encode(public.digest(convert_to(v_new_checkpoint, 'UTF8'), 'sha256'), 'hex'),
      v_through, v_cutoff, 'ops-v1'
    ));
  end if;

  return jsonb_build_object(
    'throughRevision', v_through::text,
    'pageEndRevision', v_cutoff::text,
    'changes', v_items,
    'hasMore', v_has_more,
    'nextCursor', v_next,
    'checkpoint', v_new_checkpoint
  );
end
$function$;

create function ops.purge_expired_changes(p_now timestamptz)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_count bigint;
begin
  delete from ops.sync_changes
  where committed_at < p_now - interval '45 days';
  get diagnostics v_count = row_count;
  return v_count;
end
$function$;

reset role;

revoke all on all tables in schema ops from public, ops_lab_api, ops_lab_migrator;
revoke all on all sequences in schema ops from public, ops_lab_api, ops_lab_migrator;
revoke all on all functions in schema ops from public, ops_lab_api, ops_lab_migrator;

grant usage on schema ops to ops_lab_api, ops_lab_migrator;
grant execute on function ops.submit_visit(uuid, uuid, uuid, text, uuid, uuid, text, text, bigint, text, text, text, numeric, numeric, uuid, uuid, bigint, bigint, integer) to ops_lab_api;
grant execute on function ops.delete_subject(uuid, uuid, uuid, text, uuid, bigint) to ops_lab_api;
grant execute on function ops.create_snapshot(uuid, uuid, integer) to ops_lab_api;
grant execute on function ops.read_snapshot_page(uuid, uuid, uuid, text, integer) to ops_lab_api;
grant execute on function ops.read_changes(uuid, uuid, text, text, integer) to ops_lab_api;

grant ops_lab_owner to ops_lab_migrator;

alter default privileges for role ops_lab_owner in schema ops revoke all on tables from public;
alter default privileges for role ops_lab_owner in schema ops revoke all on functions from public;
