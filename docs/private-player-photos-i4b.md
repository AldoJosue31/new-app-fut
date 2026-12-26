# Private Player Photos Architecture, Hardening & Transition (I4-B / I4-C1)

## 1. Storage & Authorization Model

- **Private bucket**: `player-photos` (`public = false`, `file_size_limit = 8388608` bytes / 8 MiB, `allowed_mime_types = ['image/webp', 'image/png', 'image/jpeg']`).
- **Direct client denial**: Restrictive RLS policies on both `storage.objects` (`bucket_id <> 'player-photos'`) and `storage.buckets` (`id <> 'player-photos'`) block `anon` and `authenticated` from listing, downloading, uploading, replacing, deleting, or signing objects in `player-photos`.
- **Key layout**:
  - `originals/<assetId>` — immutable source bytes (byte-for-byte preservation, no recompression).
  - `archive/<assetId>` — immutable migrated legacy crop bytes (offline migration only).
  - `derivatives/<assetId>` — sanitized WebP derivative (`<= 600x600`, EXIF/XMP/IPTC stripped).
  - `quarantine/<uuid>` — unlinked, ambiguous, or multi-referenced legacy objects awaiting manual resolution.
- **Asset registry**: `public.player_photo_assets` has RLS enabled and all table privileges revoked from `public`, `anon`, and `authenticated`. Only `service_role` (through server handlers and offline migration) may select/insert or update publication columns (`published_for`, `approved_by`, `approved_at`).
- **Binding trigger (`app_private.bind_player_photo`)**:
  - Binds each `staged` or `proposal` asset once in the same transaction as the `players` insert/update, verifying `league_id`, `team_id`, `player_id`, `expected_avatar`, active actor role, and (for delegate proposals) active team delegate + pending `delegate_change_requests` row.
  - Retires prior bound assets (clearing `published_for`, `approved_by`, `approved_at`) on replacement or player deletion; clears publication on player deactivation (`is_active = false`).
  - Blocks team transfer with an active private photo binding (`photo scope changed`) and blocks downgrading a migrated player back to a legacy public URL (`private downgrade`).
- **Server-mediated access (`/api/player-photos/[...path]`)**:
  - `GET /avatar/<id>`: active league admin/global admin or active team delegate (bound active players, or pending proposal for author/manager).
  - `GET /original/<id>`: active league admin/global admin only (bound players), or pending proposal author/manager. Never exposed to anonymous users, other teams/leagues, inactive profiles, exports, PDFs, or public hydration.
  - `GET /published/<id>`: anonymous/public ONLY when asset is `bound`, player `is_active = true`, `published_for` and `approved_by` are set, and that exact tournament has `is_public = true` and `is_goleadores_public = true`.
  - `POST /upload/<teamId>`: requires `PLAYER_PHOTO_MODE=write`, hardened same-origin validation, active manager or delegate.
  - `POST /publication/<id>/<tournamentId>`: requires `PLAYER_PHOTO_MODE=write`, hardened same-origin validation, active league/global admin, bound active player, `x-photo-consent: confirmed`, and public tournament+goleadores context.
  - `DELETE /publication/<id>`: revokes publication immediately; intentionally permitted even when `PLAYER_PHOTO_MODE=recovery`.
  - All responses set `Cache-Control: private, no-store, max-age=0`, `CDN-Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: no-referrer`, and `Vary: Cookie, Authorization`.
- **Origin / CSRF Trust Boundaries (`sameOrigin`)**:
  - Rejects any request with `Sec-Fetch-Site` present and `!== "same-origin"`, or missing/malformed/`null` `Origin`.
  - **Priority 1 (Canonical server config)**: When `PLAYER_PHOTO_ALLOWED_ORIGINS` or `APP_ORIGIN` is configured, ONLY those exact configured origins are accepted; `Host`, `X-Forwarded-Host`, and `X-Forwarded-Proto` are ignored.
  - **Priority 2 (Vercel edge)**: When `VERCEL=1` without explicit allowlist, trusts platform-injected HTTPS hostnames (`VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_BRANCH_URL`, `VERCEL_URL`) and Vercel's canonical `https://${host}` when `x-forwarded-proto === "https"` and `x-forwarded-host === host`.
  - **Priority 3 (Explicit proxy opt-in)**: Only when `TRUST_PROXY_HEADERS=1` may `x-forwarded-host` + `x-forwarded-proto` be trusted.
  - **Default (Direct Node / loopback)**: Ignores `x-forwarded-*` headers completely; derives target origin strictly from `Host` + `request.url` protocol (preserving `127.0.0.1` loopback compatibility while blocking spoofed forwarded headers).
- **Public hydration, exports & image optimizer**:
  - `app_private.get_public_tournament_bundle` resolves `photo_url` exclusively through `app_private.published_player_photo_url`, so direct `anon` PostgREST calls never receive legacy Storage URLs, external URLs, or unapproved private IDs.
  - `src/utils/publicPhotoBundle.js` strips `original_photo_url` recursively and normalizes only valid UUID `/avatar/` or `/published/` paths to `/published/<uuid>`, nulling all legacy/external URLs while preserving team `logo_url`.
  - `GoleadoresExportLayout.jsx`, `imageExporter.js`, and `TournamentSummaryModal.jsx` block `/api/player-photos/original/` from PNG/PDF captures, send `credentials: "same-origin"` and `cache: "no-store"` on `html-to-image` fetches, and omit `crossOrigin="anonymous"` on same-origin `/api/player-photos/*` tags.
  - `next.config.mjs` sets `images: { unoptimized: true }` so `/_next/image` cannot proxy or cache `/api/player-photos/*`.

## 2. Distributed Rate Limiting

Backed by PostgreSQL (`app_private.photo_rate_limit_windows` + `public.consume_photo_rate_limit`, granted exclusively to `service_role`), following the existing fixed-window atomic `INSERT ... ON CONFLICT DO UPDATE` architecture in `20260731233143` for stateless serverless execution without process-local counters or external paid Redis dependencies:

| Scope | Subject Key | Window | Limit | Behavior on Exceed / Backend Failure |
| --- | --- | ---: | ---: | --- |
| `photo-upload` | `user:<uuid>` | 600 s | 20 | `429` + `Retry-After` / fail-closed `503` |
| `photo-publication` | `user:<uuid>` | 600 s | 30 | `429` + `Retry-After` / fail-closed `503` |
| `photo-revoke` | `user:<uuid>` | 600 s | 60 | `429` + `Retry-After` (isolated from grant quota) / fail-closed `503` |
| `photo-original` | `user:<uuid>` | 600 s | 30 | `429` + `Retry-After` (protects 5 GB egress from 5 MiB reads) / fail-closed `503` |
| `photo-avatar` | `user:<uuid>` | 600 s | 300 | `429` + `Retry-After` (supports full rosters/exports) / fail-closed `503` |
| `photo-published` | `anon:<sha256(ip)[0..32]>` | 600 s | 120 | `429` + `Retry-After` (never stores raw IP) / fail-closed `503` |

- **Operational cost**: 1 primary-key upsert per photo API request (~1–2 ms, 1 row per active `(subject_key, scope)` updated in place — bounded storage, zero third-party spend).

## 3. Image Limits & Hosting Runtime Constraints

- **Archival / Storage / Migration limit**: **8 MiB** (`8,388,608` bytes), `<= 24,000,000` input pixels, `1..8192` px per side, single-frame JPEG/PNG/WebP decoded with Sharp (`failOn: "warning"`). Supports the known **5,023,188-byte** legacy original without recompression.
- **Interactive Next.js upload limit**: **4 MiB** (`4,194,304` bytes total multipart payload), enforced consistently in `PlayerManager.jsx` (client pre-check) and `playerPhotos.js` (`uploadLimit`).
- **Vercel Functions platform constraint**: Standard Vercel Serverless Functions enforce a hard **4.5 MB** incoming request body limit (`413 FUNCTION_PAYLOAD_TOO_LARGE` at the edge before user code runs).
  - *Reading* historical originals up to 8 MiB (including 5,023,188 bytes) works via streamed `Response` (`new Blob([bytes]).stream()`).
  - *Uploading* new interactive originals > 4 MiB from a browser on Vercel would require a two-step presigned upload architecture (short-lived signed PUT URL to a staging prefix + server-side decode/SHA-256 verification and finalize) or an alternate upload service.

## 4. Storage & Transfer Estimates (262 Objects + 134 Derivatives)

Using I4-A census byte totals (`1 GB` Free storage, `5 GB` uncached egress, `5 GB` cached egress — never summed):

- **Baseline project storage**: `90.42 MB` (`logos` 65.24 MB + `match-cedulas` 6.62 MB + `sponsors` 18.56 MB).
- **262 immutable copies into `player-photos`** (`originals/` 27.56 MB + `archive/` 13.62 MB + `quarantine/` 12.55 MB): `+53.73 MB`.
- **134 sanitized WebP derivatives (`derivatives/`)**: `<= +13.62 MB` conservative upper bound (~4–10 MB realistic after re-encoding 36 PNG crops to WebP).
- **Peak Supabase Storage (before Phase 5 public-copy retirement)**: `<= 157.77 MB` (**15.78% of 1 GB**).
- **Steady-state after retiring 262 public `logos/players/*` copies**: `<= 104.04 MB` (**10.40% of 1 GB**).
- **Offline encrypted backup (396 objects, captured from copy stream)**: `<= 67.35 MB` off-Supabase (`0 MB` Supabase quota).
- **Migration uncached egress (clean single pass)**:
  - Copy download (`logos/players/*`, 262 objects): `53.73 MB`
  - Post-copy SHA-256 verification reads (`player-photos`, 396 objects): `<= 67.35 MB`
  - Pre-link `linkBatch` SHA-256 verification reads (99 originals + 134 archive crops + 134 derivatives = 367 objects): `<= 54.80 MB`
  - **Total clean pass**: **`<= 175.88 MB`** (**3.52% of 5 GB uncached egress**); with 20% retry margin + standalone backup download (`+67.35 MB`): **`<= 278.41 MB`** (**5.57% of 5 GB**).

## 5. Transition, C1 Compatibility & Rollback Boundaries

1. **Additive SQL phase (C1 compatible)**: Applying `20261223090000_private_player_photos.sql` does **not** restrict `logos/players/*` policies. Existing C1 clients continue reading and writing legacy `logos/players/*` paths until the dedicated private writer deployment is active. Unrelated `logos/teams/*` and `logos/leagues/*` assets remain untouched.
2. **Separate migration phases**: Inventory -> `copyBatch` (dry-run then apply) -> SHA-256 verification -> `linkBatch` (explicit `approved: true` reference cutover) -> separately authorized Phase 5 public-copy retirement via Storage API.
3. **Dual-format reader / paused writer (`PLAYER_PHOTO_MODE=recovery`)**: Reads both legacy URLs and migrated `/api/player-photos/*` routes while blocking new private uploads (`503`) and still allowing immediate publication revocation (`DELETE /publication/<id>`).
4. **Rollback boundary — when C1 and D2 stop being sufficient**:
   - **Before any `players.photo_url` cutover (`linkBatch`) or private write (`PLAYER_PHOTO_MODE=write`)**: C1 and D2 remain valid rollback candidates; any copied private objects can be left inert without touching `players`.
   - **After the first `players.photo_url` cutover to `/api/player-photos/avatar/<uuid>`**: C1 and D2 do **not** have `/api/player-photos/[...path]` and cannot render migrated avatars or originals. A dual-format recovery deployment (serving this handler in `PLAYER_PHOTO_MODE=recovery`) MUST be built and verified **before** running `linkBatch` or enabling `PLAYER_PHOTO_MODE=write`.
   - **No public re-exposure on recovery**: `bind_player_photo()` rejects downgrading migrated players back to legacy public URLs (`private downgrade`), and `recoverPrivate()` restores missing private objects only from a verified private backup checked against manifest SHA-256 hashes — never re-enabling legacy public originals.

## 6. I4-C2B Security Review, Schema Parity & Vercel Runtime Verification

### 6.1 `app_private.can_access_player_photos` (`SECURITY DEFINER`) Review

Audited in `supabase/migrations/20261223090000_private_player_photos.sql`:

- **Function ownership**: Created by the migration owner (`postgres` in Supabase) inside the non-exposed `app_private` schema (`app_private` is outside `pgrst.db_schemas`).
- **Explicit privileges**: `REVOKE ALL ON FUNCTION app_private.can_access_player_photos(bigint, boolean) FROM public, anon; GRANT EXECUTE ON FUNCTION app_private.can_access_player_photos(bigint, boolean) TO authenticated;`. Wrapped by `public.can_access_player_photos(bigint, boolean)` which is `SECURITY INVOKER` (`REVOKE ALL FROM public, anon; GRANT EXECUTE TO authenticated`).
- **Search path & qualified references**: Declared `STABLE SECURITY DEFINER SET search_path = ''`; every table and helper call is fully schema-qualified (`auth.uid()`, `public.profiles`, `public.teams`, `public.divisions`, `public.leagues`, `public.league_delegates`).
- **Caller identity & authorization**: Always reads caller identity from `auth.uid()` (never a user-supplied UUID). Rejects `NULL` `auth.uid()`, missing profiles, or profiles with `active IS DISTINCT FROM true` (`deleted`/`suspended` profiles return `false`). Treats `p_manage IS FALSE` strictly so `NULL` fails closed to manage-only checks (`p_manage = true` requires active league admin/owner/global admin; `p_manage = false` also allows active `league_delegates` bound to `p_team_id` in the same `league_id`).
- **Direct RPC & oracle analysis**: Direct `anon` calls fail with permission denied (`42501`). Authenticated calls via `public.can_access_player_photos` return `boolean` (`false` for nonexistent teams, cross-team, cross-league, and inactive profiles) without leaking team existence or raising table-level RLS recursion (`42P17`).
- **Residual note**: `public.can_access_player_photos` is intentionally callable by authenticated clients via PostgREST as a boolean capability check (`false` for unauthorized/nonexistent IDs); it returns no row data and cannot escalate privileges or mutate state (`STABLE`).

### 6.2 Legacy `logos` Cross-League `INSERT` Weakness & Phase 5 Remediation Plan

Confirmed during I4-C2A real Storage integration (CI run `51885778052`):

- **Root cause**: Legacy helper `public.can_manage_logo_path(p_object_name, p_owner_id)` (pre-existing in C1) evaluates `p_owner_id = v_uid::text` before enforcing league/team path ownership. On `storage.objects` `INSERT`, Supabase Storage assigns `NEW.owner_id = auth.uid()::text`, allowing an authenticated user from League B to `INSERT` a new object under `logos/players/<leagueA>/...` (cross-tenant `UPDATE`/`DELETE` against another owner's object remains blocked because `owner_id` differs).
- **Why not changed in the additive I4-B SQL migration**: The additive migration must preserve 100% compatibility with active C1 clients writing legacy `logos/players/*` paths until the private writer is deployed and cutover completes.
- **Phase 5 Remediation Plan (post-cutover / public-copy retirement)**:
  1. Remove the `p_owner_id = v_uid::text` short-circuit from `logos` `INSERT` policies so all `logos` writes require explicit league/team membership matching the object path prefix (`leagues/<leagueId>/...`, `teams/<teamId>/...`, etc.).
  2. Add an explicit restrictive policy blocking all `anon`/`authenticated` `INSERT`/`UPDATE`/`DELETE` on `logos/players/%` once `PLAYER_PHOTO_MODE=write` is active and C1 clients are retired.
  3. Retire legacy public copies under `logos/players/*` via Storage API only after manifest verification and dual-format recovery validation.

### 6.3 Ephemeral Bootstrap Schema vs. Repository Production Migrations

`tests/integration/ephemeral-base-schema.sql` reproduces the tables, RLS policies, and helper functions required for player-photo and legacy `logos` integration tests on disposable Supabase CLI runners, with the following documented differences from the full repository production migration chain (`45` historical migrations):

- **Omitted unrelated tables/schemas**: `account_security_notifications`, `delegate_account_audit_logs`, `shared_role_scan_drafts`, `league_sponsors`, `league_sponsor_export_settings`, `result_approval` schema, and historical delegate workflow RPCs (`apply_delegate_change`, `review_delegate_change_request`, `prepare_delegate_storage`).
- **Consolidated baseline grants**: Uses the post-`20260731233143` hardened grants (`anon` revoked from private tables, `authenticated` scoped by RLS) and synthetic minimal definitions for `profiles`, `leagues`, `divisions`, `teams`, `players`, `tournaments`, `league_delegates`, `delegate_change_requests`, `match_events`, and `logos` Storage policies.
- **Implication for I4-C3**: Before production rollout, the full ordered production migration history (or a schema-only snapshot from production without data/PII) must be replay-tested against `20261223090000_private_player_photos.sql` so no pre-existing trigger, grant, or view dependency conflicts occur.

### 6.4 Isolated Vercel Runtime Verification (I4-C2B)

Validated on real Vercel Hobby infrastructure (`iad1`, Fluid Compute) via a temporary isolated project (`bracket-unity-i4c2b-probe`, subsequently deleted) running SHA-256-verified verbatim copies of `playerPhotos.js`, `photoBytes.js`, `publicPhotoBundle.js`, and `next.config.mjs` (`images: { unoptimized: true }`) with synthetic dependency-injected fixtures (zero production secrets or Supabase endpoints):

- **Deployment Protection**: Unauthenticated requests returned `302` to `vercel.com/sso-api` without reaching the handler.
- **Origin / CSRF (`VERCEL=1` + `PLAYER_PHOTO_ALLOWED_ORIGINS`)**: Spoofed `Origin` + `X-Forwarded-Host` and `Sec-Fetch-Site: cross-site` returned `403`; canonical same-origin `DELETE /publication/<id>` returned `204`.
- **5,023,188-byte streaming & integrity**: `GET /original/<id>` streamed exact `5,023,188` bytes with matching SHA-256 (`337c75828bdb7da70a0416c3b6a6b6181cb113c314a3e5e3344284a1716c5970`), `Cache-Control: private, no-store, max-age=0`, `x-vercel-cache: MISS`, `15.9 ms` handler duration, `102.3 MB` RSS, zero runtime errors.
- **Dual 413 upload boundary**: `4,202,898 B` (`> 4 MiB`, `< 4.5 MB`) returned `413` from `playerPhotos.js` with `private, no-store` headers; `4,700,403 B` (`> 4.5 MB`) returned `413` from Vercel's edge before user code ran.
- **Image optimizer & revocation**: `/_next/image` returned `404`; post-revocation `GET /published/<id>` immediately returned `404`.

## 7. I4-C3A Production Schema Parity, Migration Safety & Rollout Sequence

### 7.1 Production Read-Only Preflight (`onctxrztfpkijuawqqmo`)

- **Applied migration parity**: Production has **44** applied migrations (`20260705104747_phase_3_delegate_foundation` through `20261220191017_league_sponsors`), matching the 44 pre-I4 repository migrations 1-to-1.
- **PostgreSQL & quota headroom**:
  - PostgreSQL `17.6`, database size `22.60 MB` (`4.52%` of `500 MB` Free tier).
  - Live Storage: `logos` `65.24 MB` (`408` objects, `public: true`, `5 MiB` limit), `match-cedulas` `6.62 MB` (`35` objects, private), `sponsors` `18.56 MB` (`25` objects, private). Total `90.42 MB` (`9.04%` of `1 GB` Free tier; projected migration peak `<= 157.77 MB` / `15.78%`; steady-state post-Phase 5 `<= 104.04 MB` / `10.40%`).
- **Detected historical pre-20260705 / out-of-band schema drift**:
  - Core tables (`profiles`, `leagues`, `divisions`, `teams`, `players`, `tournaments`, `jornadas`, `matches`, `match_events`, `categories`, `courts`, `referees`, `manager_invitations`, `account_security_notifications`, `delegate_account_audit_logs`, `admin_users`, `app_config`) and views (`view_goleadores`, `view_clasificacion`, `estadisticas`) predate the first repository migration (`20260705104747`).
  - Between `20260705104747` and `20260711083141`, 5-arg `create_delegate_invitation`, 3-arg `procesar_invitacion_delegate`, and `unlink_team_delegate(bigint)` were installed out-of-band and then copied into `app_private` by `20260711083141`.
  - Pre-20260705 triggers on `public.players` (`normalize_player_identity_before_write`, `refresh_landing_metrics_from_players`, `trigger_enforce_player_limit`) have zero conflict with `bind_player_photo` (`AFTER INSERT OR UPDATE OF photo_url, original_photo_url, team_id, is_active OR DELETE`).
  - `team_delegates` uses `team_id` as `PRIMARY KEY` (1 active delegate per team) with `assigned_by NOT NULL`, and `divisions.category_id` is `NOT NULL` — both corrected in the full-replay integration baseline and suite.

### 7.2 Migration Safety, Locking & Early `logos_insert_scoped` Fix

- **Locking & downtime**:
  - `20261223090000_private_player_photos.sql` and `20261223090500_scope_logos_insert_policy.sql` both set `set local lock_timeout = '5s';` inside a single `BEGIN ... COMMIT` transaction and use idempotent DDL (`drop policy if exists`, `create table if not exists`, `create unique index if not exists`, `create or replace function`, `drop trigger if exists`).
  - `CREATE POLICY` on `storage.objects` / `storage.buckets` takes brief metadata-only `ACCESS EXCLUSIVE` locks (ms); `CREATE TRIGGER bind_player_photo` on `public.players` takes a brief `SHARE ROW EXCLUSIVE` lock (allows concurrent `SELECT`s, briefly queues writes). If a long-running query holds a lock > 5s, the transaction aborts cleanly with zero partial state and is safely retryable.
  - Zero downtime for existing C1 reads and writes; additive-only changes until `linkBatch` or `PLAYER_PHOTO_MODE=write`.
- **Safe early fix for legacy `logos` cross-league `INSERT` (`20261223090500_scope_logos_insert_policy.sql`)**:
  - Audit of C1 (`7968e84`) confirmed all 5 client upload paths into `logos` use scoped prefixes (`leagues/<id>`, `teams/<id>/<teamId>`, `teams/<id>/<teamId>/delegate-requests/...`, `players/<id>/<teamId>`, `players/<id>/<teamId>/delegate-requests/...`), all explicitly authorized by `app_private.can_manage_logo_path(name, null)`.
  - Changing `logos_insert_scoped` to pass `NULL` instead of `owner_id` closes cross-league, cross-team, and flat unscoped `INSERT`s immediately without breaking any C1 upload, while keeping `owner_id` fallback on `SELECT`/`UPDATE`/`DELETE` for pre-existing legacy objects.

### 7.3 Exact Production Rollout Sequence (I4-C3B -> Phase 5)

1. **Pre-flight backup & freeze check**: Verify current C1 and D2 deployment IDs remain untouched; confirm no long-running locks on `public.players` / `storage.objects`.
2. **Step 1 — Additive Production Migrations (C1 remains live)**:
   - Apply `20261223090000_private_player_photos.sql` and `20261223090500_scope_logos_insert_policy.sql` to `onctxrztfpkijuawqqmo`.
   - Verify bucket `player-photos`, restrictive Storage policies, `logos_insert_scoped`, `player_photo_assets`, `bind_player_photo`, `get_public_tournament_bundle`, and `consume_photo_rate_limit`.
   - User-facing impact: **None** (except anonymous public tournament views immediately stop exposing unapproved legacy player photo URLs in `get_public_tournament_bundle`, per privacy requirement; C1 authenticated reads/uploads keep working).
3. **Step 2 — Protected Dual-Format Recovery Deployment (before any cutover)**:
   - Deploy reviewed code from `security/i4b-private-photos` (after PR/merge approval) to a protected preview/staging deployment with `PLAYER_PHOTO_MODE=recovery` and `PLAYER_PHOTO_ALLOWED_ORIGINS=<canonical-origin>`.
   - Run narrowly scoped hosted Vercel-to-Supabase smoke tests (origin/CSRF, private read denial, `/_next/image` 404, 5 MiB streaming, recovery `503` on upload, revocation `204`) using synthetic-only test records cleaned up immediately afterward.
   - Promote/retain a verified `PLAYER_PHOTO_MODE=recovery` build as the **dual-format rollback target** (preserving C1 and D2 until this deployment is verified live).
4. **Step 3 — Offline Inventory, Copy & Verification (zero `players.photo_url` mutation)**:
   - Run `migrate-player-photos.mjs` `inventory` + `copyBatch` (dry-run then apply) + private encrypted off-Supabase backup + SHA-256 verification of all `262` legacy objects and `134` derivatives; quarantine ambiguous/unlinked objects and classify `197` external URLs without fetching.
   - User-facing impact: **None** (C1 and D2 remain valid rollbacks throughout Step 3).
5. **Step 4 — Brief Upload Pause (`PLAYER_PHOTO_MODE=recovery`) & Reference Cutover (`linkBatch`)**:
   - Serve production in `PLAYER_PHOTO_MODE=recovery` (authenticated reads work for both legacy and migrated `/api/player-photos/avatar/*` URLs; new player photo uploads return `503` temporarily during cutover so no stale concurrent legacy uploads race `linkBatch`; publication revocation stays enabled).
   - Execute `linkBatch` with verified manifest (`approved: true`) to cut over confirmed `players.photo_url` rows to `/api/player-photos/avatar/<uuid>` and clear `original_photo_url`.
   - **Rollback boundary**: After the first `linkBatch` update, C1 and D2 are no longer sufficient rollback candidates; the verified `PLAYER_PHOTO_MODE=recovery` deployment is the rollback target.
6. **Step 5 — Activate Private Writes (`PLAYER_PHOTO_MODE=write`)**:
   - Switch production env to `PLAYER_PHOTO_MODE=write` + `PLAYER_PHOTO_ALLOWED_ORIGINS=https://futbolapp.vercel.app`.
   - Verify end-to-end authenticated upload (`<= 4 MiB`), avatar render, admin original stream, PNG/PDF export, explicit publication consent, and revocation.
   - User-facing impact: Player photo uploads resume via private server-mediated pipeline (`<= 4 MiB` interactive limit).
7. **Step 6 — Phase 5 Public-Copy Retirement (separately authorized)**:
   - After soak window and manifest/backup verification, add restrictive policy blocking `logos/players/%` client writes/deletes and retire verified legacy public copies under `logos/players/*` via Storage API while preserving `logos/teams/*` and `logos/leagues/*`.
