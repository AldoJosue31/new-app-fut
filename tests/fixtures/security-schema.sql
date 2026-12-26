-- Minimal test-only schema for the selected migrations. No remote connection.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema storage;
create schema auth;
create schema app_private;
create schema extensions;
grant usage on schema app_private, storage, auth to authenticated;
grant usage on schema app_private to anon;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
alter table storage.buckets enable row level security;
grant select,insert,update,delete on storage.buckets to authenticated, anon;
create policy fixture_buckets_allow on storage.buckets to authenticated, anon using(true) with check(true);
create table storage.objects(bucket_id text, name text);
alter table storage.objects enable row level security;
grant select,insert,update,delete on storage.objects to authenticated;
create policy fixture_allow on storage.objects to authenticated using(true) with check(true);

create table profiles(id uuid primary key, role text, is_deleted boolean default false, is_suspended boolean default false);
create table leagues(id bigint primary key, owner_id uuid);
create table league_admins(league_id bigint, user_id uuid);
create table team_delegates(team_id bigint, delegate_profile_id uuid);
create table categories(id bigserial primary key, league_id bigint, name text, tier integer);
create table divisions(id bigserial primary key, league_id bigint, category_id bigint, name text, tier integer);
create table tournaments(id bigserial primary key, division_id bigint, season text, category text, format text,
  points_per_win integer, start_date date, config jsonb, status text, is_public boolean default false,
  is_goleadores_public boolean default false);
create table teams(id bigint primary key, division_id bigint, name text, color text, logo_url text, status text);
create table jornadas(id bigint primary key, tournament_id bigint, name text, status text, start_date date, end_date date);
create table referees(id bigint primary key);
create table matches(id bigint primary key, jornada_id bigint, team1_id bigint, team2_id bigint,
  mvp_player_id bigint, referee_id bigint, court_id bigint, date date, status text, observations text,
  goals1 integer, goals2 integer, puntos1 integer, puntos2 integer);
create table match_events(id bigint, match_id bigint, player_id bigint, event_type text);
create table account_security_notifications(id bigint);
create table admin_users(id bigint);
create table app_config(id bigint);
create table courts(id bigint);
create table delegate_account_audit_logs(id bigint);
create table delegate_change_requests(id bigint,team_id bigint,submitted_by uuid,entity_type text,status text,payload jsonb);
create table delegate_invitations(id bigint);
create table manager_invitations(id bigint);
create table players(id bigint primary key,team_id bigint,first_name text,last_name text,dorsal integer,photo_url text,original_photo_url text,is_active boolean default true);
create view estadisticas as select id from players;
create view view_goleadores as
  select p.id as player_id, p.first_name, p.last_name, p.dorsal, p.photo_url, p.team_id,
    t.name as team_name, t.logo_url as team_logo, t.color as team_color,
    tr.id as tournament_id, t.division_id, d.name as division_name, 1::bigint as goals
  from players p
  join teams t on t.id = p.team_id
  join divisions d on d.id = t.division_id
  join tournaments tr on tr.division_id = d.id;
create view view_clasificacion as select id from teams;
grant select on teams, divisions, tournaments, jornadas, matches to authenticated;
grant update on tournaments to authenticated;
grant select, insert, update, delete on players to service_role;
grant usage on schema public to anon, authenticated, service_role;

insert into profiles(id,role) values
  ('00000000-0000-4000-8000-000000000001','manager'),
  ('00000000-0000-4000-8000-000000000002','delegate'),
  ('00000000-0000-4000-8000-000000000003','admin'),
  ('00000000-0000-4000-8000-000000000004','manager'),
  ('00000000-0000-4000-8000-000000000005','delegate'),
  ('00000000-0000-4000-8000-000000000006','delegate'),
  ('00000000-0000-4000-8000-000000000007','manager');
insert into leagues values (1,'00000000-0000-4000-8000-000000000001'),(2,'00000000-0000-4000-8000-000000000004');
insert into league_admins values (1,'00000000-0000-4000-8000-000000000001'),(2,'00000000-0000-4000-8000-000000000004');
insert into divisions(league_id,name) values (1,'Div A'),(2,'Div B');
insert into teams(id,division_id,name,logo_url,status) values
  (17,1,'Team A1','https://local.invalid/storage/v1/object/public/logos/teams/1/17/logo.webp','Activo'),
  (18,2,'Team B1',null,'Activo'),
  (19,1,'Team A2',null,'Activo');
insert into team_delegates values
  (17,'00000000-0000-4000-8000-000000000002'),
  (17,'00000000-0000-4000-8000-000000000005'),
  (19,'00000000-0000-4000-8000-000000000006');
insert into tournaments(division_id,status,is_public,is_goleadores_public) values (1,'Activo',false,false);
insert into jornadas(id,tournament_id,name,status) values(1,1,'Jornada 1','Pendiente');
insert into matches(id,jornada_id,team1_id,team2_id,status) values (1,1,17,19,'Finalizado');
