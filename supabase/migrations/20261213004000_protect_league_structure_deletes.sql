begin;

create function app_private.protect_league_structure_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  division_ids bigint[];
  tournament_status public.tournaments.status%type;
begin
  if tg_table_name = 'categories' then
    -- Keep category membership fixed while checking its tournaments.
    division_ids := array(
      select d.id from public.divisions d
      where d.category_id = old.id
      order by d.id
      for update
    );
  else
    division_ids := array[old.id];
  end if;

  -- Lock every associated tournament so a concurrent status change is included.
  for tournament_status in
    select t.status from public.tournaments t
    where t.division_id = any(division_ids)
    order by t.id
    for share
  loop
    if tournament_status in ('Activo', 'En Curso') then
      raise sqlstate 'PT409'
        using message = case when tg_table_name = 'categories' then
          'No se puede eliminar la categoría porque una de sus divisiones tiene un torneo activo.'
        else
          'No se puede eliminar la división porque tiene un torneo activo.'
        end;
    end if;
  end loop;

  return old;
end;
$$;

revoke all on function app_private.protect_league_structure_delete() from public, anon, authenticated;

create trigger protect_category_delete
before delete on public.categories
for each row execute function app_private.protect_league_structure_delete();

create trigger protect_division_delete
before delete on public.divisions
for each row execute function app_private.protect_league_structure_delete();

create function app_private.compact_division_tiers(target_league_id bigint, target_category_id bigint)
returns void
language sql
set search_path = ''
as $$
  with remaining as (
    select d.id, row_number() over (
      order by d.tier nulls last, d.id
    ) as tier
    from public.divisions d
    where d.league_id = target_league_id
      and d.category_id is not distinct from target_category_id
  )
  update public.divisions d
  set tier = remaining.tier
  from remaining
  where d.id = remaining.id and d.tier is distinct from remaining.tier;
$$;

revoke all on function app_private.compact_division_tiers(bigint, bigint) from public, anon, authenticated;

create function app_private.compact_previous_division_tiers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected record;
begin
  if tg_op = 'UPDATE' then
    perform app_private.compact_division_tiers(old.league_id, old.category_id);
  else
    for affected in select distinct league_id, category_id from deleted_divisions
    loop
      perform app_private.compact_division_tiers(affected.league_id, affected.category_id);
    end loop;
  end if;

  return null;
end;
$$;

revoke all on function app_private.compact_previous_division_tiers() from public, anon, authenticated;

create trigger compact_division_tiers_after_delete
after delete on public.divisions
referencing old table as deleted_divisions
for each statement execute function app_private.compact_previous_division_tiers();

create trigger compact_division_tiers_after_move
after update of category_id on public.divisions
for each row
when (old.category_id is distinct from new.category_id)
execute function app_private.compact_previous_division_tiers();

create function public.update_division_tiers(changes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  updated_count integer;
begin
  update public.divisions d
  set tier = change.tier
  from jsonb_to_recordset(changes) as change(
    id bigint, category_id bigint, tier integer, previous_tier integer
  )
  where d.id = change.id
    and d.category_id is not distinct from change.category_id
    and d.tier is not distinct from change.previous_tier
    and change.tier > 0;

  get diagnostics updated_count = row_count;
  if updated_count <> jsonb_array_length(changes) then
    raise sqlstate 'PT409' using message = 'La estructura de divisiones cambió durante el reordenamiento.';
  end if;
end;
$$;

revoke all on function public.update_division_tiers(jsonb) from public, anon, authenticated;
grant execute on function public.update_division_tiers(jsonb) to authenticated;

commit;
