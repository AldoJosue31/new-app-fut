begin;

create function app_private.replace_delegate_image_url(p_url text, p_paths jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    replace(p_url, '/logos/' || source.path, '/logos/' || (p_paths ->> source.path)),
    p_url
  )
  from (select app_private.logo_path_from_url(p_url) as path) source;
$$;

revoke all on function app_private.replace_delegate_image_url(text, jsonb)
  from public, anon, authenticated;

create function app_private.prepare_delegate_storage(
  p_team_id bigint,
  p_delegate_id uuid,
  p_apply boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_league_id bigint;
  v_files jsonb;
  v_replacements jsonb;
  v_needs_review boolean;
begin
  select d.league_id into v_league_id
  from public.team_delegates td
  join public.profiles p on p.id = td.delegate_profile_id
  join public.teams t on t.id = td.team_id
  join public.divisions d on d.id = t.division_id
  where td.team_id = p_team_id and td.delegate_profile_id = p_delegate_id
    and p.role = 'delegate'
  for update of td;

  if v_league_id is null then
    return jsonb_build_object('error', 'assignment_changed');
  end if;

  if exists (
    select 1 from public.team_delegates td
    where td.delegate_profile_id = p_delegate_id and td.team_id <> p_team_id
  ) then
    return jsonb_build_object('error', 'multiple_assignments');
  end if;

  if exists (
    select 1 from storage.objects o join storage.buckets b on b.id = o.bucket_id
    where (o.owner_id = p_delegate_id::text or o.owner = p_delegate_id)
      and (
        o.bucket_id <> 'logos' or to_jsonb(o) ->> 'archived_at' is not null
        or coalesce(to_jsonb(b) ->> 'versioning_status', 'DISABLED') <> 'DISABLED'
        or o.name !~ '^[a-zA-Z0-9_./+-]+$'
      )
  ) then
    return jsonb_build_object('error', 'storage_review');
  end if;

  with owned as materialized (
    select o.name, o.metadata ->> 'size' as size,
      regexp_replace(o.name, '[^/]+$', '') || 'retained-' ||
      md5(o.id::text || coalesce(o.version, '')) ||
      coalesce(substring(o.name from '\.[a-zA-Z0-9]+$'), '') as destination
    from storage.objects o
    where o.bucket_id = 'logos'
      and (o.owner_id = p_delegate_id::text or o.owner = p_delegate_id)
  ), published as (
    select d.league_id, app_private.logo_path_from_url(img.url) as path
    from public.teams t
    join public.divisions d on d.id = t.division_id
    cross join lateral (values (t.logo_url), (t.original_logo_url)) img(url)
    union all
    select d.league_id, app_private.logo_path_from_url(img.url)
    from public.players p
    left join public.teams t on t.id = p.team_id
    left join public.divisions d on d.id = t.division_id
    cross join lateral (values (p.photo_url), (p.original_photo_url)) img(url)
    union all
    select l.id, app_private.logo_path_from_url(img.url)
    from public.leagues l
    cross join lateral (values (l.logo_url), (l.original_logo_url)) img(url)
    union all
    select r.league_id, app_private.logo_path_from_url(img.url)
    from public.delegate_change_requests r
    cross join lateral (values
      (r.payload ->> 'logo_url'), (r.payload ->> 'original_logo_url'),
      (r.payload ->> 'photo_url'), (r.payload ->> 'original_photo_url')
    ) img(url)
    where r.submitted_by <> p_delegate_id or r.status = 'pending'
  ), classified as (
    select o.name, o.destination,
      exists (select 1 from published p where p.path = o.name) as keep_image,
      exists (
        select 1 from storage.objects copy
        where copy.bucket_id = 'logos' and copy.name = o.destination
          and copy.owner_id is null and copy.owner is null
          and copy.metadata ->> 'size' is not distinct from o.size
          and to_jsonb(copy) ->> 'archived_at' is null
          and coalesce(to_jsonb(copy) ->> 'is_delete_marker', 'false') <> 'true'
      ) as copy_ready,
      exists (
        select 1 from published p
        where p.path = o.name and p.league_id is distinct from v_league_id
      ) or exists (
        select 1 from public.profiles p
        where p.id <> p_delegate_id
          and app_private.logo_path_from_url(p.avatar_url) = o.name
      ) or exists (
        select 1 from public.shared_role_scan_drafts s
        where strpos(s.payload::text, '/logos/' || o.name) > 0
      ) as needs_review
    from owned o
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'path', name,
      'revision', destination,
      'destination', case when keep_image then destination end,
      'copyReady', copy_ready
    ) order by name), '[]'::jsonb),
    coalesce(jsonb_object_agg(name, destination) filter (where keep_image), '{}'::jsonb),
    coalesce(bool_or(needs_review), false)
  into v_files, v_replacements, v_needs_review
  from classified;

  if v_needs_review then
    return jsonb_build_object('error', 'storage_review');
  end if;

  if not p_apply then
    return jsonb_build_object('files', v_files);
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_files) file
    where file ->> 'destination' is not null and not ((file ->> 'copyReady')::boolean)
  ) then
    return jsonb_build_object('error', 'copy_missing');
  end if;

  if v_replacements <> '{}'::jsonb then
    update public.teams t
    set logo_url = app_private.replace_delegate_image_url(t.logo_url, v_replacements),
        original_logo_url = app_private.replace_delegate_image_url(t.original_logo_url, v_replacements)
    where exists (select 1 from public.divisions d where d.id = t.division_id and d.league_id = v_league_id)
      and (v_replacements ? app_private.logo_path_from_url(t.logo_url)
        or v_replacements ? app_private.logo_path_from_url(t.original_logo_url));

    update public.players p
    set photo_url = app_private.replace_delegate_image_url(p.photo_url, v_replacements),
        original_photo_url = app_private.replace_delegate_image_url(p.original_photo_url, v_replacements)
    where exists (
      select 1 from public.teams t join public.divisions d on d.id = t.division_id
      where t.id = p.team_id and d.league_id = v_league_id
    ) and (v_replacements ? app_private.logo_path_from_url(p.photo_url)
      or v_replacements ? app_private.logo_path_from_url(p.original_photo_url));

    update public.leagues l
    set logo_url = app_private.replace_delegate_image_url(l.logo_url, v_replacements),
        original_logo_url = app_private.replace_delegate_image_url(l.original_logo_url, v_replacements)
    where l.id = v_league_id and (v_replacements ? app_private.logo_path_from_url(l.logo_url)
      or v_replacements ? app_private.logo_path_from_url(l.original_logo_url));

    update public.delegate_change_requests r
    set payload = r.payload || (
      select coalesce(jsonb_object_agg(img.field, app_private.replace_delegate_image_url(img.url, v_replacements)), '{}'::jsonb)
      from jsonb_each_text(r.payload) as img(field, url)
      where img.field in ('logo_url', 'original_logo_url', 'photo_url', 'original_photo_url')
        and v_replacements ? app_private.logo_path_from_url(img.url)
    )
    where r.league_id = v_league_id and (r.submitted_by <> p_delegate_id or r.status = 'pending')
      and (
        v_replacements ? app_private.logo_path_from_url(r.payload ->> 'logo_url')
        or v_replacements ? app_private.logo_path_from_url(r.payload ->> 'original_logo_url')
        or v_replacements ? app_private.logo_path_from_url(r.payload ->> 'photo_url')
        or v_replacements ? app_private.logo_path_from_url(r.payload ->> 'original_photo_url')
      );
  end if;

  return jsonb_build_object('files', v_files);
end;
$$;

revoke all on function app_private.prepare_delegate_storage(bigint, uuid, boolean)
  from public, anon, authenticated;
grant usage on schema app_private to service_role;
grant execute on function app_private.prepare_delegate_storage(bigint, uuid, boolean)
  to service_role;

create function public.prepare_delegate_storage(p_team_id bigint, p_delegate_id uuid, p_apply boolean)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select app_private.prepare_delegate_storage(p_team_id, p_delegate_id, p_apply);
$$;

revoke all on function public.prepare_delegate_storage(bigint, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.prepare_delegate_storage(bigint, uuid, boolean)
  to service_role;

create function app_private.unlink_prepared_team_delegate(p_team_id bigint, p_delegate_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_league_id bigint;
begin
  v_league_id := app_private.team_league_id(p_team_id);
  if auth.uid() is null or v_league_id is null
     or not app_private.is_league_admin(v_league_id) then
    return jsonb_build_object('success', false, 'message', 'No tienes permisos para desvincular este equipo.');
  end if;

  perform 1 from public.team_delegates td
  where td.team_id = p_team_id and td.delegate_profile_id = p_delegate_id
  for update;
  if not found or exists (
    select 1 from public.team_delegates td
    where td.delegate_profile_id = p_delegate_id and td.team_id <> p_team_id
  ) then
    return jsonb_build_object('success', false, 'message', 'La asignación del delegado cambió. Vuelve a abrir el formulario.');
  end if;

  if exists (
    select 1 from storage.objects o
    where o.owner_id = p_delegate_id::text or o.owner = p_delegate_id
  ) then
    return jsonb_build_object('success', false, 'message', 'Aún hay archivos por preparar. Intenta nuevamente.');
  end if;

  return app_private.unlink_team_delegate(p_team_id);
end;
$$;

revoke all on function app_private.unlink_prepared_team_delegate(bigint, uuid)
  from public, anon, authenticated;
grant execute on function app_private.unlink_prepared_team_delegate(bigint, uuid)
  to authenticated;

create function public.unlink_prepared_team_delegate(p_team_id bigint, p_delegate_id uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select app_private.unlink_prepared_team_delegate(p_team_id, p_delegate_id);
$$;

revoke all on function public.unlink_prepared_team_delegate(bigint, uuid)
  from public, anon, authenticated;
grant execute on function public.unlink_prepared_team_delegate(bigint, uuid)
  to authenticated;

commit;
