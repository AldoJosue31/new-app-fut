-- Run in a disposable database with a league fixture. Changes are rolled back.
begin;

do $$
declare
  league_id_fixture bigint;
  protected_category bigint;
  empty_category bigint;
  protected_division bigint;
  disposable_division bigint;
  sibling_division bigint;
  tournament_id bigint;
  current_status public.tournaments.status%type;
begin
  select id into strict league_id_fixture from public.leagues order by id limit 1;

  insert into public.categories (league_id, name, tier)
    values (league_id_fixture, 'Prueba de borrado protegido', 99)
    returning id into protected_category;
  insert into public.categories (league_id, name, tier)
    values (league_id_fixture, 'Prueba de categoría vacía', 99)
    returning id into empty_category;

  insert into public.divisions (league_id, category_id, name, tier)
    values (league_id_fixture, protected_category, 'División protegida', 1)
    returning id into protected_division;
  insert into public.divisions (league_id, category_id, name, tier)
    values (league_id_fixture, protected_category, 'División sin torneo', 2)
    returning id into disposable_division;
  insert into public.divisions (league_id, category_id, name, tier)
    values (league_id_fixture, protected_category, 'División restante', 3)
    returning id into sibling_division;

  insert into public.tournaments (division_id, season, start_date, config, status)
    values (protected_division, 'Prueba de borrado protegido', current_date, '{}', 'Activo')
    returning id into tournament_id;

  for current_status in
    select status from public.tournaments where id = tournament_id
    union all select 'En Curso'
  loop
    update public.tournaments set status = current_status where id = tournament_id;

    begin
      delete from public.divisions where id = protected_division;
      raise exception 'Se pudo eliminar una división con torneo %', current_status;
    exception when sqlstate 'PT409' then
      if sqlerrm not like '%eliminar la división%torneo activo%' then raise; end if;
    end;

    begin
      delete from public.categories where id = protected_category;
      raise exception 'Se pudo eliminar una categoría con torneo %', current_status;
    exception when sqlstate 'PT409' then
      if sqlerrm not like '%eliminar la categoría%torneo activo%' then raise; end if;
    end;
  end loop;

  -- Protection must not spill over to divisions with no active tournament.
  delete from public.divisions where id = disposable_division;
  if not found then raise exception 'No se borró la división sin torneo'; end if;
  if (select tier from public.divisions where id = sibling_division) is distinct from 2 then
    raise exception 'El nivel de la división restante no se compactó';
  end if;

  begin
    perform public.update_division_tiers(jsonb_build_array(
      jsonb_build_object('id', protected_division, 'category_id', protected_category, 'previous_tier', 1, 'tier', 5),
      jsonb_build_object('id', sibling_division, 'category_id', protected_category, 'previous_tier', 99, 'tier', 1)
    ));
    raise exception 'Se pudo reordenar usando niveles desactualizados';
  exception when sqlstate 'PT409' then
    null;
  end;
  if (select tier from public.divisions where id = protected_division) is distinct from 1 then
    raise exception 'Se guardó parte de un reordenamiento rechazado';
  end if;

  update public.divisions set name = 'Nombre actualizado' where id = protected_division;
  if not found then raise exception 'No se pudo editar una división con torneo activo'; end if;

  delete from public.categories where id = empty_category;
  if not found then raise exception 'No se borró la categoría vacía'; end if;
end;
$$;

rollback;
