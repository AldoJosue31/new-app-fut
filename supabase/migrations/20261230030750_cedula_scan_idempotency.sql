create table app_private.cedula_scan_requests (
  actor_id uuid not null,
  scan_id uuid not null,
  fingerprint text not null,
  started_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '15 minutes'),
  result_status integer check (result_status between 200 and 599),
  result_body jsonb,
  primary key (actor_id, scan_id),
  check ((result_status is null) = (result_body is null))
);

alter table app_private.cedula_scan_requests enable row level security;
revoke all on app_private.cedula_scan_requests from public, anon, authenticated;
create policy cedula_scan_requests_no_direct_access
  on app_private.cedula_scan_requests
  as restrictive
  for all
  to public
  using (false)
  with check (false);
create index cedula_scan_requests_expires_at_idx on app_private.cedula_scan_requests (expires_at);

create function app_private.can_scan_cedula(p_match_id bigint default null)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament_id bigint;
  v_league_id bigint;
  v_team1_id bigint;
  v_team2_id bigint;
begin
  if v_actor is null or not app_private.is_active_user() then
    return false;
  end if;

  if p_match_id is not null then
    if p_match_id <= 0 then
      return false;
    end if;
    select j.tournament_id, d.league_id, m.team1_id, m.team2_id
      into v_tournament_id, v_league_id, v_team1_id, v_team2_id
      from public.matches m
      join public.jornadas j on j.id = m.jornada_id
      join public.tournaments t on t.id = j.tournament_id
      join public.divisions d on d.id = t.division_id
     where m.id = p_match_id;
    if not found then
      return false;
    end if;
    if app_private.is_league_admin(v_league_id) then
      return true;
    end if;
    return result_approval.is_enabled(v_tournament_id)
      and (app_private.is_team_delegate(v_team1_id) or app_private.is_team_delegate(v_team2_id));
  end if;

  return exists (
    select 1 from public.profiles p
    where p.id = v_actor and p.role = 'admin'
  ) or exists (
    select 1 from public.league_admins la
    where la.user_id = v_actor
  ) or exists (
    select 1 from public.leagues l
    where l.owner_id = v_actor
  );
end;
$$;

create function app_private.read_cedula_scan(p_scan_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_row app_private.cedula_scan_requests%rowtype;
begin
  if v_actor is null or not app_private.is_active_user() then
    raise exception 'An active authenticated user is required.' using errcode = '42501';
  end if;

  select * into v_row from app_private.cedula_scan_requests
  where actor_id = v_actor and scan_id = p_scan_id;
  if not found or v_row.expires_at <= clock_timestamp() then
    return jsonb_build_object('state', 'missing');
  elsif v_row.result_status is not null then
    return jsonb_build_object('state', 'finished', 'status', v_row.result_status, 'body', v_row.result_body);
  elsif v_row.started_at <= clock_timestamp() - interval '150 seconds' then
    return jsonb_build_object('state', 'expired');
  end if;
  return jsonb_build_object('state', 'pending');
end;
$$;

create function app_private.claim_cedula_scan(
  p_scan_id uuid,
  p_fingerprint text,
  p_match_id bigint default null,
  p_persist boolean default true
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_row app_private.cedula_scan_requests%rowtype;
  v_quota record;
begin
  if v_actor is null or not app_private.is_active_user() then
    raise exception 'An active authenticated user is required.' using errcode = '42501';
  end if;
  if p_scan_id is null or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid scan identity.' using errcode = '22023';
  end if;
  if not app_private.can_scan_cedula(p_match_id) then
    return jsonb_build_object('state', 'forbidden');
  end if;

  delete from app_private.cedula_scan_requests
  where ctid in (
    select ctid
    from app_private.cedula_scan_requests
    where expires_at <= clock_timestamp()
    limit 32
  );

  if not coalesce(p_persist, true) then
    select * into v_quota from app_private.consume_edge_rate_limit('procesar-cedula');
    if not v_quota.allowed then
      return jsonb_build_object('state', 'rate_limited', 'retryAfterSeconds', v_quota.retry_after_seconds);
    end if;
    return jsonb_build_object('state', 'claimed');
  end if;

  insert into app_private.cedula_scan_requests (actor_id, scan_id, fingerprint)
  values (v_actor, p_scan_id, p_fingerprint)
  on conflict (actor_id, scan_id) do nothing;

  if not found then
    select * into v_row from app_private.cedula_scan_requests
    where actor_id = v_actor and scan_id = p_scan_id
    for update;

    if v_row.expires_at <= clock_timestamp() then
      select * into v_quota from app_private.consume_edge_rate_limit('procesar-cedula');
      if not v_quota.allowed then
        delete from app_private.cedula_scan_requests where actor_id = v_actor and scan_id = p_scan_id;
        return jsonb_build_object('state', 'rate_limited', 'retryAfterSeconds', v_quota.retry_after_seconds);
      end if;
      update app_private.cedula_scan_requests
      set fingerprint = p_fingerprint,
          started_at = clock_timestamp(),
          expires_at = clock_timestamp() + interval '15 minutes',
          result_status = null,
          result_body = null
      where actor_id = v_actor and scan_id = p_scan_id;
      return jsonb_build_object('state', 'claimed');
    end if;

    if v_row.fingerprint is distinct from p_fingerprint then
      return jsonb_build_object('state', 'conflict');
    end if;

    if v_row.result_status >= 500
       or (v_row.result_status is null and v_row.started_at <= clock_timestamp() - interval '150 seconds') then
      update app_private.cedula_scan_requests
      set started_at = clock_timestamp(),
          expires_at = clock_timestamp() + interval '15 minutes',
          result_status = null,
          result_body = null
      where actor_id = v_actor and scan_id = p_scan_id;
      return jsonb_build_object('state', 'claimed');
    end if;

    return app_private.read_cedula_scan(p_scan_id);
  end if;

  select * into v_quota from app_private.consume_edge_rate_limit('procesar-cedula');
  if not v_quota.allowed then
    delete from app_private.cedula_scan_requests where actor_id = v_actor and scan_id = p_scan_id;
    return jsonb_build_object('state', 'rate_limited', 'retryAfterSeconds', v_quota.retry_after_seconds);
  end if;
  return jsonb_build_object('state', 'claimed');
end;
$$;

create function public.read_cedula_scan(p_scan_id uuid)
returns jsonb language sql set search_path = ''
as $$ select app_private.read_cedula_scan(p_scan_id); $$;

create function public.claim_cedula_scan(
  p_scan_id uuid,
  p_fingerprint text,
  p_match_id bigint default null,
  p_persist boolean default true
)
returns jsonb language sql set search_path = ''
as $$ select app_private.claim_cedula_scan(p_scan_id, p_fingerprint, p_match_id, p_persist); $$;

create function public.finish_cedula_scan(p_actor_id uuid, p_scan_id uuid, p_fingerprint text, p_status integer, p_body jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if p_status is null or p_status not between 200 and 599
     or p_body is null or pg_catalog.pg_column_size(p_body) > 131072 then
    raise exception 'Invalid scan result payload.' using errcode = '22023';
  end if;

  update app_private.cedula_scan_requests
  set result_status = p_status, result_body = p_body
  where actor_id = p_actor_id and scan_id = p_scan_id and fingerprint = p_fingerprint
    and result_status is null and expires_at > clock_timestamp();
  return found;
end;
$$;

revoke all on function app_private.can_scan_cedula(bigint),
  app_private.read_cedula_scan(uuid), app_private.claim_cedula_scan(uuid, text, bigint, boolean),
  public.read_cedula_scan(uuid), public.claim_cedula_scan(uuid, text, bigint, boolean),
  public.finish_cedula_scan(uuid, uuid, text, integer, jsonb) from public, anon, authenticated;
grant execute on function app_private.can_scan_cedula(bigint),
  app_private.read_cedula_scan(uuid), app_private.claim_cedula_scan(uuid, text, bigint, boolean),
  public.read_cedula_scan(uuid), public.claim_cedula_scan(uuid, text, bigint, boolean) to authenticated;
grant execute on function public.finish_cedula_scan(uuid, uuid, text, integer, jsonb) to service_role;

do $$
declare
  v_job_id bigint;
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    execute $sql$select jobid from cron.job where jobname = 'purge-expired-cedula-scans' limit 1$sql$
      into v_job_id;
    if v_job_id is not null then
      execute 'select cron.unschedule($1)' using v_job_id;
    end if;
    execute $sql$
      select cron.schedule(
        'purge-expired-cedula-scans',
        '*/5 * * * *',
        $job$delete from app_private.cedula_scan_requests where expires_at <= clock_timestamp()$job$
      )
    $sql$;
  end if;
end;
$$;
