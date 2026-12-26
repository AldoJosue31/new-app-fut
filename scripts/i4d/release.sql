-- Only after separately authorized completion and independent verification.
-- Keep legacy Storage closed, including stale clients. Retain the transaction receipts.
begin;
set local lock_timeout='3s';
set local statement_timeout='12s';
lock table app_private.i4d_window in access exclusive mode;
do $$
begin
  if not exists(select from app_private.i4d_receipt) or exists(
    select from app_private.i4d_receipt r
    left join public.players p on p.id=r.player
    left join public.player_photo_assets a on a.id=r.asset
    where p.photo_url is distinct from '/api/player-photos/avatar/'||r.asset
       or p.original_photo_url is not null or a.state is distinct from 'bound'
       or a.player_id is distinct from r.player
  ) then raise exception 'unverified receipt'; end if;
  if exists(select from public.players where photo_url like '%/storage/v1/object/public/logos/players/%'
     or original_photo_url like '%/storage/v1/object/public/logos/players/%')
     then raise exception 'legacy references remain'; end if;
end $$;
drop trigger i4d_guard on public.player_photo_assets;
drop trigger i4d_guard on public.players;
drop trigger i4d_guard on public.delegate_change_requests;
drop trigger i4d_guard on storage.buckets;
create or replace function app_private.i4d_guard() returns trigger
language plpgsql security definer set search_path='' as $guard$
declare r jsonb;
begin
  foreach r in array array[to_jsonb(old),to_jsonb(new)] loop
    if r->>'bucket_id'='logos' and coalesce(r->>'name',r->>'key') like 'players/%' then
      raise exception 'legacy photos paused';
    end if;
  end loop;
  if tg_op='DELETE' then return old; end if;
  return new;
end
$guard$;
revoke all on app_private.i4d_receipt from service_role;
drop table app_private.i4d_window;
commit;
