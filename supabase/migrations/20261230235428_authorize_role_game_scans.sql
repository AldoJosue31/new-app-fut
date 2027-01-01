create function app_private.authorize_role_game_scan(
  p_tournament_id bigint, p_division_id bigint, p_jornada_id bigint, p_reuse_jornada_ids bigint[]
)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_league_id bigint;
begin
  if not app_private.is_active_user() or not exists (
    select 1 from public.profiles where id = auth.uid() and role in ('manager', 'admin')
  ) then
    raise exception 'Role scan forbidden.' using errcode = '42501';
  end if;

  if (p_tournament_id is null) = (p_division_id is null)
    or coalesce(cardinality(p_reuse_jornada_ids), 0) > 12
    or (p_jornada_id is not null and p_tournament_id is null)
    or (coalesce(cardinality(p_reuse_jornada_ids), 0) > 0 and p_jornada_id is null) then
    raise exception 'Invalid role scan scope.' using errcode = '22023';
  end if;

  if p_tournament_id is not null then
    select d.league_id into v_league_id
    from public.tournaments t join public.divisions d on d.id = t.division_id
    where t.id = p_tournament_id and (p_jornada_id is null or exists (
      select 1 from public.jornadas j where j.id = p_jornada_id and j.tournament_id = t.id
    ));
  else
    select league_id into v_league_id from public.divisions where id = p_division_id;
  end if;

  if v_league_id is null or not app_private.is_league_admin(v_league_id) or exists (
    select 1 from unnest(p_reuse_jornada_ids) as requested(id)
    where not exists (
      select 1 from public.jornadas j
      join public.tournaments t on t.id = j.tournament_id
      join public.divisions d on d.id = t.division_id
      where j.id = requested.id and d.league_id = v_league_id
    )
  ) then
    raise exception 'Role scan forbidden.' using errcode = '42501';
  end if;

  return query select * from app_private.consume_edge_rate_limit('procesar-rol-juego');
end;
$$;

create function public.authorize_role_game_scan(
  p_tournament_id bigint, p_division_id bigint, p_jornada_id bigint, p_reuse_jornada_ids bigint[]
)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language sql
security invoker
set search_path = ''
as $$
  select * from app_private.authorize_role_game_scan($1, $2, $3, $4);
$$;

revoke all on function app_private.authorize_role_game_scan(bigint, bigint, bigint, bigint[]),
  public.authorize_role_game_scan(bigint, bigint, bigint, bigint[]) from public, anon, authenticated;
grant execute on function app_private.authorize_role_game_scan(bigint, bigint, bigint, bigint[]),
  public.authorize_role_game_scan(bigint, bigint, bigint, bigint[]) to authenticated;
