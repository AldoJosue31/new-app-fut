-- Run after migrations against an isolated database. This script is read-only.
do $$
declare
  v_relation text;
  v_policy_count integer;
  v_is_security_definer boolean;
  v_function_config text[];
  v_function_definition text;
  v_column text;
begin
  foreach v_relation in array array[
    'account_security_notifications', 'admin_users', 'app_config',
    'categories', 'courts', 'delegate_account_audit_logs',
    'delegate_change_requests', 'delegate_invitations', 'divisions',
    'estadisticas', 'jornadas', 'league_admins', 'leagues',
    'manager_invitations', 'match_events', 'matches', 'players', 'profiles',
    'referees', 'team_delegates', 'teams', 'tournaments',
    'view_clasificacion', 'view_goleadores'
  ]
  loop
    if has_table_privilege('anon', format('public.%I', v_relation), 'SELECT')
       or has_table_privilege('anon', format('public.%I', v_relation), 'INSERT')
       or has_table_privilege('anon', format('public.%I', v_relation), 'UPDATE')
       or has_table_privilege('anon', format('public.%I', v_relation), 'DELETE')
       or has_table_privilege('anon', format('public.%I', v_relation), 'TRUNCATE')
       or has_table_privilege('anon', format('public.%I', v_relation), 'REFERENCES')
       or has_table_privilege('anon', format('public.%I', v_relation), 'TRIGGER') then
      raise exception 'anon still has a table privilege on public.%', v_relation;
    end if;
  end loop;

  select count(*)
  into v_policy_count
  from pg_policies
  where schemaname = 'public'
    and tablename = any(array[
      'leagues', 'divisions', 'courts', 'tournaments',
      'jornadas', 'matches', 'match_events'
    ])
    and cmd = 'SELECT'
    and 'public' = any(roles)
    and trim(coalesce(qual, '')) = 'true';

  if v_policy_count <> 0 then
    raise exception 'Found % unconditional public SELECT policies', v_policy_count;
  end if;

  if has_function_privilege('anon', 'public.consume_edge_rate_limit(text)', 'EXECUTE') then
    raise exception 'anon can execute the authenticated rate limiter';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.consume_edge_rate_limit(text)',
    'EXECUTE'
  ) then
    raise exception 'authenticated cannot execute the rate limiter';
  end if;

  if not has_function_privilege(
    'anon',
    'public.get_public_tournament_bundle(bigint)',
    'EXECUTE'
  ) then
    raise exception 'public tournament RPC is no longer available to anon';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.get_public_tournament_bundle(bigint)',
    'EXECUTE'
  ) then
    raise exception 'public tournament RPC is no longer available to authenticated';
  end if;

  if has_function_privilege(
    'public',
    'public.get_public_tournament_bundle(bigint)',
    'EXECUTE'
  ) or has_function_privilege(
    'service_role',
    'public.get_public_tournament_bundle(bigint)',
    'EXECUTE'
  ) then
    raise exception 'public.get_public_tournament_bundle must not grant EXECUTE to PUBLIC or service_role';
  end if;

  select p.prosecdef, p.proconfig, pg_get_functiondef(p.oid)
  into strict v_is_security_definer, v_function_config, v_function_definition
  from pg_proc p
  where p.oid = 'public.get_public_tournament_bundle(bigint)'::regprocedure;

  if v_is_security_definer is distinct from false
     or not coalesce('search_path=""' = any(v_function_config), false)
     or position('app_private.get_public_tournament_bundle(' in lower(v_function_definition)) = 0 then
    raise exception 'public.get_public_tournament_bundle must be SECURITY INVOKER with empty search_path delegating to app_private';
  end if;

  select p.prosecdef, p.proconfig, pg_get_functiondef(p.oid)
  into strict v_is_security_definer, v_function_config, v_function_definition
  from pg_proc p
  where p.oid = 'app_private.get_public_tournament_bundle(bigint)'::regprocedure;

  if v_is_security_definer is distinct from true
     or not coalesce('search_path=""' = any(v_function_config), false)
     or has_function_privilege('public', 'app_private.get_public_tournament_bundle(bigint)', 'EXECUTE')
     or has_function_privilege('service_role', 'app_private.get_public_tournament_bundle(bigint)', 'EXECUTE')
     or not has_function_privilege('anon', 'app_private.get_public_tournament_bundle(bigint)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'app_private.get_public_tournament_bundle(bigint)', 'EXECUTE')
     or position('is_public is true' in lower(v_function_definition)) = 0
     or position('el acceso publico esta desactivado' in lower(v_function_definition)) > 0
     or position('''locked''' in lower(v_function_definition)) > 0 then
    raise exception 'app_private.get_public_tournament_bundle violates SEC-RPC-01 anti-enumeration or ACL invariants';
  end if;

  select p.prosecdef, p.proconfig
  into strict v_is_security_definer, v_function_config
  from pg_proc p
  where p.oid = 'app_private.published_player_photo_url(bigint,bigint)'::regprocedure;

  if v_is_security_definer is distinct from true
     or not coalesce('search_path=""' = any(v_function_config), false)
     or has_function_privilege('public', 'app_private.published_player_photo_url(bigint,bigint)', 'EXECUTE')
     or has_function_privilege('anon', 'app_private.published_player_photo_url(bigint,bigint)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app_private.published_player_photo_url(bigint,bigint)', 'EXECUTE')
     or has_function_privilege('service_role', 'app_private.published_player_photo_url(bigint,bigint)', 'EXECUTE') then
    raise exception 'app_private.published_player_photo_url must remain restricted to owner with empty search_path';
  end if;

  if has_function_privilege(
    'anon',
    'app_private.can_read_match_event(bigint)',
    'EXECUTE'
  ) then
    raise exception 'anon can execute the private match-event authorization helper';
  end if;

  if not has_function_privilege(
    'authenticated',
    'app_private.can_read_match_event(bigint)',
    'EXECUTE'
  ) then
    raise exception 'authenticated cannot evaluate the match-events read policy';
  end if;

  select count(*)
  into v_policy_count
  from pg_policies
  where schemaname = 'public'
    and tablename = 'match_events'
    and policyname = 'scoped_authenticated_read'
    and cmd = 'SELECT'
    and 'authenticated' = any(roles)
    and qual = 'app_private.can_read_match_event(match_id)';

  if v_policy_count <> 1 then
    raise exception 'match_events is not using the optimized scoped read policy';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'matches'
      and column_name = 'result_revision'
      and is_nullable = 'NO'
  ) then
    raise exception 'matches.result_revision is missing or nullable';
  end if;

  if has_function_privilege(
    'anon',
    'public.save_match_result_atomic(bigint, bigint, jsonb, jsonb)',
    'EXECUTE'
  ) then
    raise exception 'anon can save match results atomically';
  end if;

  if has_function_privilege(
    'service_role',
    'public.save_match_result_atomic(bigint, bigint, jsonb, jsonb)',
    'EXECUTE'
  ) then
    raise exception 'service_role has unnecessary EXECUTE on public.save_match_result_atomic';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.save_match_result_atomic(bigint, bigint, jsonb, jsonb)',
    'EXECUTE'
  ) then
    raise exception 'authenticated cannot save match results atomically';
  end if;

  if has_function_privilege(
    'anon',
    'public.clear_tournament_results_atomic(bigint)',
    'EXECUTE'
  ) then
    raise exception 'anon can clear tournament results atomically';
  end if;

  if has_function_privilege(
    'service_role',
    'public.clear_tournament_results_atomic(bigint)',
    'EXECUTE'
  ) then
    raise exception 'service_role has unnecessary EXECUTE on public.clear_tournament_results_atomic';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.clear_tournament_results_atomic(bigint)',
    'EXECUTE'
  ) then
    raise exception 'authenticated cannot clear tournament results atomically';
  end if;

  select p.prosecdef, p.proconfig, pg_get_functiondef(p.oid)
  into v_is_security_definer, v_function_config, v_function_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.oid =
      'public.save_match_result_atomic(bigint, bigint, jsonb, jsonb)'::regprocedure;

  if v_is_security_definer is distinct from false then
    raise exception 'public.save_match_result_atomic must be a SECURITY INVOKER wrapper';
  end if;

  if not coalesce('search_path=""' = any(v_function_config), false) then
    raise exception 'public.save_match_result_atomic must pin an empty search_path';
  end if;

  if position('result_approval.save_match_result_atomic_gated(' in lower(v_function_definition)) = 0 then
    raise exception 'public.save_match_result_atomic must delegate to result_approval.save_match_result_atomic_gated';
  end if;

  select p.prosecdef, p.proconfig, pg_get_functiondef(p.oid)
  into strict v_is_security_definer, v_function_config, v_function_definition
  from pg_proc p
  where p.oid = 'result_approval.save_match_result_atomic_gated(bigint,bigint,jsonb,jsonb)'::regprocedure;

  if v_is_security_definer is distinct from true
     or not coalesce('search_path=""' = any(v_function_config), false) then
    raise exception 'Invalid gated function configuration for save_match_result_atomic_gated';
  end if;

  if position('result_approval.save_match_result_atomic(' in lower(v_function_definition)) = 0
     or position('app_private.is_active_user' in lower(v_function_definition)) = 0
     or position('public.league_admins' in lower(v_function_definition)) = 0
     or position('result_approval.is_enabled' in lower(v_function_definition)) = 0
     or position('result_approval_required' in lower(v_function_definition)) = 0
     or not has_function_privilege('authenticated', 'result_approval.save_match_result_atomic_gated(bigint,bigint,jsonb,jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'result_approval.save_match_result_atomic_gated(bigint,bigint,jsonb,jsonb)', 'EXECUTE')
     or has_function_privilege('service_role', 'result_approval.save_match_result_atomic_gated(bigint,bigint,jsonb,jsonb)', 'EXECUTE') then
    raise exception 'Invalid gated approval boundary for save_match_result_atomic_gated';
  end if;

  if has_function_privilege('authenticated', 'result_approval.save_match_result_atomic(bigint,bigint,jsonb,jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'result_approval.save_match_result_atomic(bigint,bigint,jsonb,jsonb)', 'EXECUTE')
     or has_function_privilege('service_role', 'result_approval.save_match_result_atomic(bigint,bigint,jsonb,jsonb)', 'EXECUTE') then
    raise exception 'Raw result_approval.save_match_result_atomic must not be executable by API roles';
  end if;

  select p.prosecdef, p.proconfig, pg_get_functiondef(p.oid)
  into strict v_is_security_definer, v_function_config, v_function_definition
  from pg_proc p where p.oid = 'result_approval.save_match_result_atomic(bigint,bigint,jsonb,jsonb)'::regprocedure;
  if not v_is_security_definer or not coalesce('search_path=""' = any(v_function_config), false) then
    raise exception 'Invalid private function configuration for save_match_result_atomic';
  end if;

  if position('for update of m' in lower(v_function_definition)) = 0
     or position('result_revision' in lower(v_function_definition)) = 0
     or position('delete from public.match_events' in lower(v_function_definition)) = 0
     or position('auth.uid' in lower(v_function_definition)) = 0
     or position('app_private.is_active_user' in lower(v_function_definition)) = 0
     or position('public.league_admins' in lower(v_function_definition)) = 0
     or position('for share' in lower(v_function_definition)) = 0 then
    raise exception 'save_match_result_atomic no longer locks, authorizes, and replaces the result atomically';
  end if;

  if position(
    'app_private.is_active_user' in substring(
      lower(v_function_definition)
      from position('for update of m' in lower(v_function_definition))
    )
  ) = 0
     or position(
       'public.league_admins' in substring(
         lower(v_function_definition)
         from position('for update of m' in lower(v_function_definition))
       )
     ) = 0 then
    raise exception 'save_match_result_atomic does not reauthorize after waiting for the row lock';
  end if;

  select p.prosecdef, p.proconfig, pg_get_functiondef(p.oid)
  into v_is_security_definer, v_function_config, v_function_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.oid = 'public.clear_tournament_results_atomic(bigint)'::regprocedure;

  if v_is_security_definer is distinct from false then
    raise exception 'public.clear_tournament_results_atomic must be a SECURITY INVOKER wrapper';
  end if;

  if not coalesce('search_path=""' = any(v_function_config), false) then
    raise exception 'public.clear_tournament_results_atomic must pin an empty search_path';
  end if;

  if position('result_approval.clear_tournament_results_atomic_gated(' in lower(v_function_definition)) = 0 then
    raise exception 'public.clear_tournament_results_atomic must delegate to result_approval.clear_tournament_results_atomic_gated';
  end if;

  select p.prosecdef, p.proconfig, pg_get_functiondef(p.oid)
  into strict v_is_security_definer, v_function_config, v_function_definition
  from pg_proc p
  where p.oid = 'result_approval.clear_tournament_results_atomic_gated(bigint)'::regprocedure;

  if v_is_security_definer is distinct from true
     or not coalesce('search_path=""' = any(v_function_config), false) then
    raise exception 'Invalid gated function configuration for clear_tournament_results_atomic_gated';
  end if;

  if position('result_approval.clear_tournament_results_atomic(' in lower(v_function_definition)) = 0
     or position('app_private.is_active_user' in lower(v_function_definition)) = 0
     or position('public.league_admins' in lower(v_function_definition)) = 0
     or position('result_approval.is_enabled' in lower(v_function_definition)) = 0
     or position('result_approval_required' in lower(v_function_definition)) = 0
     or not has_function_privilege('authenticated', 'result_approval.clear_tournament_results_atomic_gated(bigint)', 'EXECUTE')
     or has_function_privilege('anon', 'result_approval.clear_tournament_results_atomic_gated(bigint)', 'EXECUTE')
     or has_function_privilege('service_role', 'result_approval.clear_tournament_results_atomic_gated(bigint)', 'EXECUTE') then
    raise exception 'Invalid gated approval boundary for clear_tournament_results_atomic_gated';
  end if;

  if has_function_privilege('authenticated', 'result_approval.clear_tournament_results_atomic(bigint)', 'EXECUTE')
     or has_function_privilege('anon', 'result_approval.clear_tournament_results_atomic(bigint)', 'EXECUTE')
     or has_function_privilege('service_role', 'result_approval.clear_tournament_results_atomic(bigint)', 'EXECUTE') then
    raise exception 'Raw result_approval.clear_tournament_results_atomic must not be executable by API roles';
  end if;

  select p.prosecdef, p.proconfig, pg_get_functiondef(p.oid)
  into strict v_is_security_definer, v_function_config, v_function_definition
  from pg_proc p where p.oid = 'result_approval.clear_tournament_results_atomic(bigint)'::regprocedure;
  if not v_is_security_definer or not coalesce('search_path=""' = any(v_function_config), false) then
    raise exception 'Invalid private function configuration for clear_tournament_results_atomic';
  end if;

  if position('for update of m' in lower(v_function_definition)) = 0
     or position('delete from public.match_events' in lower(v_function_definition)) = 0
     or position('result_revision' in lower(v_function_definition)) = 0
     or position('auth.uid' in lower(v_function_definition)) = 0
     or position('app_private.is_active_user' in lower(v_function_definition)) = 0
     or position('public.league_admins' in lower(v_function_definition)) = 0
     or position('for share' in lower(v_function_definition)) = 0 then
    raise exception 'clear_tournament_results_atomic no longer locks, authorizes, and resets each match atomically';
  end if;

  if position(
    'app_private.is_active_user' in substring(
      lower(v_function_definition)
      from position('for update of m' in lower(v_function_definition))
    )
  ) = 0
     or position(
       'public.league_admins' in substring(
         lower(v_function_definition)
         from position('for update of m' in lower(v_function_definition))
       )
     ) = 0 then
    raise exception 'clear_tournament_results_atomic does not reauthorize after waiting for row locks';
  end if;

  if has_table_privilege('authenticated', 'public.matches', 'UPDATE')
     or has_table_privilege('authenticated', 'public.matches', 'TRUNCATE') then
    raise exception 'authenticated can mutate or truncate matches directly instead of using the atomic result RPC';
  end if;

  if not has_table_privilege('authenticated', 'public.matches', 'DELETE') then
    raise exception 'authenticated cannot remove an eligible fixture';
  end if;

  foreach v_column in array array[
    'jornada_id', 'team1_id', 'team2_id', 'referee_id', 'court_id',
    'date', 'status', 'observations'
  ]
  loop
    if not has_column_privilege('authenticated', 'public.matches', v_column, 'INSERT') then
      raise exception 'authenticated cannot insert fixture column public.matches.%', v_column;
    end if;
  end loop;

  foreach v_column in array array[
    'goals1', 'goals2', 'puntos1', 'puntos2', 'mvp_player_id', 'result_revision'
  ]
  loop
    if has_column_privilege('authenticated', 'public.matches', v_column, 'INSERT') then
      raise exception 'authenticated can insert result column public.matches.% directly', v_column;
    end if;
  end loop;

  for v_column in
    select column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'matches'
  loop
    if has_column_privilege('authenticated', 'public.matches', v_column, 'UPDATE') then
      raise exception 'authenticated can update public.matches.% directly', v_column;
    end if;
  end loop;

  if has_table_privilege('authenticated', 'public.match_events', 'INSERT')
     or has_table_privilege('authenticated', 'public.match_events', 'UPDATE')
     or has_table_privilege('authenticated', 'public.match_events', 'DELETE')
     or has_table_privilege('authenticated', 'public.match_events', 'TRUNCATE')
     or not has_table_privilege('authenticated', 'public.match_events', 'SELECT') then
    raise exception 'authenticated match-event privileges do not require the atomic result RPC';
  end if;

  for v_column in
    select column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'match_events'
  loop
    if has_column_privilege('authenticated', 'public.match_events', v_column, 'INSERT')
       or has_column_privilege('authenticated', 'public.match_events', v_column, 'UPDATE') then
      raise exception 'authenticated can mutate public.match_events.% directly', v_column;
    end if;
  end loop;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'matches'
      and policyname = 'matches_direct_fixture_insert_guard'
      and cmd = 'INSERT'
      and permissive = 'RESTRICTIVE'
      and 'authenticated' = any(roles)
      and lower(coalesce(with_check, '')) like '%status%'
      and lower(coalesce(with_check, '')) like '%goals1%'
      and lower(coalesce(with_check, '')) like '%goals2%'
      and lower(coalesce(with_check, '')) like '%puntos1%'
      and lower(coalesce(with_check, '')) like '%puntos2%'
      and lower(coalesce(with_check, '')) like '%mvp_player_id%'
      and lower(coalesce(with_check, '')) like '%result_revision%'
  ) then
    raise exception 'matches direct fixture INSERT guard is missing or permissive';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'matches'
      and policyname = 'matches_direct_fixture_delete_guard'
      and cmd = 'DELETE'
      and permissive = 'RESTRICTIVE'
      and 'authenticated' = any(roles)
      and lower(coalesce(qual, '')) like '%status%'
      and lower(coalesce(qual, '')) like '%goals1%'
      and lower(coalesce(qual, '')) like '%goals2%'
      and lower(coalesce(qual, '')) like '%puntos1%'
      and lower(coalesce(qual, '')) like '%puntos2%'
      and lower(coalesce(qual, '')) like '%mvp_player_id%'
      and lower(coalesce(qual, '')) like '%match_events%'
      and lower(coalesce(qual, '')) like '%confirmada%'
      and lower(coalesce(qual, '')) like '%finalizada%'
  ) then
    raise exception 'matches direct fixture DELETE guard is missing or permissive';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'jornadas'
      and policyname = 'jornadas_direct_clean_delete_guard'
      and cmd = 'DELETE'
      and permissive = 'RESTRICTIVE'
      and 'authenticated' = any(roles)
      and lower(coalesce(qual, '')) like '%matches%'
      and lower(coalesce(qual, '')) like '%match_events%'
      and lower(coalesce(qual, '')) like '%confirmada%'
      and lower(coalesce(qual, '')) like '%finalizada%'
  ) then
    raise exception 'jornadas direct DELETE guard is missing or permissive';
  end if;
end;
$$;
