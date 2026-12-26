-- Additive only. Do not retire logos/players until every writer has changed.
begin;
set local lock_timeout = '5s';

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('player-photos','player-photos',false,8388608,array['image/webp','image/png','image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = 8388608,
    allowed_mime_types = array['image/webp','image/png','image/jpeg'];

drop policy if exists player_photos_server_only on storage.objects;
create policy player_photos_server_only on storage.objects as restrictive
for all to anon, authenticated
using (bucket_id <> 'player-photos') with check (bucket_id <> 'player-photos');

drop policy if exists player_photos_bucket_server_only on storage.buckets;
create policy player_photos_bucket_server_only on storage.buckets as restrictive
for all to anon, authenticated
using (id <> 'player-photos') with check (id <> 'player-photos');

-- No PostgREST access from either browser role, even if default grants change.
create table if not exists public.player_photo_assets (
  id uuid primary key,
  team_id bigint not null,
  league_id bigint not null,
  player_id bigint,
  created_by uuid,
  created_at timestamptz not null default now(),
  state text not null check (state in ('staged','proposal','bound','retired')),
  expected_avatar text,
  crop_sha text not null check (crop_sha ~ '^[a-f0-9]{64}$'),
  original_sha text check (original_sha ~ '^[a-f0-9]{64}$'),
  original_mime text check (original_mime in ('image/webp','image/png','image/jpeg')),
  published_for bigint,
  approved_by uuid,
  approved_at timestamptz,
  check (state <> 'proposal' or created_by is not null),
  check ((original_sha is null) = (original_mime is null)),
  check (state <> 'bound' or player_id is not null),
  check (published_for is null or
    (state='bound' and approved_by is not null and approved_at is not null))
);
create unique index if not exists player_photo_one_current on public.player_photo_assets(player_id)
where state='bound';
alter table public.player_photo_assets enable row level security;
revoke all on public.player_photo_assets from public,anon,authenticated,service_role;
grant select,insert on public.player_photo_assets to service_role;
grant update (published_for,approved_by,approved_at) on public.player_photo_assets to service_role;

create or replace function app_private.can_access_player_photos(p_team_id bigint, p_manage boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and app_private.is_active_user() and exists (
    select 1 from public.teams t join public.divisions d on d.id=t.division_id
    where t.id=p_team_id and (app_private.is_league_admin(d.league_id)
      or (p_manage is false and app_private.is_team_delegate(t.id)))
  );
$$;
revoke all on function app_private.can_access_player_photos(bigint,boolean) from public,anon;
grant execute on function app_private.can_access_player_photos(bigint,boolean) to authenticated;

create or replace function public.can_access_player_photos(p_team_id bigint, p_manage boolean)
returns boolean language sql stable security invoker set search_path = '' as $$
  select app_private.can_access_player_photos(p_team_id, p_manage);
$$;
revoke all on function public.can_access_player_photos(bigint,boolean) from public,anon;
grant execute on function public.can_access_player_photos(bigint,boolean) to authenticated;

-- Bind one upload once, in the same transaction as the player's write.
-- An unchanged legacy reference does not require an asset.
create or replace function app_private.bind_player_photo() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  prefix constant text := '/api/player-photos/avatar/';
  asset public.player_photo_assets%rowtype;
  old_url text;
  league bigint;
  actor uuid := auth.uid();
  migrating boolean := current_setting('role',true) = 'service_role' and actor is null;
begin
  if tg_op <> 'INSERT' then
    old_url := old.photo_url;
    if tg_op = 'DELETE' or new.photo_url is distinct from old_url then
      update public.player_photo_assets
      set state='retired',published_for=null,approved_by=null,approved_at=null
      where player_id=old.id and state='bound';
    elsif left(old_url,length(prefix))=prefix then
      if new.team_id is distinct from old.team_id or new.original_photo_url is not null then
        raise exception 'photo scope changed';
      end if;
      if new.is_active is false then
        update public.player_photo_assets
        set published_for=null,approved_by=null,approved_at=null
        where player_id=old.id and state='bound';
      end if;
      return new;
    end if;
    if tg_op='DELETE' then return old; end if;
    if (left(old_url,length(prefix))=prefix or exists (select 1 from public.player_photo_assets where player_id=old.id and state='retired')) and
       (coalesce(new.photo_url,'')<>'' and left(new.photo_url,length(prefix))<>prefix
        or new.original_photo_url is not null) then raise exception 'private downgrade'; end if;
  end if;
  if coalesce(new.original_photo_url,'') like '/api/player-photos/%'
    or (new.photo_url like '/api/player-photos/%' and left(new.photo_url,length(prefix))<>prefix)
    then raise exception 'invalid photo reference'; end if;
  if new.photo_url is null or left(new.photo_url,length(prefix))<>prefix then return new; end if;
  select d.league_id into league from public.teams t join public.divisions d on t.division_id=d.id
    where t.id=new.team_id;
  select * into asset from public.player_photo_assets where id=substr(new.photo_url,length(prefix)+1)::uuid for update;
  if not found or new.photo_url<>prefix||asset.id::text or new.original_photo_url is not null
    or asset.state not in ('staged','proposal') or asset.league_id is distinct from league
    or asset.team_id is distinct from new.team_id or asset.expected_avatar is distinct from old_url
    or asset.player_id is distinct from (case when tg_op='UPDATE' then new.id else null end)
    or not coalesce(migrating or (actor is not null and app_private.is_active_user() and (
      (asset.state='staged' and actor=asset.created_by and app_private.is_league_admin(league))
      or (asset.state='proposal' and exists (
        select 1 from public.team_delegates td join public.profiles pf on pf.id=td.delegate_profile_id
        where td.team_id=new.team_id and pf.id=asset.created_by and pf.role='delegate'
          and not coalesce(pf.is_deleted,false) and not coalesce(pf.is_suspended,false)
      ) and (
        (actor=asset.created_by and app_private.is_team_delegate(new.team_id))
        or (app_private.is_league_admin(league) and exists (
          select 1 from public.delegate_change_requests r
          where r.team_id=new.team_id and r.submitted_by=asset.created_by and r.entity_type='player'
          and r.status='pending' and r.payload->>'photo_url'=new.photo_url
        ))
      ))
    )),false) then raise exception 'invalid photo binding'; end if;
  update public.player_photo_assets set player_id=new.id,state='bound',expected_avatar=null where id=asset.id;
  return new;
end;
$$;
revoke all on function app_private.bind_player_photo() from public,anon,authenticated;
drop trigger if exists bind_player_photo on public.players;
create trigger bind_player_photo after insert or update of photo_url,original_photo_url,team_id,is_active or delete
on public.players for each row execute function app_private.bind_player_photo();

-- Public tournament visibility alone must never expose legacy or unapproved player photos.
create or replace function app_private.published_player_photo_url(p_player_id bigint, p_tournament_id bigint)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select '/api/player-photos/published/' || a.id::text
  from public.player_photo_assets a
  join public.players p on p.id = a.player_id and p.team_id = a.team_id
  where a.player_id = p_player_id
    and a.state = 'bound'
    and a.published_for = p_tournament_id
    and a.approved_by is not null
    and a.approved_at is not null
    and p.is_active is true
    and p.photo_url = '/api/player-photos/avatar/' || a.id::text
  limit 1;
$$;
revoke all on function app_private.published_player_photo_url(bigint, bigint)
from public, anon, authenticated;

create or replace function app_private.get_public_tournament_bundle(p_tournament_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tournament record;
  v_matches jsonb := '[]'::jsonb;
  v_jornadas jsonb := '[]'::jsonb;
  v_teams jsonb := '[]'::jsonb;
  v_scorers jsonb := '[]'::jsonb;
  v_goal_events jsonb := '[]'::jsonb;
begin
  if p_tournament_id is null or p_tournament_id <= 0 then
    return jsonb_build_object('success', false, 'locked', false, 'message', 'Torneo no encontrado.');
  end if;

  select
    t.id, t.season, t.category, t.format, t.points_per_win, t.start_date,
    t.status, t.division_id, t.config, t.is_public, t.is_goleadores_public,
    d.name as division_name
  into v_tournament
  from public.tournaments t
  left join public.divisions d on d.id = t.division_id
  where t.id = p_tournament_id
  limit 1;

  if not found then
    return jsonb_build_object('success', false, 'locked', false, 'message', 'Torneo no encontrado.');
  end if;

  if coalesce(v_tournament.is_public, false) = false then
    return jsonb_build_object('success', false, 'locked', true, 'message', 'El acceso publico esta desactivado.');
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', j.id, 'tournament_id', j.tournament_id, 'name', j.name,
        'status', j.status, 'start_date', j.start_date, 'end_date', j.end_date
      ) order by j.id
    ), '[]'::jsonb
  ) into v_jornadas from public.jornadas j where j.tournament_id = p_tournament_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id, 'jornada_id', m.jornada_id, 'team1_id', m.team1_id, 'team2_id', m.team2_id,
        'goals1', m.goals1, 'goals2', m.goals2, 'date', m.date, 'status', m.status,
        'observations', m.observations, 'puntos1', m.puntos1, 'puntos2', m.puntos2,
        'jornadas', jsonb_build_object('id', j.id, 'name', j.name, 'tournament_id', j.tournament_id, 'status', j.status)
      ) order by m.id
    ), '[]'::jsonb
  ) into v_matches
  from public.matches m join public.jornadas j on j.id = m.jornada_id
  where j.tournament_id = p_tournament_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id, 'name', t.name, 'color', t.color, 'logo_url', t.logo_url,
        'status', t.status, 'division_id', t.division_id
      ) order by t.name, t.id
    ), '[]'::jsonb
  ) into v_teams from public.teams t where t.division_id = v_tournament.division_id;

  if coalesce(v_tournament.is_goleadores_public, false) then
    select coalesce(
      jsonb_agg(to_jsonb(s) order by s.goals desc, s.first_name, s.last_name), '[]'::jsonb
    ) into v_scorers
    from (
      select
        vg.player_id, vg.first_name, vg.last_name, vg.dorsal,
        app_private.published_player_photo_url(vg.player_id, p_tournament_id) as photo_url,
        vg.team_id, vg.team_name, vg.team_logo, vg.team_color,
        vg.tournament_id, vg.division_id, vg.division_name, vg.goals
      from public.view_goleadores vg
      where vg.tournament_id = p_tournament_id
      order by vg.goals desc, vg.first_name, vg.last_name
      limit 20
    ) s;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', me.id, 'match_id', me.match_id, 'player_id', me.player_id, 'event_type', me.event_type,
          'players', jsonb_build_object(
            'id', p.id, 'first_name', p.first_name, 'last_name', p.last_name, 'dorsal', p.dorsal,
            'photo_url', app_private.published_player_photo_url(p.id, p_tournament_id), 'team_id', p.team_id
          ),
          'matches', jsonb_build_object(
            'id', m.id, 'status', m.status, 'team1_id', m.team1_id, 'team2_id', m.team2_id,
            'jornadas', jsonb_build_object('id', j.id, 'name', j.name, 'tournament_id', j.tournament_id)
          )
        ) order by me.id
      ), '[]'::jsonb
    ) into v_goal_events
    from public.match_events me
    join public.players p on p.id = me.player_id
    join public.matches m on m.id = me.match_id
    join public.jornadas j on j.id = m.jornada_id
    where j.tournament_id = p_tournament_id
      and (me.event_type ilike '%gol%' or me.event_type ilike '%goal%');
  end if;

  return jsonb_build_object(
    'success', true, 'locked', false,
    'tournament', jsonb_build_object(
      'id', v_tournament.id, 'season', v_tournament.season, 'category', v_tournament.category,
      'format', v_tournament.format, 'points_per_win', v_tournament.points_per_win,
      'start_date', v_tournament.start_date, 'status', v_tournament.status,
      'division_id', v_tournament.division_id, 'division_nombre', v_tournament.division_name,
      'config', v_tournament.config, 'is_public', v_tournament.is_public,
      'is_goleadores_public', v_tournament.is_goleadores_public
    ),
    'matches', v_matches, 'jornadas', v_jornadas, 'teams', v_teams,
    'scorers', v_scorers, 'goal_events', v_goal_events
  );
exception when others then
  return jsonb_build_object('success', false, 'locked', false, 'message', 'No se pudo cargar el torneo.');
end;
$$;
revoke all on function app_private.get_public_tournament_bundle(bigint) from public;
grant execute on function app_private.get_public_tournament_bundle(bigint) to anon, authenticated;

-- Distributed serverless-safe fixed-window rate limiting for /api/player-photos/*.
create table if not exists app_private.photo_rate_limit_windows (
  subject_key text not null check (length(subject_key) between 4 and 128),
  scope text not null check (scope in (
    'photo-upload', 'photo-publication', 'photo-revoke',
    'photo-original', 'photo-avatar', 'photo-published'
  )),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (subject_key, scope)
);

create index if not exists photo_rate_limit_windows_started_at_idx
  on app_private.photo_rate_limit_windows (window_started_at);

revoke all privileges on table app_private.photo_rate_limit_windows
  from public, anon, authenticated;

create or replace function app_private.consume_photo_rate_limit(
  p_subject_key text,
  p_scope text
)
returns table (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_limit integer;
  v_window_seconds integer := 600;
  v_window_started_at timestamptz;
  v_request_count integer;
begin
  if p_subject_key is null or length(p_subject_key) < 4 or length(p_subject_key) > 128 then
    raise exception 'Invalid photo rate-limit subject.' using errcode = '22023';
  end if;

  v_limit := case p_scope
    when 'photo-upload' then 20
    when 'photo-publication' then 30
    when 'photo-revoke' then 60
    when 'photo-original' then 30
    when 'photo-avatar' then 300
    when 'photo-published' then 120
    else null
  end;

  if v_limit is null then
    raise exception 'Unknown photo rate-limit scope.' using errcode = '22023';
  end if;

  insert into app_private.photo_rate_limit_windows as rw (
    subject_key, scope, window_started_at, request_count
  )
  values (p_subject_key, p_scope, v_now, 1)
  on conflict (subject_key, scope) do update
  set
    window_started_at = case
      when rw.window_started_at <= v_now - make_interval(secs => v_window_seconds)
        then v_now
      else rw.window_started_at
    end,
    request_count = case
      when rw.window_started_at <= v_now - make_interval(secs => v_window_seconds)
        then 1
      else least(rw.request_count + 1, v_limit + 1)
    end
  returning rw.window_started_at, rw.request_count
    into v_window_started_at, v_request_count;

  allowed := v_request_count <= v_limit;
  remaining := greatest(v_limit - v_request_count, 0);
  retry_after_seconds := case
    when allowed then 0
    else greatest(1, ceil(extract(epoch from (
      v_window_started_at + make_interval(secs => v_window_seconds) - v_now
    )))::integer)
  end;

  return next;
end;
$$;

revoke all on function app_private.consume_photo_rate_limit(text, text)
  from public, anon, authenticated;
grant usage on schema app_private to service_role;
grant execute on function app_private.consume_photo_rate_limit(text, text)
  to service_role;

create or replace function public.consume_photo_rate_limit(
  p_subject_key text,
  p_scope text
)
returns table (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
language sql
volatile
security invoker
set search_path = ''
as $$
  select * from app_private.consume_photo_rate_limit(p_subject_key, p_scope);
$$;

revoke all on function public.consume_photo_rate_limit(text, text)
  from public, anon, authenticated;
grant execute on function public.consume_photo_rate_limit(text, text)
  to service_role;
commit;
