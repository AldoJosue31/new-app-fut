-- Pre-binding reversal only. DDL rollback leaves every guard in place on error.
begin;
set local lock_timeout='3s';
set local statement_timeout='12s';
lock table app_private.i4d_window in access exclusive mode;
do $$
begin
  if exists(select from app_private.i4d_receipt) or exists(
    select from public.players where photo_url like '/api/player-photos/%'
    or original_photo_url like '/api/player-photos/%'
  ) then raise exception 'private references exist - retain recovery'; end if;
end $$;
drop trigger i4d_guard on public.player_photo_assets;
drop trigger i4d_guard on public.players;
drop trigger i4d_guard on public.delegate_change_requests;
drop trigger i4d_guard on storage.s3_multipart_uploads_parts;
drop trigger i4d_guard on storage.s3_multipart_uploads;
drop trigger i4d_guard on storage.buckets;
drop trigger i4d_guard on storage.objects;
drop function app_private.i4d_guard();
drop table app_private.i4d_receipt,app_private.i4d_window;
commit;
