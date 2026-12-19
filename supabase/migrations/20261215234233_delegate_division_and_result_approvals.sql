begin;

create extension if not exists pgcrypto with schema extensions;
create schema result_approval;
revoke all on schema result_approval from public, anon, authenticated, service_role;
grant usage on schema result_approval to authenticated;

create table result_approval.enabled_tournaments (
  tournament_id bigint primary key references public.tournaments(id) on delete cascade
);

create table result_approval.proposals (
  id uuid primary key default gen_random_uuid(),
  match_id bigint not null references public.matches(id) on delete cascade,
  base_revision bigint not null,
  team1_id bigint not null,
  team2_id bigint not null,
  referee_id bigint not null,
  proposer_id uuid not null,
  proposer_team_id bigint not null,
  updates jsonb not null,
  events jsonb,
  note text check (char_length(note) <= 500),
  status text not null default 'pending'
    check (status in ('pending', 'disputed', 'approved', 'rejected', 'superseded')),
  rival_id uuid,
  rival_decision text check (rival_decision in ('confirm', 'dispute')),
  rival_note text check (char_length(rival_note) <= 500),
  referee_entered_by uuid,
  referee_decision text check (referee_decision in ('confirm', 'dispute')),
  resolved_by uuid,
  resolved_note text check (char_length(resolved_note) <= 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create unique index one_open_result_proposal
  on result_approval.proposals(match_id) where status in ('pending', 'disputed');
create index result_proposals_by_match on result_approval.proposals(match_id, created_at desc, id);

-- Store opaque actor IDs for the audit trail without blocking account deletion.
create table result_approval.referee_pins (
  referee_id bigint primary key references public.referees(id) on delete cascade,
  pin_hash text not null
);
create table result_approval.pin_attempts (
  referee_id bigint primary key references result_approval.referee_pins(referee_id) on delete cascade,
  failures integer not null,
  window_started_at timestamptz not null
);

alter table result_approval.enabled_tournaments enable row level security;
alter table result_approval.proposals enable row level security;
alter table result_approval.referee_pins enable row level security;
alter table result_approval.pin_attempts enable row level security;
revoke all on all tables in schema result_approval from public, anon, authenticated, service_role;

-- Keep the installed implementations for the wrappers and for rollback.
do $$
begin
  execute replace(pg_get_functiondef('public.save_match_result_atomic(bigint,bigint,jsonb,jsonb)'::regprocedure),
    'FUNCTION public.save_match_result_atomic(', 'FUNCTION result_approval.save_match_result_atomic(');
  execute replace(pg_get_functiondef('public.clear_tournament_results_atomic(bigint)'::regprocedure),
    'FUNCTION public.clear_tournament_results_atomic(', 'FUNCTION result_approval.clear_tournament_results_atomic(');
end;
$$;

create function result_approval.is_enabled(p_tournament_id bigint)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from result_approval.enabled_tournaments where tournament_id = p_tournament_id);
$$;

create function result_approval.tournament_lock(p_tournament_id bigint)
returns bigint language sql immutable strict set search_path = '' as $$
  select pg_catalog.hashtextextended('result_approval:' || p_tournament_id::text, 0);
$$;

-- Called only by the database operator once both clients are ready.
create function result_approval.set_enabled(p_tournament_id bigint, p_enabled boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if p_tournament_id is null or p_enabled is null
    or not exists (select 1 from public.tournaments where id = p_tournament_id) then
    raise exception 'RESULT_INVALID_TOURNAMENT';
  end if;
  perform pg_advisory_xact_lock(result_approval.tournament_lock(p_tournament_id));
  if p_enabled then
    insert into result_approval.enabled_tournaments values (p_tournament_id) on conflict do nothing;
  else
    delete from result_approval.enabled_tournaments where tournament_id = p_tournament_id;
    update result_approval.proposals p
    set status = 'superseded', resolved_at = now()
    from public.matches m join public.jornadas j on j.id = m.jornada_id
    where p.match_id = m.id and j.tournament_id = p_tournament_id and p.status in ('pending', 'disputed');
  end if;
end;
$$;

create or replace function public.save_match_result_atomic(
  p_match_id bigint, p_expected_revision bigint, p_updates jsonb, p_events jsonb default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tournament_id bigint;
  v_league_id bigint;
begin
  if not app_private.is_active_user() then
    raise exception 'RESULT_FORBIDDEN';
  end if;
  select j.tournament_id, d.league_id into v_tournament_id, v_league_id from public.matches m
  join public.jornadas j on j.id = m.jornada_id
  join public.tournaments t on t.id = j.tournament_id join public.divisions d on d.id = t.division_id
  where m.id = p_match_id;
  if found then
    perform pg_advisory_xact_lock_shared(result_approval.tournament_lock(v_tournament_id));
    if result_approval.is_enabled(v_tournament_id) then
      perform result_approval.require_manager(v_league_id);
      raise exception 'RESULT_APPROVAL_REQUIRED';
    end if;
  end if;
  return result_approval.save_match_result_atomic(p_match_id, p_expected_revision, p_updates, p_events);
end;
$$;

create or replace function public.clear_tournament_results_atomic(p_tournament_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_league_id bigint;
begin
  if not app_private.is_active_user() then
    raise exception 'RESULT_FORBIDDEN';
  end if;
  if p_tournament_id is not null then
    perform pg_advisory_xact_lock_shared(result_approval.tournament_lock(p_tournament_id));
    if result_approval.is_enabled(p_tournament_id) then
      select d.league_id into v_league_id from public.tournaments t
      join public.divisions d on d.id = t.division_id where t.id = p_tournament_id;
      perform result_approval.require_manager(v_league_id);
      raise exception 'RESULT_APPROVAL_REQUIRED';
    end if;
  end if;
  return result_approval.clear_tournament_results_atomic(p_tournament_id);
end;
$$;

create function result_approval.require_manager(p_league_id bigint)
returns void language plpgsql set search_path = '' as $$
begin
  if not app_private.is_active_user() then
    raise exception 'RESULT_FORBIDDEN';
  end if;
  perform 1 from public.league_admins
  where league_id = p_league_id and user_id = auth.uid()
  for share;
  if not found then
    raise exception 'RESULT_FORBIDDEN';
  end if;
end;
$$;

create function result_approval.can_view_division(p_division_id bigint, p_league_id bigint)
returns boolean language sql stable set search_path = '' as $$
  select app_private.is_league_admin(p_league_id)
    or (app_private.is_active_user() and exists (
      select 1 from public.team_delegates td join public.teams t on t.id = td.team_id
      join public.profiles p on p.id = td.delegate_profile_id
      where t.division_id = p_division_id and td.delegate_profile_id = auth.uid() and p.role = 'delegate'
    ));
$$;

create function result_approval.get_division_team_players(p_team_id bigint)
returns table (
  id bigint, team_id bigint, first_name text, last_name text, dorsal integer,
  "position" text, photo_url text, is_active boolean
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.teams t join public.divisions d on d.id = t.division_id
    where t.id = p_team_id and result_approval.can_view_division(d.id, d.league_id)
  ) then
    raise exception 'RESULT_FORBIDDEN';
  end if;
  return query
    select p.id, p.team_id, p.first_name::text, p.last_name::text, p.dorsal,
      p.position::text, p.photo_url::text, coalesce(p.is_active, true)
    from public.players p where p.team_id = p_team_id
    order by coalesce(p.is_active, true) desc, p.dorsal nulls last, p.last_name, p.first_name, p.id;
end;
$$;

create function result_approval.get_division_board(p_tournament_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_division_id bigint;
  v_league_id bigint;
  v_config jsonb;
begin
  select d.id, d.league_id, t.config into v_division_id, v_league_id, v_config
  from public.tournaments t join public.divisions d on d.id = t.division_id
  where t.id = p_tournament_id;
  if not found or not result_approval.can_view_division(v_division_id, v_league_id) then
    raise exception 'RESULT_FORBIDDEN';
  end if;

  return (
    with fixtures as (
      select m.id, m.jornada_id, m.team1_id, m.team2_id, m.goals1, m.goals2, m.puntos1,
        m.puntos2, m.date, m.status, m.referee_id, m.result_revision, m.observations,
        j.name as round_name,
        jsonb_build_object('id', j.id, 'name', j.name, 'status', j.status,
          'tournament_id', j.tournament_id, 'start_date', j.start_date, 'end_date', j.end_date) as jornadas
      from public.matches m join public.jornadas j on j.id = m.jornada_id
      where j.tournament_id = p_tournament_id
    ), teams as (
      select id, division_id, name, color, logo_url, status from public.teams where division_id = v_division_id
    ), league_results as (
      select f.* from fixtures f
      where lower(trim(f.status)) in ('finalizado', 'completado', 'jugado', 'terminado')
        and f.team1_id is not null and f.team2_id is not null and f.goals1 is not null and f.goals2 is not null
        and (
          trim(f.round_name) ~* '^jornada\s+[0-9]+$'
          or exists (
            select 1 from jsonb_array_elements(
              case when jsonb_typeof(v_config->'repositionMatchMappings') = 'array'
                then v_config->'repositionMatchMappings' else '[]'::jsonb end
            ) mapping where mapping->>'matchId' = f.id::text
              and (trim(mapping->>'originalJornadaName') ~* '^jornada\s+[0-9]+$'
                or exists (
                  select 1 from public.jornadas original where original.tournament_id = p_tournament_id
                    and original.id::text = mapping->>'originalJornadaId'
                    and trim(original.name) ~* '^jornada\s+[0-9]+$'
                ))
          )
          or exists (
            select 1 from jsonb_array_elements(
              case when jsonb_typeof(v_config->'repositionMappings') = 'array'
                then v_config->'repositionMappings' else '[]'::jsonb end
            ) mapping
            where (mapping->>'repositionJornadaId' = f.jornada_id::text
                or lower(trim(mapping->>'repositionJornadaName')) = lower(trim(f.round_name)))
              and (trim(mapping->>'originalJornadaName') ~* '^jornada\s+[0-9]+$'
                or exists (
                  select 1 from public.jornadas original where original.tournament_id = p_tournament_id
                    and original.id::text = mapping->>'originalJornadaId'
                    and trim(original.name) ~* '^jornada\s+[0-9]+$'
                ))
          )
        )
    ), sides as (
      select id, team1_id as team_id, goals1 as gf, goals2 as gc, puntos1 as pts, puntos2 as other_pts, observations
      from league_results
      union all
      select id, team2_id, goals2, goals1, puntos2, puntos1, observations from league_results
    ), standings as (
      select t.id as team_id, t.name as team_name, t.logo_url, t.color,
        count(s.id) as pj,
        count(s.id) filter (where s.gf > s.gc) as pg,
        count(s.id) filter (where s.gf = s.gc) as pe,
        count(s.id) filter (where s.gf < s.gc) as pp,
        coalesce(sum(s.gf), 0) as gf, coalesce(sum(s.gc), 0) as gc,
        coalesce(sum(s.gf - s.gc), 0) as dg,
        coalesce(sum(case
          when coalesce(s.observations, '') ~* 'doble\s*w\.?o\.?|ambos\s+pierden\s+por\s+default' then 0
          when coalesce(s.pts, 0) <> 0 or coalesce(s.other_pts, 0) <> 0 then coalesce(s.pts, 0)
          when s.gf > s.gc then coalesce((v_config->>'winPoints')::integer, 3)
          when s.gf < s.gc then coalesce((v_config->>'lossPoints')::integer, 0)
          when s.gf = s.gc then coalesce((v_config->>'drawPoints')::integer, 1)
          else 0 end), 0) as pts
      from teams t left join sides s on s.team_id = t.id
      group by t.id, t.name, t.logo_url, t.color
    ), scorers as (
      select player_id, first_name, last_name, dorsal, photo_url, team_id, team_name, goals
      from public.view_goleadores where tournament_id = p_tournament_id
      order by goals desc, first_name, last_name, player_id limit 50
    )
    select jsonb_build_object(
      'tournament_id', p_tournament_id, 'division_id', v_division_id,
      'approval_enabled', result_approval.is_enabled(p_tournament_id),
      'matches', coalesce((select jsonb_agg(to_jsonb(f) - 'observations' - 'round_name'
        order by f.jornada_id, f.date nulls last, f.id) from fixtures f), '[]'::jsonb),
      'teams', coalesce((select jsonb_agg(to_jsonb(t) order by t.name, t.id) from teams t), '[]'::jsonb),
      'standings', coalesce((select jsonb_agg(to_jsonb(s) order by s.pts desc, s.dg desc,
        s.gf desc, s.pj asc, s.team_id) from standings s), '[]'::jsonb),
      'scorers', coalesce((select jsonb_agg(to_jsonb(s) order by s.goals desc, s.first_name,
        s.last_name, s.player_id) from scorers s), '[]'::jsonb)
    )
  );
end;
$$;

-- Every proposal action locks the match first and then the proposal.
create function result_approval.lock_match(p_match_id bigint)
returns table (
  match_id bigint, tournament_id bigint, league_id bigint, team1_id bigint, team2_id bigint,
  referee_id bigint, revision bigint, status text, round_name text, config jsonb
) language plpgsql set search_path = '' as $$
declare
  v_tournament_id bigint;
begin
  if not app_private.is_active_user() then
    raise exception 'RESULT_FORBIDDEN';
  end if;
  select j.tournament_id into v_tournament_id from public.matches m
  join public.jornadas j on j.id = m.jornada_id where m.id = p_match_id;
  if not found then
    raise exception 'RESULT_INVALID_MATCH';
  end if;
  perform pg_advisory_xact_lock_shared(result_approval.tournament_lock(v_tournament_id));
  if not result_approval.is_enabled(v_tournament_id) then
    raise exception 'RESULT_APPROVAL_DISABLED';
  end if;
  return query
    select m.id, j.tournament_id, d.league_id, m.team1_id, m.team2_id, m.referee_id,
      m.result_revision, m.status, j.name::text, t.config
    from public.matches m join public.jornadas j on j.id = m.jornada_id
    join public.tournaments t on t.id = j.tournament_id
    join public.divisions d on d.id = t.division_id
    where m.id = p_match_id and j.tournament_id = v_tournament_id for update of m;
  if not found then
    raise exception 'RESULT_STALE';
  end if;
end;
$$;

create function result_approval.lock_proposal(p_proposal_id uuid)
returns result_approval.proposals language plpgsql set search_path = '' as $$
declare
  v_match_id bigint;
  v_match record;
  v_proposal result_approval.proposals;
begin
  select match_id into v_match_id from result_approval.proposals where id = p_proposal_id;
  if not found then
    raise exception 'RESULT_PROPOSAL_NOT_FOUND';
  end if;
  select * into v_match from result_approval.lock_match(v_match_id);
  if not (app_private.is_team_delegate(v_match.team1_id)
    or app_private.is_team_delegate(v_match.team2_id)
    or app_private.is_league_admin(v_match.league_id)) then
    raise exception 'RESULT_FORBIDDEN';
  end if;
  select * into v_proposal from result_approval.proposals where id = p_proposal_id for update;
  if v_proposal.status in ('pending', 'disputed') and
    row(v_proposal.base_revision, v_proposal.team1_id, v_proposal.team2_id, v_proposal.referee_id)
      is distinct from row(v_match.revision, v_match.team1_id, v_match.team2_id, v_match.referee_id) then
    raise exception 'RESULT_STALE';
  end if;
  return v_proposal;
end;
$$;

create function result_approval.get_result_approval(p_match_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_match record;
  v_proposal result_approval.proposals;
  v_next text;
begin
  select m.id, m.team1_id, m.team2_id, m.referee_id, m.result_revision, j.tournament_id, d.league_id
  into v_match from public.matches m join public.jornadas j on j.id = m.jornada_id
  join public.tournaments t on t.id = j.tournament_id join public.divisions d on d.id = t.division_id
  where m.id = p_match_id;
  if not found or not (app_private.is_league_admin(v_match.league_id)
    or app_private.is_team_delegate(v_match.team1_id) or app_private.is_team_delegate(v_match.team2_id)) then
    raise exception 'RESULT_FORBIDDEN';
  end if;
  if not result_approval.is_enabled(v_match.tournament_id) then
    return jsonb_build_object('enabled', false, 'match_id', p_match_id);
  end if;
  select * into v_proposal from result_approval.proposals p where p.match_id = p_match_id
  order by p.created_at desc, p.id desc limit 1;
  v_next := case
    when v_match.referee_id is null then 'assign_referee'
    when v_proposal.id is null or v_proposal.status = 'superseded' then 'submit'
    when v_proposal.status in ('approved', 'rejected') then v_proposal.status
    when row(v_proposal.base_revision, v_proposal.team1_id, v_proposal.team2_id, v_proposal.referee_id)
      is distinct from row(v_match.result_revision, v_match.team1_id, v_match.team2_id, v_match.referee_id) then 'submit'
    when v_proposal.status = 'disputed' then 'resolve_dispute'
    when v_proposal.rival_decision is distinct from 'confirm' then 'rival'
    when v_proposal.referee_decision is distinct from 'confirm' then 'referee'
    else 'publish' end;
  return jsonb_build_object(
    'enabled', true, 'match_id', p_match_id, 'result_revision', v_match.result_revision,
    'referee_id', v_match.referee_id, 'next_step', v_next,
    'proposal', case when v_proposal.id is not null then jsonb_build_object(
      'id', v_proposal.id, 'status', v_proposal.status, 'updates', v_proposal.updates,
      'events', v_proposal.events, 'note', v_proposal.note, 'rival_decision', v_proposal.rival_decision,
      'rival_note', v_proposal.rival_note, 'referee_decision', v_proposal.referee_decision,
      'proposer_team_id', v_proposal.proposer_team_id, 'created_at', v_proposal.created_at,
      'resolved_note', v_proposal.resolved_note, 'resolved_at', v_proposal.resolved_at
    ) end
  );
end;
$$;

create function result_approval.assign_result_referee(p_match_id bigint, p_referee_id bigint, p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_match record;
  v_saved jsonb;
begin
  select * into v_match from result_approval.lock_match(p_match_id);
  perform result_approval.require_manager(v_match.league_id);
  if v_match.revision is distinct from p_expected_revision then
    raise exception 'RESULT_STALE';
  end if;
  if v_match.referee_id is not distinct from p_referee_id then
    return jsonb_build_object('success', true, 'match',
      jsonb_build_object('id', p_match_id, 'referee_id', p_referee_id, 'result_revision', v_match.revision));
  end if;
  v_saved := result_approval.save_match_result_atomic(p_match_id, v_match.revision,
    jsonb_build_object('referee_id', p_referee_id), null);
  update result_approval.proposals set status = 'superseded', resolved_by = auth.uid(), resolved_at = now()
  where match_id = p_match_id and status in ('pending', 'disputed');
  return v_saved || jsonb_build_object('success', true);
end;
$$;

create function result_approval.set_referee_pin(p_referee_id bigint, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_league_id bigint;
begin
  select league_id into v_league_id from public.referees where id = p_referee_id for share;
  if not found then
    raise exception 'RESULT_INVALID_REFEREE';
  end if;
  perform result_approval.require_manager(v_league_id);
  if p_pin is null then
    delete from result_approval.referee_pins where referee_id = p_referee_id;
  else
    if p_pin !~ '^[0-9]{6}$' then
      raise exception 'RESULT_INVALID_PIN_FORMAT';
    end if;
    insert into result_approval.referee_pins(referee_id, pin_hash)
    values (p_referee_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
    on conflict (referee_id) do update set pin_hash = excluded.pin_hash;
    delete from result_approval.pin_attempts where referee_id = p_referee_id;
  end if;
  return jsonb_build_object('success', true, 'has_pin', p_pin is not null);
end;
$$;

create function result_approval.normalize_events(p_events jsonb, p_team1_id bigint, p_team2_id bigint)
returns jsonb language plpgsql stable strict set search_path = '' as $$
begin
  if jsonb_typeof(p_events) <> 'array' then
    raise exception 'RESULT_INVALID_EVENTS';
  end if;
  if jsonb_array_length(p_events) > 500 or pg_column_size(p_events) > 65536 then
    raise exception 'RESULT_TOO_MANY_EVENTS';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_events) e
    where jsonb_typeof(e) <> 'object'
      or coalesce(e->>'player_id', '') !~ '^[0-9]{1,19}$'
      or coalesce(trim(e->>'event_type'), '') not in ('participation', 'goal', 'own_goal', 'yellow_card', 'red_card')
  ) then
    raise exception 'RESULT_INVALID_EVENT';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_events) e
    where (e->>'player_id')::numeric not between 1 and 9223372036854775807
  ) then
    raise exception 'RESULT_INVALID_EVENT_PLAYER';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_events) e
    left join public.players p on p.id = (e->>'player_id')::bigint and p.team_id in (p_team1_id, p_team2_id)
    where p.id is null
  ) then
    raise exception 'RESULT_EVENT_PLAYER_OUTSIDE_MATCH';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_events) e group by (e->>'player_id')::bigint
    having count(*) filter (where trim(e->>'event_type') = 'participation') <> 1
  ) then
    raise exception 'RESULT_INVALID_PARTICIPATION';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('player_id', (e->>'player_id')::bigint,
      'event_type', trim(e->>'event_type')) order by ord), '[]'::jsonb)
    from jsonb_array_elements(p_events) with ordinality as events(e, ord)
  );
end;
$$;

create function result_approval.submit_result_proposal(
  p_match_id bigint, p_updates jsonb, p_events jsonb default null, p_note text default null,
  p_expected_revision bigint default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_match record;
  v_team_id bigint;
  v_open result_approval.proposals;
  v_id uuid;
  v_updates jsonb;
  v_goals1 integer;
  v_goals2 integer;
  v_penalty1 integer;
  v_penalty2 integer;
  v_win integer;
  v_draw integer;
  v_loss integer;
  v_extra boolean;
  v_observations text;
begin
  select * into v_match from result_approval.lock_match(p_match_id);
  if app_private.is_team_delegate(v_match.team1_id) then
    v_team_id := v_match.team1_id;
  elsif app_private.is_team_delegate(v_match.team2_id) then
    v_team_id := v_match.team2_id;
  else
    raise exception 'RESULT_FORBIDDEN';
  end if;
  if v_match.revision is distinct from p_expected_revision then
    raise exception 'RESULT_STALE';
  end if;
  if v_match.team1_id is null or v_match.team2_id is null or v_match.status = 'Cancelado' then
    raise exception 'RESULT_INVALID_MATCH';
  end if;
  if v_match.referee_id is null then
    raise exception 'RESULT_REFEREE_REQUIRED';
  end if;
  if not exists (select 1 from public.referees r where r.id = v_match.referee_id and r.league_id = v_match.league_id) then
    raise exception 'RESULT_INVALID_REFEREE';
  end if;
  if coalesce(jsonb_typeof(p_updates), '') <> 'object' then
    raise exception 'RESULT_INVALID_PAYLOAD';
  end if;
  p_events := result_approval.normalize_events(nullif(p_events, 'null'::jsonb), v_match.team1_id, v_match.team2_id);
  if (p_updates - array['goals1', 'goals2', 'penalties1', 'penalties2', 'observations']) <> '{}'::jsonb
    or coalesce(p_updates->>'goals1', '') !~ '^[0-9]{1,3}$'
    or coalesce(p_updates->>'goals2', '') !~ '^[0-9]{1,3}$'
    or char_length(p_updates->>'observations') > 500 then
    raise exception 'RESULT_INVALID_PAYLOAD';
  end if;

  v_goals1 := (p_updates->>'goals1')::integer;
  v_goals2 := (p_updates->>'goals2')::integer;
  v_win := coalesce((v_match.config->>'winPoints')::integer, 3);
  v_draw := coalesce((v_match.config->>'drawPoints')::integer, 1);
  v_loss := coalesce((v_match.config->>'lossPoints')::integer, 0);
  v_observations := nullif(trim(p_updates->>'observations'), '');
  if coalesce(v_observations, '') ~* 'doble\s*w\.?o\.?|ambos\s+pierden\s+por\s+default|(^|\|)\s*pen\s*:' then
    raise exception 'RESULT_INVALID_OBSERVATIONS';
  end if;
  v_extra := v_goals1 = v_goals2 and (
    lower(coalesce(v_match.config->>'tieBreakType', '')) in ('penalties', 'shoutouts', 'shouts', 'penales')
    or (lower(coalesce(v_match.config->>'playoffTieBreaker', '')) = 'penalties'
      and v_match.round_name ~* 'repechaje|cuartos|semifinal|final|octavos|liguilla|playoff')
  );
  if v_extra then
    if coalesce(p_updates->>'penalties1', '') !~ '^[0-9]{1,3}$'
      or coalesce(p_updates->>'penalties2', '') !~ '^[0-9]{1,3}$'
      or (p_updates->>'penalties1')::integer = (p_updates->>'penalties2')::integer then
      raise exception 'RESULT_PENALTIES_REQUIRED';
    end if;
    v_penalty1 := (p_updates->>'penalties1')::integer;
    v_penalty2 := (p_updates->>'penalties2')::integer;
    v_observations := concat_ws(' | ', format('Pen: %s-%s', v_penalty1, v_penalty2), v_observations);
  elsif p_updates->>'penalties1' is not null or p_updates->>'penalties2' is not null then
    raise exception 'RESULT_INVALID_PENALTIES';
  end if;
  v_updates := jsonb_build_object('goals1', v_goals1, 'goals2', v_goals2, 'status', 'Finalizado',
    'puntos1', case when v_goals1 > v_goals2 then v_win when v_goals1 < v_goals2 then v_loss
      else v_draw + case when v_penalty1 > v_penalty2 then 1 else 0 end end,
    'puntos2', case when v_goals2 > v_goals1 then v_win when v_goals2 < v_goals1 then v_loss
      else v_draw + case when v_penalty2 > v_penalty1 then 1 else 0 end end);
  if p_updates ? 'observations' or v_extra then
    v_updates := v_updates || jsonb_build_object('observations', v_observations);
  end if;
  p_note := nullif(trim(p_note), '');

  select * into v_open from result_approval.proposals where match_id = p_match_id
    and status in ('pending', 'disputed') for update;
  if found then
    if row(v_open.base_revision, v_open.team1_id, v_open.team2_id, v_open.referee_id)
      is not distinct from row(v_match.revision, v_match.team1_id, v_match.team2_id, v_match.referee_id) then
      if v_open.proposer_team_id <> v_team_id then
        raise exception 'RESULT_RIVAL_ALREADY_PROPOSED';
      end if;
      if row(v_open.updates, v_open.events, v_open.note) is not distinct from row(v_updates, p_events, p_note) then
        return jsonb_build_object('success', true, 'proposal_id', v_open.id);
      end if;
    end if;
    update result_approval.proposals set status = 'superseded', resolved_by = auth.uid(), resolved_at = now()
    where id = v_open.id;
  end if;
  insert into result_approval.proposals(match_id, base_revision, team1_id, team2_id, referee_id,
    proposer_id, proposer_team_id, updates, events, note)
  values (p_match_id, v_match.revision, v_match.team1_id, v_match.team2_id, v_match.referee_id,
    auth.uid(), v_team_id, v_updates, p_events, p_note)
  returning id into v_id;
  return jsonb_build_object('success', true, 'proposal_id', v_id);
end;
$$;

create function result_approval.respond_result_proposal(p_proposal_id uuid, p_decision text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_proposal result_approval.proposals;
  v_rival_team bigint;
begin
  if p_decision is null or p_decision not in ('confirm', 'dispute') then
    raise exception 'RESULT_INVALID_DECISION';
  end if;
  v_proposal := result_approval.lock_proposal(p_proposal_id);
  v_rival_team := case when v_proposal.proposer_team_id = v_proposal.team1_id
    then v_proposal.team2_id else v_proposal.team1_id end;
  if auth.uid() = v_proposal.proposer_id or not app_private.is_team_delegate(v_rival_team) then
    raise exception 'RESULT_FORBIDDEN';
  end if;
  if v_proposal.status in ('pending', 'disputed') and v_proposal.rival_id = auth.uid()
    and v_proposal.rival_decision = p_decision and v_proposal.rival_note is not distinct from nullif(trim(p_note), '') then
    return jsonb_build_object('success', true);
  end if;
  if v_proposal.status <> 'pending' or v_proposal.rival_decision is not null then
    raise exception 'RESULT_PROPOSAL_NOT_OPEN';
  end if;
  update result_approval.proposals set rival_id = auth.uid(), rival_decision = p_decision,
    rival_note = nullif(trim(p_note), ''), status = case when p_decision = 'dispute' then 'disputed' else 'pending' end
  where id = p_proposal_id;
  return jsonb_build_object('success', true);
end;
$$;

create function result_approval.referee_validate_result_proposal(
  p_proposal_id uuid, p_pin text, p_decision text default 'confirm'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_proposal result_approval.proposals;
  v_hash text;
  v_failures integer;
  v_now timestamptz := clock_timestamp();
begin
  if p_decision is null or p_decision not in ('confirm', 'dispute') then
    raise exception 'RESULT_INVALID_DECISION';
  end if;
  v_proposal := result_approval.lock_proposal(p_proposal_id);
  if v_proposal.status in ('pending', 'disputed') and v_proposal.referee_entered_by = auth.uid()
    and v_proposal.referee_decision = p_decision then
    return jsonb_build_object('success', true);
  end if;
  if v_proposal.status <> 'pending' or v_proposal.rival_decision is distinct from 'confirm'
    or v_proposal.referee_decision is not null then
    raise exception 'RESULT_NOT_READY_FOR_REFEREE';
  end if;
  select pin_hash into v_hash from result_approval.referee_pins
  where referee_id = v_proposal.referee_id for share;
  if not found then
    return jsonb_build_object('success', false, 'code', 'RESULT_REFEREE_PIN_REQUIRED');
  end if;
  insert into result_approval.pin_attempts values (v_proposal.referee_id, 0, v_now)
  on conflict (referee_id) do update
    set failures = case when pin_attempts.window_started_at <= v_now - interval '15 minutes'
          then 0 else pin_attempts.failures end,
        window_started_at = case when pin_attempts.window_started_at <= v_now - interval '15 minutes'
          then v_now else pin_attempts.window_started_at end
  returning failures into v_failures;
  if v_failures >= 5 then
    return jsonb_build_object('success', false, 'code', 'RESULT_PIN_LOCKED');
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$' or extensions.crypt(p_pin, v_hash) is distinct from v_hash then
    update result_approval.pin_attempts set failures = failures + 1 where referee_id = v_proposal.referee_id;
    return jsonb_build_object('success', false, 'code', 'RESULT_INVALID_PIN');
  end if;
  delete from result_approval.pin_attempts where referee_id = v_proposal.referee_id;
  update result_approval.proposals set referee_entered_by = auth.uid(), referee_decision = p_decision,
    status = case when p_decision = 'dispute' then 'disputed' else 'pending' end
  where id = p_proposal_id;
  return jsonb_build_object('success', true);
end;
$$;

create function result_approval.resolve_result_proposal(
  p_proposal_id uuid, p_decision text, p_note text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_proposal result_approval.proposals;
  v_league_id bigint;
  v_saved jsonb;
  v_status text;
begin
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'RESULT_INVALID_DECISION';
  end if;
  v_proposal := result_approval.lock_proposal(p_proposal_id);
  select d.league_id into v_league_id from public.matches m join public.jornadas j on j.id = m.jornada_id
  join public.tournaments t on t.id = j.tournament_id join public.divisions d on d.id = t.division_id
  where m.id = v_proposal.match_id;
  perform result_approval.require_manager(v_league_id);
  v_status := case when p_decision = 'approve' then 'approved' else 'rejected' end;
  if v_proposal.status = v_status then
    return jsonb_build_object('success', true, 'proposal_id', p_proposal_id, 'status', v_status);
  end if;
  if v_proposal.status not in ('pending', 'disputed') then
    raise exception 'RESULT_PROPOSAL_NOT_OPEN';
  end if;
  if p_decision = 'approve' then
    if v_proposal.status <> 'pending' or v_proposal.rival_decision is distinct from 'confirm'
      or v_proposal.referee_decision is distinct from 'confirm' then
      raise exception 'RESULT_CONFIRMATIONS_REQUIRED';
    end if;
    v_saved := result_approval.save_match_result_atomic(v_proposal.match_id, v_proposal.base_revision,
      v_proposal.updates, v_proposal.events);
  end if;
  update result_approval.proposals set status = v_status, resolved_by = auth.uid(), resolved_at = now(),
    resolved_note = nullif(trim(p_note), '')
  where id = p_proposal_id;
  return jsonb_build_object('success', true, 'proposal_id', p_proposal_id, 'status', v_status, 'match', v_saved->'match');
end;
$$;

revoke all on all functions in schema result_approval from public, anon, authenticated, service_role;

-- Thin API wrappers keep privileged code and tables in a schema outside PostgREST.
create function public.get_division_board(p_tournament_id bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select result_approval.get_division_board(p_tournament_id);
$$;
create function public.get_division_team_players(p_team_id bigint)
returns table (id bigint, team_id bigint, first_name text, last_name text, dorsal integer,
  "position" text, photo_url text, is_active boolean)
language sql stable security invoker set search_path = '' as $$
  select * from result_approval.get_division_team_players(p_team_id);
$$;
create function public.get_result_approval(p_match_id bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select result_approval.get_result_approval(p_match_id);
$$;
create function public.assign_result_referee(p_match_id bigint, p_referee_id bigint, p_expected_revision bigint)
returns jsonb language sql security invoker set search_path = '' as $$
  select result_approval.assign_result_referee(p_match_id, p_referee_id, p_expected_revision);
$$;
create function public.set_referee_pin(p_referee_id bigint, p_pin text)
returns jsonb language sql security invoker set search_path = '' as $$
  select result_approval.set_referee_pin(p_referee_id, p_pin);
$$;
create function public.submit_result_proposal(
  p_match_id bigint, p_updates jsonb, p_events jsonb default null, p_note text default null,
  p_expected_revision bigint default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select result_approval.submit_result_proposal(p_match_id, p_updates, p_events, p_note, p_expected_revision);
$$;
create function public.respond_result_proposal(p_proposal_id uuid, p_decision text, p_note text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select result_approval.respond_result_proposal(p_proposal_id, p_decision, p_note);
$$;
create function public.referee_validate_result_proposal(p_proposal_id uuid, p_pin text, p_decision text default 'confirm')
returns jsonb language sql security invoker set search_path = '' as $$
  select result_approval.referee_validate_result_proposal(p_proposal_id, p_pin, p_decision);
$$;
create function public.resolve_result_proposal(p_proposal_id uuid, p_decision text, p_note text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select result_approval.resolve_result_proposal(p_proposal_id, p_decision, p_note);
$$;

do $$
declare
  v_signature text;
begin
  foreach v_signature in array array[
    'get_division_board(bigint)', 'get_division_team_players(bigint)', 'get_result_approval(bigint)',
    'assign_result_referee(bigint,bigint,bigint)', 'set_referee_pin(bigint,text)',
    'submit_result_proposal(bigint,jsonb,jsonb,text,bigint)', 'respond_result_proposal(uuid,text,text)',
    'referee_validate_result_proposal(uuid,text,text)', 'resolve_result_proposal(uuid,text,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', v_signature);
    execute format('grant execute on function public.%s to authenticated', v_signature);
    execute format('grant execute on function result_approval.%s to authenticated', v_signature);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
commit;
