begin;

create table public.league_sponsors (
  id uuid primary key default gen_random_uuid(),
  league_id bigint not null references public.leagues(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  active boolean not null default true,
  sort_order integer not null default 0 check (sort_order >= 0),
  display_scale numeric(3,2) not null default 1 check (display_scale between 0.5 and 1.5),
  tile_color text check (tile_color is null or tile_color ~ '^#[0-9A-Fa-f]{6}$'),
  original_path text not null,
  processed_path text not null,
  cutout_path text,
  edit_settings jsonb not null default '{}' check (jsonb_typeof(edit_settings) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sponsor_original_path check (original_path like league_id::text || '/' || id::text || '/%'),
  constraint sponsor_processed_path check (processed_path like league_id::text || '/' || id::text || '/%'),
  constraint sponsor_cutout_path check (cutout_path is null or cutout_path like league_id::text || '/' || id::text || '/%')
);

create index league_sponsors_league_order_idx on public.league_sponsors(league_id, sort_order, id);

create table public.league_sponsor_export_settings (
  league_id bigint not null references public.leagues(id) on delete cascade,
  export_type text not null check (export_type in ('standings', 'goleadores')),
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object'),
  primary key (league_id, export_type)
);

alter table public.league_sponsors enable row level security;
alter table public.league_sponsor_export_settings enable row level security;
revoke all on public.league_sponsors, public.league_sponsor_export_settings from public, anon;
grant select, insert, update, delete on public.league_sponsors, public.league_sponsor_export_settings to authenticated;

create policy league_sponsors_manage on public.league_sponsors for all to authenticated
  using (app_private.is_league_admin(league_id)) with check (app_private.is_league_admin(league_id));
create policy league_sponsor_settings_manage on public.league_sponsor_export_settings for all to authenticated
  using (app_private.is_league_admin(league_id)) with check (app_private.is_league_admin(league_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sponsors', 'sponsors', false, 5242880, array['image/jpeg','image/png','image/webp']);

create policy sponsors_storage_manage on storage.objects for all to authenticated
  using (bucket_id = 'sponsors' and exists (
    select 1 from public.leagues l where l.id::text = (storage.foldername(storage.objects.name))[1]
      and app_private.is_league_admin(l.id)
  ))
  with check (bucket_id = 'sponsors' and exists (
    select 1 from public.leagues l where l.id::text = (storage.foldername(storage.objects.name))[1]
      and app_private.is_league_admin(l.id)
  ));

create function public.reorder_league_sponsors(p_league_id bigint, p_ids uuid[])
returns void language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if not app_private.is_league_admin(p_league_id) then
    raise exception 'No tienes acceso a esta liga' using errcode = '42501';
  end if;
  if p_ids is null or cardinality(p_ids) <> (select count(*) from public.league_sponsors where league_id = p_league_id)
    or cardinality(p_ids) <> (select count(distinct id) from unnest(p_ids) as ids(id))
    or exists (select 1 from unnest(p_ids) as ids(id) where not exists (
      select 1 from public.league_sponsors s where s.id = ids.id and s.league_id = p_league_id
    )) then
    raise exception 'La lista de patrocinadores cambió. Actualiza e intenta de nuevo.' using errcode = '22023';
  end if;
  update public.league_sponsors s set sort_order = (ordered.position - 1)::integer
    from unnest(p_ids) with ordinality as ordered(id, position)
    where s.id = ordered.id and s.league_id = p_league_id;
end;
$$;
revoke all on function public.reorder_league_sponsors(bigint, uuid[]) from public, anon;
grant execute on function public.reorder_league_sponsors(bigint, uuid[]) to authenticated;

commit;
