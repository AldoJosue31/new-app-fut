-- Ephemeral synthetic base schema for local/CI Supabase stack integration tests.
-- Never applied to production. Provides pre-existing public tables and RLS so
-- reviewed incremental security migrations (including 20261223090000_private_player_photos.sql)
-- apply identically to a clean Supabase PostgreSQL 17 instance.

create schema if not exists app_private;
grant usage on schema app_private to anon, authenticated, service_role;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'manager' check (role in ('admin', 'manager', 'delegate')),
  is_deleted boolean not null default false,
  is_suspended boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.leagues (
  id bigserial primary key,
  name text not null,
  owner_id uuid references public.profiles(id),
  logo_url text,
  original_logo_url text
);

create table if not exists public.league_admins (
  league_id bigint not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (league_id, user_id)
);

create table if not exists public.categories (
  id bigserial primary key,
  league_id bigint references public.leagues(id) on delete cascade,
  name text,
  tier integer
);

create table if not exists public.divisions (
  id bigserial primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  category_id bigint references public.categories(id),
  name text not null,
  tier integer
);

create table if not exists public.tournaments (
  id bigserial primary key,
  division_id bigint not null references public.divisions(id) on delete cascade,
  season text,
  category text,
  format text,
  points_per_win integer default 3,
  start_date date,
  config jsonb default '{}'::jsonb,
  status text default 'Activo',
  is_public boolean not null default false,
  is_goleadores_public boolean not null default false
);

create table if not exists public.teams (
  id bigserial primary key,
  division_id bigint not null references public.divisions(id) on delete cascade,
  name text not null,
  color text default '#112233',
  logo_url text,
  original_logo_url text,
  status text default 'Activo'
);

create table if not exists public.team_delegates (
  team_id bigint not null references public.teams(id) on delete cascade,
  delegate_profile_id uuid not null references public.profiles(id) on delete cascade,
  primary key (team_id, delegate_profile_id)
);

create table if not exists public.jornadas (
  id bigserial primary key,
  tournament_id bigint not null references public.tournaments(id) on delete cascade,
  name text,
  status text default 'Pendiente',
  start_date date,
  end_date date
);

create table if not exists public.referees (
  id bigserial primary key
);

create table if not exists public.courts (
  id bigserial primary key,
  league_id bigint references public.leagues(id) on delete cascade,
  name text
);

create table if not exists public.matches (
  id bigserial primary key,
  jornada_id bigint not null references public.jornadas(id) on delete cascade,
  team1_id bigint references public.teams(id),
  team2_id bigint references public.teams(id),
  mvp_player_id bigint,
  referee_id bigint references public.referees(id),
  court_id bigint references public.courts(id),
  date date,
  status text default 'Pendiente',
  observations text,
  goals1 integer,
  goals2 integer,
  puntos1 integer,
  puntos2 integer
);

create table if not exists public.players (
  id bigserial primary key,
  team_id bigint not null references public.teams(id) on delete cascade,
  first_name text not null default 'Jugador',
  last_name text not null default 'Sintetico',
  dorsal integer,
  photo_url text,
  original_photo_url text,
  is_active boolean not null default true
);

create table if not exists public.match_events (
  id bigserial primary key,
  match_id bigint not null references public.matches(id) on delete cascade,
  player_id bigint references public.players(id) on delete cascade,
  event_type text not null
);

create table if not exists public.delegate_change_requests (
  id uuid primary key default gen_random_uuid(),
  league_id bigint not null references public.leagues(id) on delete cascade,
  team_id bigint not null references public.teams(id) on delete cascade,
  submitted_by uuid not null references public.profiles(id),
  entity_type text not null,
  action_type text not null default 'update',
  status text not null default 'pending',
  payload jsonb not null default '{}'::jsonb,
  player_id bigint references public.players(id)
);

create table if not exists public.admin_users (id bigserial primary key);
create table if not exists public.app_config (id bigserial primary key);
create table if not exists public.delegate_invitations (id bigserial primary key);
create table if not exists public.manager_invitations (id bigserial primary key);

create or replace view public.view_goleadores
with (security_invoker = true) as
select
  p.id as player_id,
  p.first_name,
  p.last_name,
  p.dorsal,
  p.photo_url,
  p.team_id,
  t.name as team_name,
  t.logo_url as team_logo,
  t.color as team_color,
  tr.id as tournament_id,
  t.division_id,
  d.name as division_name,
  count(me.id)::bigint as goals
from public.match_events me
join public.players p on p.id = me.player_id
join public.matches m on m.id = me.match_id
join public.jornadas j on j.id = m.jornada_id
join public.tournaments tr on tr.id = j.tournament_id
join public.teams t on t.id = p.team_id
join public.divisions d on d.id = t.division_id
where me.event_type ilike '%gol%' or me.event_type ilike '%goal%'
group by p.id, t.id, tr.id, d.id;

-- Helper stubs replaced by 20260711210720_phase_4_active_access_guards.sql.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
      and not coalesce(p.is_deleted, false) and not coalesce(p.is_suspended, false)
  );
$$;

create or replace function app_private.is_league_admin(p_league_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  ) or exists (
    select 1 from public.league_admins la where la.league_id = p_league_id and la.user_id = auth.uid()
  ) or exists (
    select 1 from public.leagues l where l.id = p_league_id and l.owner_id = auth.uid()
  );
$$;

create or replace function app_private.is_team_delegate(p_team_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_delegates td
    where td.team_id = p_team_id and td.delegate_profile_id = auth.uid()
  );
$$;

-- Legacy public logos bucket matching I4-A production configuration.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 5242880, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update
set public = true,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/webp', 'image/png', 'image/jpeg'];

-- Enable RLS and realistic scoped policies on core tables.
alter table public.profiles enable row level security;
alter table public.leagues enable row level security;
alter table public.league_admins enable row level security;
alter table public.divisions enable row level security;
alter table public.tournaments enable row level security;
alter table public.teams enable row level security;
alter table public.team_delegates enable row level security;
alter table public.jornadas enable row level security;
alter table public.matches enable row level security;
alter table public.players enable row level security;
alter table public.match_events enable row level security;
alter table public.delegate_change_requests enable row level security;
alter table public.courts enable row level security;
alter table public.categories enable row level security;
alter table public.referees enable row level security;
alter table public.admin_users enable row level security;
alter table public.app_config enable row level security;
alter table public.delegate_invitations enable row level security;
alter table public.manager_invitations enable row level security;

revoke all on all tables in schema public from anon;
grant select on public.divisions, public.teams, public.tournaments, public.jornadas, public.matches, public.match_events, public.view_goleadores to authenticated;
grant select, insert, update, delete on public.players, public.delegate_change_requests to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role, authenticated;

create or replace function app_private.team_league_id(p_team_id bigint)
returns bigint language sql stable security definer set search_path = '' as $$
  select d.league_id
  from public.teams t
  join public.divisions d on d.id = t.division_id
  where t.id = p_team_id
  limit 1;
$$;

create or replace function app_private.is_division_delegate(p_division_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.teams t
    join public.team_delegates td on td.team_id = t.id
    where t.division_id = p_division_id and td.delegate_profile_id = auth.uid()
  );
$$;

revoke all on function app_private.team_league_id(bigint) from public, anon;
grant execute on function app_private.team_league_id(bigint) to authenticated;
revoke all on function app_private.is_division_delegate(bigint) from public, anon;
grant execute on function app_private.is_division_delegate(bigint) to authenticated;

create policy divisions_scoped_read on public.divisions for select to authenticated
using (
  app_private.is_league_admin(league_id)
  or app_private.is_division_delegate(id)
);

create policy teams_scoped_read on public.teams for select to authenticated
using (
  app_private.is_league_admin(app_private.team_league_id(id))
  or app_private.is_team_delegate(id)
);

create policy players_scoped_all on public.players for all to authenticated
using (
  app_private.is_league_admin(app_private.team_league_id(team_id))
  or app_private.is_team_delegate(team_id)
)
with check (
  app_private.is_league_admin(app_private.team_league_id(team_id))
  or app_private.is_team_delegate(team_id)
);

create policy delegate_requests_scoped on public.delegate_change_requests for all to authenticated
using (
  app_private.is_league_admin(league_id) or submitted_by = auth.uid()
)
with check (
  app_private.is_league_admin(league_id)
  or (submitted_by = auth.uid() and app_private.is_team_delegate(team_id))
);
