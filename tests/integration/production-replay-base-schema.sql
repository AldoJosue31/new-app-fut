-- Reconstructed schema-only pre-20260705 baseline for full ordered replay of all
-- 44 repository production migrations plus I4 migrations on disposable PostgreSQL/Supabase.
-- Contains ZERO production data, credentials, or confidential function bodies.
-- Never applied to production.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  username text,
  full_name text,
  avatar_url text,
  role text default 'user',
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  is_deleted boolean not null default false,
  is_suspended boolean not null default false,
  suspended_at timestamptz,
  suspended_by uuid,
  suspension_reason text
);

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);

create table if not exists public.app_config (
  id integer primary key default 1,
  max_divisions_allowed integer default 5
);

create table if not exists public.leagues (
  id bigserial primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  created_at timestamptz default now(),
  logo_url text,
  original_logo_url text,
  default_config jsonb default '{}'::jsonb,
  max_categories integer,
  max_divisions_per_category integer,
  max_divisions_total integer,
  max_teams_total integer,
  max_players_total integer
);

create table if not exists public.league_admins (
  id bigserial primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz default now(),
  unique (league_id, user_id)
);

create table if not exists public.categories (
  id bigserial primary key,
  name text not null,
  tier integer default 1,
  league_id bigint not null references public.leagues(id) on delete cascade,
  created_at timestamptz default now()
);

create table if not exists public.divisions (
  id bigserial primary key,
  name text not null,
  tier integer default 1,
  created_at timestamptz default now(),
  league_id bigint not null references public.leagues(id) on delete cascade,
  category_id bigint not null references public.categories(id) on delete cascade
);

create table if not exists public.courts (
  id bigserial primary key,
  name text not null,
  league_id bigint not null references public.leagues(id) on delete cascade,
  created_at timestamptz default now()
);

create table if not exists public.referees (
  id bigserial primary key,
  full_name text not null,
  phone text,
  created_at timestamptz default now(),
  league_id bigint not null references public.leagues(id) on delete cascade
);

create table if not exists public.teams (
  id bigserial primary key,
  name text not null,
  color text default '#112233',
  logo_url text,
  delegate_name text,
  contact_phone text,
  status text default 'Activo',
  created_at timestamptz default now(),
  division_id bigint references public.divisions(id) on delete cascade,
  original_logo_url text
);

create table if not exists public.tournaments (
  id bigserial primary key,
  season text not null,
  category text,
  format text,
  points_per_win integer default 3,
  start_date date,
  status text default 'Activo',
  created_at timestamptz default now(),
  division_id bigint references public.divisions(id) on delete cascade,
  config jsonb default '{}'::jsonb,
  is_public boolean not null default false,
  is_goleadores_public boolean not null default false
);

create table if not exists public.jornadas (
  id bigserial primary key,
  tournament_id bigint references public.tournaments(id) on delete cascade,
  name text not null,
  status text default 'Pendiente',
  created_at timestamptz default now(),
  start_date date,
  end_date date
);

create table if not exists public.players (
  id bigserial primary key,
  team_id bigint references public.teams(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  dorsal integer,
  position text,
  birth_date date,
  curp_dni text,
  photo_url text,
  is_suspended boolean default false,
  created_at timestamptz default now(),
  is_active boolean not null default true,
  original_photo_url text
);

create table if not exists public.matches (
  id bigserial primary key,
  jornada_id bigint references public.jornadas(id) on delete cascade,
  team1_id bigint references public.teams(id),
  team2_id bigint references public.teams(id),
  referee_id bigint references public.referees(id),
  mvp_player_id bigint references public.players(id),
  goals1 integer,
  goals2 integer,
  date timestamptz,
  status text default 'Pendiente',
  observations text,
  created_at timestamptz default now(),
  puntos1 integer,
  puntos2 integer,
  court_id bigint references public.courts(id)
);

create table if not exists public.match_events (
  id bigserial primary key,
  match_id bigint references public.matches(id) on delete cascade,
  player_id bigint references public.players(id) on delete cascade,
  event_type text not null,
  minute integer,
  created_at timestamptz default now()
);

create table if not exists public.manager_invitations (
  id uuid primary key default gen_random_uuid(),
  token uuid not null default gen_random_uuid() unique,
  league_name text,
  is_used boolean not null default false,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists public.account_security_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create table if not exists public.delegate_account_audit_logs (
  id uuid primary key default gen_random_uuid(),
  team_id bigint not null references public.teams(id) on delete cascade,
  delegate_profile_id uuid not null references public.profiles(id) on delete cascade,
  actor_profile_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  changed_fields text[] not null default '{}'::text[],
  created_at timestamptz not null default now()
);

-- Pre-20260705 views referenced by public bundle, standings, and permission migrations.
create or replace view public.view_goleadores as
select
  p.id as player_id,
  p.first_name,
  p.last_name,
  p.dorsal,
  p.photo_url,
  t.id as team_id,
  t.name as team_name,
  t.logo_url as team_logo,
  t.color as team_color,
  j.tournament_id,
  d.id as division_id,
  d.name as division_name,
  count(me.id)::bigint as goals
from public.match_events me
join public.players p on p.id = me.player_id
join public.teams t on t.id = p.team_id
join public.divisions d on d.id = t.division_id
join public.matches m on m.id = me.match_id
join public.jornadas j on j.id = m.jornada_id
where me.event_type ilike '%gol%' or me.event_type ilike '%goal%'
group by p.id, p.first_name, p.last_name, p.dorsal, p.photo_url,
         t.id, t.name, t.logo_url, t.color, j.tournament_id, d.id, d.name;

create or replace view public.view_clasificacion as
select
  t.id as team_id,
  t.name as team_name,
  t.logo_url,
  t.color,
  j.tournament_id,
  count(m.id)::bigint as pj,
  0::bigint as pg,
  0::bigint as pe,
  0::bigint as pp,
  0::bigint as gf,
  0::bigint as gc,
  0::bigint as dg,
  0::bigint as pts
from public.teams t
left join public.matches m on m.team1_id = t.id or m.team2_id = t.id
left join public.jornadas j on j.id = m.jornada_id
group by t.id, t.name, t.logo_url, t.color, j.tournament_id;

create or replace view public.estadisticas as
select
  p.id as player_id,
  p.team_id,
  count(me.id)::bigint as total_events
from public.players p
left join public.match_events me on me.player_id = p.id
group by p.id, p.team_id;

-- Enable RLS and seed pre-20260705 manager policies for core tables.
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles', 'admin_users', 'app_config', 'leagues', 'league_admins',
    'categories', 'divisions', 'courts', 'referees', 'teams', 'tournaments',
    'jornadas', 'players', 'matches', 'match_events', 'manager_invitations',
    'account_security_notifications', 'delegate_account_audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', tbl);
  end loop;
end $$;

create policy "Users view own profile" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "Admins ven su membresia" on public.league_admins
  for select to public using (user_id = auth.uid());
create policy "Usuarios ven sus propias ligas" on public.leagues
  for all to public using (auth.uid() = owner_id);
create policy "Admins gestionan divisiones" on public.divisions
  for all to public using (exists (
    select 1 from public.league_admins
    where league_admins.league_id = divisions.league_id and league_admins.user_id = auth.uid()
  ));
create policy "Admins gestionan equipos" on public.teams
  for all to public using (exists (
    select 1 from public.divisions
    join public.league_admins on divisions.league_id = league_admins.league_id
    where divisions.id = teams.division_id and league_admins.user_id = auth.uid()
  ));
create policy "Admins gestionan jugadores" on public.players
  for all to public
  using (exists (
    select 1 from public.teams
    join public.divisions on teams.division_id = divisions.id
    join public.league_admins on divisions.league_id = league_admins.league_id
    where teams.id = players.team_id and league_admins.user_id = auth.uid()
  ));

-- Pre-20260705 function stubs required by historical GRANT/REVOKE and move-to-private migrations.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
      and not coalesce(p.is_deleted, false) and not coalesce(p.is_suspended, false)
  );
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, 'Nuevo Usuario', 'user')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.check_division_limit()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin return new; end;
$$;

create or replace function public.check_player_limit()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin return new; end;
$$;

create or replace function public.check_team_limit()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin return new; end;
$$;

create or replace function public.prevent_google_signup()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin return new; end;
$$;

-- Historical out-of-band signatures present in production before 20260711083141_move_authenticated_rpc_definers_private.
create or replace function public.procesar_invitacion_manager(p_token uuid, p_user_id uuid, p_league_name text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin return jsonb_build_object('success', false, 'message', 'synthetic stub'); end;
$$;

create or replace function public.create_delegate_invitation(
  p_team_id bigint,
  p_invited_name text default null::text,
  p_invited_email text default null::text,
  p_invited_phone text default null::text,
  p_expires_at timestamptz default null::timestamptz
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin return jsonb_build_object('success', false, 'message', 'synthetic stub'); end;
$$;

create or replace function public.procesar_invitacion_delegate(
  p_token uuid,
  p_user_id uuid,
  p_contact_phone text default null::text
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin return jsonb_build_object('success', false, 'message', 'synthetic stub'); end;
$$;

create or replace function public.unlink_team_delegate(p_team_id bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin return jsonb_build_object('success', false, 'message', 'synthetic stub'); end;
$$;

-- Pre-20260705 logos bucket and legacy storage policies altered by 20260711075827 then replaced by 20260711081136.
insert into storage.buckets (id, name, public)
values ('logos', 'logos', true)
on conflict (id) do nothing;

-- Match Supabase's default privileges on public schema tables/sequences before 20260731233143 tightens anon/authenticated.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

drop policy if exists "Permitir subida a usuarios autenticados 1peuqw_0" on storage.objects;
create policy "Permitir subida a usuarios autenticados 1peuqw_0"
  on storage.objects for insert to public
  with check (bucket_id = 'logos');

drop policy if exists "Permitir subida a usuarios autenticados 1peuqw_1" on storage.objects;
create policy "Permitir subida a usuarios autenticados 1peuqw_1"
  on storage.objects for update to public
  using (bucket_id = 'logos') with check (bucket_id = 'logos');
