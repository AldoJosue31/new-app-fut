-- Close legacy logos cross-league INSERT weakness without interrupting C1 uploads.
-- On INSERT, Storage sets NEW.owner_id = auth.uid()::text, so passing owner_id to
-- can_manage_logo_path() previously bypassed league/team path validation.
-- Passing NULL enforces explicit league/team/delegate-request path ownership for all
-- legitimate C1 upload paths while keeping owner_id fallback on SELECT/UPDATE/DELETE
-- for pre-existing legacy objects.
begin;
set local lock_timeout = '5s';

drop policy if exists "logos_insert_scoped" on storage.objects;
create policy "logos_insert_scoped"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'logos'
  and app_private.can_manage_logo_path(name, null)
);

commit;
