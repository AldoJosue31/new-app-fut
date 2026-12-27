# Bracket Unity — I5-A: SQL RPC Authorization Hardening

## Checkpoint Status

- **Phase**: I5-A complete locally (no production changes applied)
- **Branch**: `security/i5-rpc-authorization`
- **Worktree**: `C:\Users\Aldo\Documents\Proyectos\New-App-Fut\new-app-fut-i5`
- **Base commit (`origin/main`)**: `3777a822bf40c6ae74e0e2ec2e56dbf79bf17bb8`
- **Supabase project (read-only inspected)**: `onctxrztfpkijuawqqmo`
- **Production URL**: `https://futbolapp.vercel.app`
- **Active writer deployment**: `dpl_HqoxNhXind9TVhwCTx8pUh8vSzHX`
- **Recovery deployment**: `dpl_6z6TTdLSXXEJrtcCi1VFxFcF2a4A`
- **I4 status**: Unchanged and not reopened.

---

## 1. Vulnerability Assessment

Two active Supabase Security Advisor warnings (`0029_authenticated_security_definer_function_executable`, level `WARN`) were inspected against production definitions, ownership, grants, `search_path`, triggers, RLS, and repository callers:

1. `public.clear_tournament_results_atomic(p_tournament_id bigint)`
   - Production state: `owner=postgres`, `prosecdef=true`, `search_path=""`, `acl={postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}`, MD5 `4bd415591d2819184d146c027911e591`.
   - Internal implementation: `result_approval.clear_tournament_results_atomic(bigint)`, `owner=postgres`, `prosecdef=true`, `search_path=""`, `acl={postgres=X/postgres}`, MD5 `495ea5ed8bc373956c4e2ac7a90ea4f3`.
   - No overloads exist in `public` or `result_approval`.
2. `public.save_match_result_atomic(p_match_id bigint, p_expected_revision bigint, p_updates jsonb, p_events jsonb)`
   - Production state: `owner=postgres`, `prosecdef=true`, `search_path=""`, `acl={postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}`, MD5 `c4b5cd551764f88fcbf5a69e7eca46ca`.
   - Internal implementation: `result_approval.save_match_result_atomic(bigint, bigint, jsonb, jsonb)`, `owner=postgres`, `prosecdef=true`, `search_path=""`, `acl={postgres=X/postgres}`, MD5 `0061ce11f7c6f7bcffe6c65514c65697`.
   - No overloads exist in `public` or `result_approval`.

**Verdict**: **Neither RPC is an authorization bypass or privilege escalation vulnerability.** Direct table writes to `matches` result columns and `match_events` are intentionally revoked from `authenticated`, so `SECURITY DEFINER` execution inside the non-exposed `result_approval` schema is legitimately required. Both RPCs already block `anon`/`PUBLIC`, check `auth.uid() IS NOT NULL` and `app_private.is_active_user()`, lock `public.league_admins` `FOR SHARE` and re-verify after `FOR UPDATE OF m`, validate cross-league/cross-division/cross-tournament/cross-team IDs, pin `search_path = ''`, and enforce optimistic concurrency (`RESULT_STALE`) with atomic rollback.

### Hardening Defects Remediated (Low Severity)

| Finding | Severity | Practical Impact | Remediation |
| --- | --- | --- | --- |
| Exposed `SECURITY DEFINER` entrypoints in `public` (Lint `0029`) | Low (Defense-in-Depth) | Only 2 of 29 authenticated RPCs remained `SECURITY DEFINER` in `public`; all others delegate via thin `SECURITY INVOKER` wrappers. | Replace both `public.*` functions with thin `SECURITY INVOKER` SQL wrappers (`search_path = ''`) delegating to `result_approval.*_gated`. |
| Cross-tenant tournament ID existence oracle in `clear_tournament_results_atomic` (CWE-209) | Low | Querying `public.tournaments` before `public.league_admins` returned `RESULT_INVALID_TOURNAMENT` for non-existent positive IDs vs `RESULT_FORBIDDEN` for other leagues' tournaments. | Collapse into a single joined lookup (`tournaments` → `divisions` → `league_admins`) returning `RESULT_FORBIDDEN` uniformly. |
| Pre-authorization advisory lock acquisition | Low (Defense-in-Depth) | Both `public.*` wrappers acquired `pg_advisory_xact_lock_shared(result_approval.tournament_lock(...))` before checking `league_admins` membership. | Verify `auth.uid()`, `is_active_user()`, positive ID, and `league_admins` (`FOR SHARE`) before acquiring any advisory lock. |
| Unnecessary `service_role` `EXECUTE` grant | Low (Least Privilege) | Retained `service_role` `EXECUTE` despite zero backend/Edge/API callers; inconsistent with the 9 `result_approval` wrappers from `20261215234233`. | Revoke `EXECUTE` from `public, anon, authenticated, service_role`; grant `EXECUTE` only to `authenticated` on `public.*` and `result_approval.*_gated`. |
| Untrimmed `event_type` persisted in `match_events` | Info / Hygiene | `result_approval.save_match_result_atomic` validated `trim(event_type)` but inserted raw `event.value ->> 'event_type'`. | Persist `trim(event.value ->> 'event_type')`. |

---

## 2. Migration Drift & Production Context

- Target RPC migrations `20260919205300_atomic_match_result_save` and `20261215234233_delegate_division_and_result_approvals` are applied in production and match `origin/main` with **zero functional drift**.
- Unrelated pre-existing history drift (untouched): `20260922064400_landing_public_metrics` exists in `supabase/migrations/` (46 files) and its DB objects exist in production, while `supabase_migrations.schema_migrations` contains 45 rows (omitting `20260922064400`).
- Production counts (no PII): `11` leagues (`11/11` owners present in `public.league_admins`), `0` tournaments currently in `result_approval.enabled_tournaments`, `1` active global admin (`profiles.role = 'admin'`) with `0` `league_admins` rows (intentionally unauthorized for match result writes unless explicitly added to `league_admins`).

---

## 3. Application Caller Trace (`origin/main`)

- `public.clear_tournament_results_atomic`:
  - `src/services/torneos/mutations.js:707` (`limpiarResultadosTorneoService`) ← `src/components/organismos/tabs/torneos/TorneoDefinicionTab.jsx:608`
- `public.save_match_result_atomic`:
  - `src/services/torneos/mutations.js:860` (`saveMatchResultAtomicService`) ← `resetMatchResultService` (`mutations.js:912`), `mutations.js:526,538`, `JornadaResultados.jsx:31`, `TorneoJornadasTab.jsx:1349,1656,1905,2020`
- Internal DB callers of `result_approval.save_match_result_atomic`:
  - `result_approval.assign_result_referee`
  - `result_approval.resolve_result_proposal`
- Edge Functions / Next.js API routes / `service_role` callers: **None**.

---

## 4. Before / After Authorization Matrix

| Caller / Role | RPC | Before (Production) | After (I5-A Migration) |
| --- | --- | --- | --- |
| `anon` / `PUBLIC` | `public.*` / `result_approval.*` | Denied (`42501`) | Denied (`42501`) |
| `service_role` | `public.*` | Allowed (`EXECUTE` granted) | Denied (`42501`) |
| `service_role` | `result_approval.*` / `*_gated` | Denied (`42501`) | Denied (`42501`) |
| `authenticated` (empty `auth.uid()`) | `public.*` | `RESULT_FORBIDDEN` | `RESULT_FORBIDDEN` |
| `authenticated` (suspended / deleted manager) | `public.*` | `RESULT_FORBIDDEN` | `RESULT_FORBIDDEN` |
| `authenticated` (team delegate / unassigned / global admin w/o `league_admins`) | `public.*` | `RESULT_FORBIDDEN` (after advisory lock) | `RESULT_FORBIDDEN` (no advisory lock acquired) |
| `authenticated` (cross-league manager → existing tournament) | `clear_tournament_results_atomic` | `RESULT_FORBIDDEN` (after advisory lock) | `RESULT_FORBIDDEN` (no advisory lock acquired) |
| `authenticated` (cross-league manager → non-existent tournament `> 0`) | `clear_tournament_results_atomic` | `RESULT_INVALID_TOURNAMENT` (oracle) | `RESULT_FORBIDDEN` (no oracle, no lock) |
| `authenticated` (active `league_admins` manager, approval disabled) | `public.*` | Succeeds (atomic, `RESULT_STALE` check) | Succeeds (atomic, `RESULT_STALE` check, trimmed `event_type`) |
| `authenticated` (active `league_admins` manager, approval enabled) | `public.*` | `RESULT_APPROVAL_REQUIRED` | `RESULT_APPROVAL_REQUIRED` |
| `authenticated` (any) | raw `result_approval.save_match_result_atomic` / `clear_tournament_results_atomic` | Denied (`42501`) | Denied (`42501`) |
| `authenticated` (internal wrapper chain) | `public.*` (`SECURITY INVOKER`) | N/A (`public.*` was `SECURITY DEFINER`) | Delegates to `result_approval.*_gated` (`SECURITY DEFINER`) |

---

## 5. Artifacts & Checksums (LF-normalized)

| File | SHA-256 |
| --- | --- |
| `supabase/migrations/20261226120000_harden_atomic_result_rpcs.sql` | `1EC11328E144CAFD4171C335DC3B1A799FEE490B911F267B7BB566CD315D7F01` |
| `supabase/rollback/20261226120000_harden_atomic_result_rpcs.sql` | `F492DEC10BFA749BD358AE33F963ADB9CA05187BA9EDAE9765BE894AE34167EE` |

Other files added/updated on `security/i5-rpc-authorization`:
- `supabase/tests/security_access_matrix.sql` (updated for `SECURITY INVOKER` public wrappers, `*_gated` boundary, and `service_role` revocation)
- `tests/securitySql.test.js` (added `"20261226120000"` to replay list)
- `tests/rpcAuthorization.test.js` (7-group synthetic PGlite suite)
- `tests/integration/supabaseRpcAuthorization.test.mjs` (PostgREST + GoTrue loopback integration suite)
- `.github/workflows/i5-rpc-authorization-integration.yml` (ephemeral local Supabase CI workflow, reusing I4 bootstrap strategy)

---

## 6. Local Verification Results

- `node --test tests/securitySql.test.js tests/rpcAuthorization.test.js`: **14/14 pass** (includes lint `0029` `pg_proc` invariant, full negative/positive matrix, anti-oracle check, event trimming, optimistic concurrency, atomic rollback, full approval lifecycle, double-apply idempotency, rollback restoration, and clean re-apply).
- `npm run test:unit`: **442/442 pass**.
- `npm run test:next-api`: **49/49 pass**.
- `npm run lint` (`eslint app src scripts tests --max-warnings 0`): **pass (0 errors, 0 warnings)**.
- Ephemeral real Supabase CI workflow (`.github/workflows/i5-rpc-authorization-integration.yml`): authored and ready; not executed yet because no branch push was authorized in I5-A.

---

## 7. Expected User-Facing Impact

- **Zero breaking changes** for league managers, delegates, referees, or public viewers.
- Function names, signatures, parameter defaults, return JSON shapes, error codes for legitimate callers, optimistic locking, and result approval workflows are preserved.
- Only difference for callers: unauthorized cross-league calls to `clear_tournament_results_atomic` with a non-existent positive ID now return `RESULT_FORBIDDEN` instead of `RESULT_INVALID_TOURNAMENT`, and `match_events.event_type` values are trimmed before insert.

---

## 8. Concise I5-B Execution Plan (Requires Explicit Authorization)

1. Push `security/i5-rpc-authorization` to GitHub (optional/recommended) and let `.github/workflows/i5-rpc-authorization-integration.yml` pass against ephemeral PostgreSQL 17 + GoTrue + PostgREST.
2. Verify SHA-256 of `supabase/migrations/20261226120000_harden_atomic_result_rpcs.sql` matches `1EC11328E144CAFD4171C335DC3B1A799FEE490B911F267B7BB566CD315D7F01`.
3. Apply `20261226120000_harden_atomic_result_rpcs.sql` to production `onctxrztfpkijuawqqmo` (single atomic transaction with `notify pgrst, 'reload schema'`). Do not modify migration history for `20260922064400`.
4. Read-only post-apply checks on production:
   - Run Supabase Security Advisor (`get_advisors` `security`) and confirm `0029_authenticated_security_definer_function_executable` count is **0** (only remaining `WARN` should be `auth_leaked_password_protection`).
   - Confirm `public.*` wrappers have `prosecdef = false`, `result_approval.*_gated` have `prosecdef = true`, `service_role` and `anon` lack `EXECUTE`, and `authenticated` retains `EXECUTE`.
   - Confirm `supabase/tests/security_access_matrix.sql` invariants match production catalog queries.
5. Rollback trigger: if any PostgREST schema-cache or manager save/clear error occurs, apply `supabase/rollback/20261226120000_harden_atomic_result_rpcs.sql` (SHA-256 `F492DEC10BFA749BD358AE33F963ADB9CA05187BA9EDAE9765BE894AE34167EE`), which restores pre-I5 definitions and grants byte-for-byte.

---

## 9. GO / NO-GO Decision for I5-B

**GO (pending explicit user authorization and ephemeral CI run).**

All local PGlite, unit, Next.js API, lint, idempotency, and rollback checks pass with zero regressions and zero functional drift against production. No production changes were performed in I5-A.
