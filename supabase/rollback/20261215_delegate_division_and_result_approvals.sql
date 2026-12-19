begin;

-- Stop writes from the mobile workflow before restoring the legacy RPCs.
revoke usage on schema result_approval from public, anon, authenticated, service_role;
revoke all on all functions in schema result_approval from public, anon, authenticated, service_role;

do $$
begin
  execute replace(pg_get_functiondef('result_approval.save_match_result_atomic(bigint,bigint,jsonb,jsonb)'::regprocedure),
    'FUNCTION result_approval.save_match_result_atomic(', 'FUNCTION public.save_match_result_atomic(');
  execute replace(pg_get_functiondef('result_approval.clear_tournament_results_atomic(bigint)'::regprocedure),
    'FUNCTION result_approval.clear_tournament_results_atomic(', 'FUNCTION public.clear_tournament_results_atomic(');
end;
$$;

drop function public.get_division_board(bigint);
drop function public.get_division_team_players(bigint);
drop function public.get_result_approval(bigint);
drop function public.assign_result_referee(bigint,bigint,bigint);
drop function public.set_referee_pin(bigint,text);
drop function public.submit_result_proposal(bigint,jsonb,jsonb,text,bigint);
drop function public.respond_result_proposal(uuid,text,text);
drop function public.referee_validate_result_proposal(uuid,text,text);
drop function public.resolve_result_proposal(uuid,text,text);

-- Preserve any proposals and votes. Detach archived records from live deletions.
alter table result_approval.proposals drop constraint proposals_match_id_fkey;
alter table result_approval.enabled_tournaments drop constraint enabled_tournaments_tournament_id_fkey;
alter table result_approval.referee_pins drop constraint referee_pins_referee_id_fkey;
alter schema result_approval rename to result_approval_archive_20261215;

notify pgrst, 'reload schema';
commit;
