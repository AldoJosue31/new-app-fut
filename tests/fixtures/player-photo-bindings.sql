begin;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
-- Use owner privileges only to seed synthetic rows. The trigger checks auth.uid.
insert into players(id,team_id,photo_url,original_photo_url) values(42,17,'old','old-source');
update players set photo_url='legacy' where id=42;
insert into public.player_photo_assets(id,team_id,league_id,player_id,created_by,state,expected_avatar,crop_sha)
select ('a0000000-0000-4000-8000-00000000000'||i)::uuid,17,1,42,auth.uid(),'staged','legacy',repeat('a',64)
from generate_series(1,2) i;
do $$
declare
  first_url text := '/api/player-photos/avatar/a0000000-0000-4000-8000-000000000001';
  stale text := '/api/player-photos/avatar/a0000000-0000-4000-8000-000000000002';
  proposal text := '/api/player-photos/avatar/a0000000-0000-4000-8000-000000000003';
  delegate_id uuid := '00000000-0000-4000-8000-000000000002';
begin
  begin
    insert into players(id,team_id,photo_url) values (43,18,first_url);
    raise exception 'wrong team accepted' using errcode='23514';
  exception when raise_exception then null; end;
  update players set photo_url=first_url,original_photo_url=null where id=42;
  assert exists(select from player_photo_assets where state='bound' and player_id=42);
  begin
    update players set photo_url=stale where id=42;
    raise exception 'stale write accepted' using errcode='23514';
  exception when raise_exception then null; end;
  update player_photo_assets set published_for=1,approved_by=auth.uid(),approved_at=now() where state='bound';
  update players set is_active=false where id=42;
  assert not exists(select from player_photo_assets where published_for is not null);
  begin
    update players set team_id=18 where id=42;
    raise exception 'transfer accepted' using errcode='23514';
  exception when raise_exception then null; end;
  insert into player_photo_assets(id,team_id,league_id,player_id,created_by,state,expected_avatar,crop_sha)
  values('a0000000-0000-4000-8000-000000000003',17,1,42,delegate_id,'proposal',first_url,repeat('b',64));
  begin
    update players set photo_url=proposal where id=42;
    raise exception 'missing request accepted' using errcode='23514';
  exception when raise_exception then null; end;
  insert into delegate_change_requests values (1,17,delegate_id,'player','pending',jsonb_build_object('photo_url',proposal));
  update profiles set is_deleted=true where id=delegate_id;
  begin
    update players set photo_url=proposal where id=42;
    raise exception 'deleted submitter accepted' using errcode='23514';
  exception when raise_exception then null; end;
  update profiles set is_deleted=false where id=delegate_id;
  update players set photo_url=proposal where id=42;
  assert (select count(*) from player_photo_assets where state='retired')=1;
  update players set photo_url=null where id=42;
  begin
    update players set photo_url='legacy' where id=42;
    raise exception 'downgrade accepted' using errcode='23514';
  exception when raise_exception then null; end;
  delete from players where id=42;
  assert (select count(*) from player_photo_assets where state='retired')=2;
  assert not has_table_privilege('authenticated','public.player_photo_assets','select');
  assert not has_table_privilege('anon','public.player_photo_assets','insert');
  assert not has_function_privilege('authenticated','public.consume_photo_rate_limit(text,text)','EXECUTE');
  assert not has_function_privilege('anon','public.consume_photo_rate_limit(text,text)','EXECUTE');
  assert not has_table_privilege('authenticated','app_private.photo_rate_limit_windows','select');
  assert not has_table_privilege('anon','app_private.photo_rate_limit_windows','select');
end;
$$;
-- Verify distributed PostgreSQL rate limiter as service_role.
set role service_role;
do $$
declare
  r record;
  i integer;
begin
  for i in 1..20 loop
    select * into r from public.consume_photo_rate_limit('user:00000000-0000-4000-8000-000000000001','photo-upload');
    assert r.allowed is true;
    assert r.remaining = 20 - i;
  end loop;
  select * into r from public.consume_photo_rate_limit('user:00000000-0000-4000-8000-000000000001','photo-upload');
  assert r.allowed is false and r.remaining = 0 and r.retry_after_seconds >= 1;
  -- Separate revoke scope remains allowed even after upload quota is exhausted.
  select * into r from public.consume_photo_rate_limit('user:00000000-0000-4000-8000-000000000001','photo-revoke');
  assert r.allowed is true and r.remaining = 59;
  begin
    perform * from public.consume_photo_rate_limit('user:00000000-0000-4000-8000-000000000001','invalid-scope');
    raise exception 'invalid scope accepted' using errcode='23514';
  exception when invalid_parameter_value then null; end;
end;
$$;
reset role;
-- Service-role offline migration binding (created_by is null, auth.uid() is null).
insert into players(id,team_id,first_name,last_name,dorsal,photo_url,original_photo_url)
values(44,17,'Ana','Lopez',9,'https://local.invalid/storage/v1/object/public/logos/players/1/17/44/crop.webp','https://local.invalid/storage/v1/object/public/logos/players/1/17/44/original.webp');
insert into match_events(id,match_id,player_id,event_type) values(1,1,44,'gol');
update tournaments set is_public=true,is_goleadores_public=true where id=1;
-- Public tournament alone must NOT expose legacy photo_url via direct anon RPC.
set role anon;
do $$
declare
  b jsonb;
begin
  b := public.get_public_tournament_bundle(1);
  assert (b->>'success')::boolean;
  assert (b->'scorers'->0->>'photo_url') is null;
  assert (b->'goal_events'->0->'players'->>'photo_url') is null;
  assert (b->'teams'->0->>'logo_url') like '%/logos/teams/1/17/logo.webp';
end;
$$;
reset role;
-- Migrate player 44 as service_role with created_by = null.
reset request.jwt.claim.sub;
set role service_role;
insert into public.player_photo_assets(id,team_id,league_id,player_id,created_by,state,expected_avatar,crop_sha,original_sha,original_mime)
values('a0000000-0000-4000-8000-000000000044',17,1,44,null,'staged',
  'https://local.invalid/storage/v1/object/public/logos/players/1/17/44/crop.webp',
  repeat('c',64),repeat('d',64),'image/webp');
update players set photo_url='/api/player-photos/avatar/a0000000-0000-4000-8000-000000000044',original_photo_url=null where id=44;
-- Still unapproved: anon RPC must still return photo_url = null (not even /avatar/<uuid>).
reset role;
set role anon;
do $$
declare
  b jsonb;
begin
  b := public.get_public_tournament_bundle(1);
  assert (b->'scorers'->0->>'photo_url') is null;
  assert (b->'goal_events'->0->'players'->>'photo_url') is null;
end;
$$;
reset role;
-- Explicit publication approval for tournament 1 -> anon RPC returns /published/<uuid>.
set role service_role;
update public.player_photo_assets set published_for=1,approved_by='00000000-0000-4000-8000-000000000001',approved_at=now()
where id='a0000000-0000-4000-8000-000000000044';
reset role;
set role anon;
do $$
declare
  b jsonb;
begin
  b := public.get_public_tournament_bundle(1);
  assert (b->'scorers'->0->>'photo_url') = '/api/player-photos/published/a0000000-0000-4000-8000-000000000044';
  assert (b->'goal_events'->0->'players'->>'photo_url') = '/api/player-photos/published/a0000000-0000-4000-8000-000000000044';
end;
$$;
reset role;
-- Revocation -> anon RPC immediately returns null again.
set role service_role;
update public.player_photo_assets set published_for=null,approved_by=null,approved_at=null
where id='a0000000-0000-4000-8000-000000000044';
reset role;
set role anon;
do $$
declare
  b jsonb;
begin
  b := public.get_public_tournament_bundle(1);
  assert (b->'scorers'->0->>'photo_url') is null;
  assert (b->'goal_events'->0->'players'->>'photo_url') is null;
end;
$$;
reset role;
-- Second delegate on same team 17 cannot bind delegate 1's proposal.
insert into player_photo_assets(id,team_id,league_id,player_id,created_by,state,expected_avatar,crop_sha)
values('a0000000-0000-4000-8000-000000000045',17,1,44,'00000000-0000-4000-8000-000000000002','proposal',
  '/api/player-photos/avatar/a0000000-0000-4000-8000-000000000044',repeat('e',64));
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000005';
do $$
begin
  begin
    update players set photo_url='/api/player-photos/avatar/a0000000-0000-4000-8000-000000000045' where id=44;
    raise exception 'second delegate bound peer proposal' using errcode='23514';
  exception when raise_exception then null; end;
end;
$$;
insert into storage.objects values ('player-photos','originals/test');
grant usage on schema storage to anon;
grant select,insert,delete,update on storage.objects to anon;
create policy broad_fixture on storage.objects to anon using(true) with check(true);
set role anon;
do $$
begin
  assert not exists(select from storage.objects where bucket_id='player-photos');
  assert not exists(select from storage.buckets where id='player-photos');
  delete from storage.objects where bucket_id='player-photos';
  assert not found;
end;
$$;
reset role;
set role authenticated;
do $$
begin
  assert not exists(select from storage.objects where bucket_id='player-photos');
  assert not exists(select from storage.buckets where id='player-photos');
  update storage.objects set name='replaced' where bucket_id='player-photos';
  assert not found;
end;
$$;
rollback;
