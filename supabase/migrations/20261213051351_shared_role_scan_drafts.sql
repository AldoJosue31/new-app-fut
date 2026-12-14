create table public.shared_role_scan_drafts (
  destination_jornada_id bigint primary key references public.jornadas(id) on delete cascade,
  source_jornada_id bigint not null references public.jornadas(id) on delete cascade,
  revision uuid not null,
  payload jsonb not null,
  constraint shared_role_scan_distinct_jornadas check (source_jornada_id <> destination_jornada_id),
  constraint shared_role_scan_payload check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 32768)
);

create index shared_role_scan_drafts_source_idx on public.shared_role_scan_drafts(source_jornada_id);

revoke all on public.shared_role_scan_drafts from public, anon, authenticated;
grant select, insert, update, delete on public.shared_role_scan_drafts to authenticated;
alter table public.shared_role_scan_drafts enable row level security;

create policy manage_shared_role_scan_drafts on public.shared_role_scan_drafts
for all to authenticated
using (
  exists (
    select 1
    from public.jornadas destination
    join public.tournaments tournament on tournament.id = destination.tournament_id
    join public.divisions division on division.id = tournament.division_id
    where destination.id = shared_role_scan_drafts.destination_jornada_id
      and app_private.is_league_admin(division.league_id)
  )
)
with check (
  exists (
    select 1
    from public.jornadas destination
    join public.tournaments destination_tournament on destination_tournament.id = destination.tournament_id
    join public.divisions destination_division on destination_division.id = destination_tournament.division_id
    join public.jornadas source on source.id = shared_role_scan_drafts.source_jornada_id
    join public.tournaments source_tournament on source_tournament.id = source.tournament_id
    join public.divisions source_division on source_division.id = source_tournament.division_id
    where destination.id = shared_role_scan_drafts.destination_jornada_id
      and source_division.id <> destination_division.id
      and source_division.league_id = destination_division.league_id
      and source_tournament.start_date = destination_tournament.start_date
      and source_tournament.status in ('Activo', 'En Curso')
      and destination_tournament.status in ('Activo', 'En Curso')
      and destination.status not in ('Confirmada', 'Finalizada')
      and (regexp_match(btrim(source.name), '^jornada\s+0*([0-9]+)$', 'i'))[1]
        = (regexp_match(btrim(destination.name), '^jornada\s+0*([0-9]+)$', 'i'))[1]
      and app_private.is_league_admin(destination_division.league_id)
  )
);
