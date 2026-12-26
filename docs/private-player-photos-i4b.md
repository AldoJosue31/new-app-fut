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
