-- Operator-only temporary controls. Never include in normal migration replay.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '12s';
create table app_private.i4d_window (
  singleton boolean primary key default true check(singleton),
  expires_at timestamptz not null,
  allow_create text[] not null default '{}'
);
revoke all on app_private.i4d_window from public, anon, authenticated, service_role;
grant select on app_private.i4d_window to service_role;
create table app_private.i4d_receipt (
  asset uuid primary key, player bigint unique not null, packet_sha text not null,
  after_sha text not null
);
revoke all on app_private.i4d_receipt from public, anon, authenticated, service_role;
grant select, insert on app_private.i4d_receipt to service_role;

create function app_private.i4d_guard() returns trigger
language plpgsql security definer set search_path='' as $guard$
declare
  prev jsonb := to_jsonb(old);
  next_row jsonb := to_jsonb(new);
  r jsonb;
  key_name text;
  migration boolean := session_user='postgres' and current_setting('role',true)='service_role'
    and coalesce(current_setting('i4d.asset',true),'') <> '' and auth.uid() is null;
begin
  if tg_table_schema='storage' then
    foreach r in array array[prev,next_row] loop
      if tg_table_name='buckets' then
        if r->>'id' in ('logos','player-photos') then raise exception 'photo bucket paused'; end if;
        continue;
      end if;
      key_name := coalesce(r->>'name',r->>'key');
      if r->>'bucket_id'='logos' and key_name like 'players/%' then
        raise exception 'legacy photos paused';
      end if;
      if r->>'bucket_id'='player-photos' then
        -- Only explicitly reserved fresh keys, never an update, move or delete.
        if tg_op='INSERT' and tg_table_name='objects' and current_setting('role',true)='service_role'
           and auth.uid() is null and key_name ~ '^(originals|archive|derivatives|quarantine)/[0-9a-f-]{36}$'
           and exists (select from app_private.i4d_window where clock_timestamp()<expires_at
                       and key_name=any(allow_create)) then continue; end if;
        raise exception 'private photos paused';
      end if;
    end loop;
  elsif tg_table_name='delegate_change_requests' then
    foreach r in array array[prev,next_row] loop
      if r->>'entity_type'='player' and (r->'payload') ?| array['photo_url','original_photo_url'] then
        raise exception 'photo requests paused';
      end if;
    end loop;
  elsif tg_table_name='players' then
    if (prev->>'photo_url',prev->>'original_photo_url') is distinct from
       (next_row->>'photo_url',next_row->>'original_photo_url')
       or (prev->>'team_id' is distinct from next_row->>'team_id' and
           coalesce(prev->>'photo_url',prev->>'original_photo_url') is not null) then
      if migration and tg_op='UPDATE' and new.team_id=old.team_id and
         new.photo_url='/api/player-photos/avatar/'||current_setting('i4d.asset',true)
         and new.original_photo_url is null then return new; end if;
      raise exception 'photo references paused';
    end if;
  elsif tg_table_name='player_photo_assets' then
    if migration and tg_op<>'DELETE' and new.id::text=current_setting('i4d.asset',true)
       and new.state in ('staged','bound') then return new; end if;
    -- Keep revocation and the inactive-player trigger available.
    if tg_op='UPDATE' and new.published_for is null and new.approved_by is null and new.approved_at is null
       and (prev - array['published_for','approved_by','approved_at']) =
           (next_row - array['published_for','approved_by','approved_at']) then return new; end if;
    raise exception 'photo registry paused';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end
$guard$;
revoke all on function app_private.i4d_guard() from public, anon, authenticated, service_role;

-- CREATE TRIGGER takes a writer-conflicting lock until commit. Drain earlier DML or fail atomically.
create trigger i4d_guard before insert or update or delete on storage.objects for each row execute function app_private.i4d_guard();
create trigger i4d_guard before insert or update or delete on storage.buckets for each row execute function app_private.i4d_guard();
create trigger i4d_guard before insert or update or delete on storage.s3_multipart_uploads for each row execute function app_private.i4d_guard();
create trigger i4d_guard before insert or update or delete on storage.s3_multipart_uploads_parts for each row execute function app_private.i4d_guard();
create trigger i4d_guard before insert or update or delete on public.delegate_change_requests for each row execute function app_private.i4d_guard();
create trigger i4d_guard after insert or update or delete on public.players for each row execute function app_private.i4d_guard();
create trigger i4d_guard before insert or update or delete on public.player_photo_assets for each row execute function app_private.i4d_guard();
do $$
begin
  if exists(select from storage.s3_multipart_uploads where bucket_id='player-photos'
            or (bucket_id='logos' and key like 'players/%')) then raise exception 'multipart in flight'; end if;
  if exists(select from public.delegate_change_requests where status='pending' and entity_type='player'
            and payload ?| array['photo_url','original_photo_url']) then raise exception 'pending photos'; end if;
  if not exists(select from storage.buckets where id='player-photos' and not public) then
    raise exception 'unsafe bucket'; end if;
end $$;
insert into app_private.i4d_window(expires_at) values(clock_timestamp()+interval '15 minutes');
commit;
