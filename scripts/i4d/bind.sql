-- One statement packet per group. The adapter substitutes one base64 JSON literal.
begin;
set local lock_timeout='2s';
set local statement_timeout='8s';
set local timezone='UTC';
set local role service_role;
do $bind$
declare
  doc jsonb := convert_from(decode('__PACKET__','base64'),'UTF8')::jsonb;
  aid uuid := (doc->>'asset')::uuid;
  pid bigint := (doc->>'player')::bigint;
  tid bigint := (doc->>'team')::bigint;
  league bigint := (doc->>'league')::bigint;
  avatar text := '/api/player-photos/avatar/'||aid;
  fingerprint text := encode(sha256(convert_to(doc::text,'UTF8')),'hex');
  p public.players%rowtype;
  a public.player_photo_assets%rowtype;
  receipt app_private.i4d_receipt%rowtype;
  item jsonb;
  before_sha text;
  deadline timestamptz;
begin
  if session_user <> 'postgres' or current_user <> 'service_role' or auth.uid() is not null then
    raise exception 'invalid migration identity';
  end if;
  -- SELECT holds ACCESS SHARE until COMMIT, fencing the ACCESS EXCLUSIVE reversal.
  select expires_at into strict deadline from app_private.i4d_window;
  if clock_timestamp() >= deadline then raise exception 'window closed'; end if;
  if (select count(*) from pg_trigger where tgname='i4d_guard' and tgenabled in ('O','A')
      and tgfoid='app_private.i4d_guard()'::regprocedure and tgrelid in
      ('public.players'::regclass,'public.player_photo_assets'::regclass,'public.delegate_change_requests'::regclass,
       'storage.objects'::regclass,'storage.buckets'::regclass,'storage.s3_multipart_uploads'::regclass,
       'storage.s3_multipart_uploads_parts'::regclass)) <> 7 then raise exception 'incomplete pause'; end if;
  select * into strict p from public.players where id=pid for update;
  perform 1 from public.teams t join public.divisions d on t.division_id=d.id
    where t.id=p.team_id and t.id=tid and d.league_id=league for share of t,d;
  if not found then raise exception 'scope conflict'; end if;
  if exists(select from public.delegate_change_requests where status='pending' and entity_type='player'
            and payload ?| array['photo_url','original_photo_url']) then raise exception 'pending photos'; end if;
  for item in select value from jsonb_array_elements(doc->'files') loop
    perform 1 from storage.objects o where o.bucket_id=item->>'bucket'
      and encode(sha256(convert_to(o.name,'UTF8')),'hex')=item->>'keySha'
      and o.version::text=item->>'version' and o.metadata->>'size'=item->>'size'
      and o.metadata->>'mimetype'=item->>'mime' for share;
    if not found then raise exception 'storage conflict'; end if;
  end loop;
  before_sha := encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex');
  select * into receipt from app_private.i4d_receipt where asset=aid or player=pid;
  if found then
    if receipt.asset<>aid or receipt.player<>pid or receipt.packet_sha<>fingerprint
       or receipt.after_sha<>before_sha then raise exception 'replay conflict'; end if;
  else
    if before_sha is distinct from doc->>'rowSha'
       or encode(sha256(convert_to(p.photo_url,'UTF8')),'hex') is distinct from doc->>'photoSha'
       or encode(sha256(convert_to(p.original_photo_url,'UTF8')),'hex') is distinct from doc->>'oldOriginalSha'
       or p.photo_url is null or p.photo_url like '/api/player-photos/%'
       or exists(select from public.player_photo_assets where id=aid or (player_id=pid and state in ('bound','staged','proposal')))
       then raise exception 'player or asset conflict'; end if;
    perform set_config('i4d.asset',aid::text,true);
    insert into public.player_photo_assets(id,team_id,league_id,player_id,state,expected_avatar,crop_sha,original_sha,original_mime)
      values(aid,tid,league,pid,'staged',p.photo_url,doc->>'cropSha',doc->>'originalSha',doc->>'originalMime');
    update public.players set photo_url=avatar,original_photo_url=null
      where id=pid and team_id=tid and photo_url=p.photo_url and original_photo_url is not distinct from p.original_photo_url;
    if not found then raise exception 'lost player'; end if;
    select * into strict p from public.players where id=pid;
    insert into app_private.i4d_receipt values(aid,pid,fingerprint,encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex'));
  end if;
  select * into strict a from public.player_photo_assets where id=aid for share;
  if p.photo_url is distinct from avatar or p.original_photo_url is not null or p.team_id<>tid
     or a.state<>'bound' or a.player_id is distinct from pid or a.team_id<>tid or a.league_id<>league
     or a.expected_avatar is not null or a.created_by is not null or a.published_for is not null
     or a.approved_by is not null or a.approved_at is not null
     or a.crop_sha is distinct from doc->>'cropSha' or a.original_sha is distinct from doc->>'originalSha'
     or a.original_mime is distinct from doc->>'originalMime' or clock_timestamp() >= deadline
     then raise exception 'binding verification failed'; end if;
end
$bind$;
select 'i4d-verified' as outcome;
commit;
