# Private Player Photos Architecture & Transition (I4-B)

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
  - `GET /original/<id>`: active league admin/global admin only (bound players), or pending proposal author/manager. Never exposed to anonymous users, other teams/leagues, inactive profiles, or public hydration.
  - `GET /published/<id>`: anonymous/public ONLY when asset is `bound`, player `is_active = true`, `published_for` and `approved_by` are set, and that exact tournament has `is_public = true` and `is_goleadores_public = true`.
  - `POST /upload/<teamId>`: requires `PLAYER_PHOTO_MODE=write`, strict same-origin (`Sec-Fetch-Site` + `Origin` vs `Host`/`X-Forwarded-Host` + proto), active manager or delegate.
  - `POST /publication/<id>/<tournamentId>`: requires `PLAYER_PHOTO_MODE=write`, same-origin, active league/global admin, bound active player, `x-photo-consent: confirmed`, and public tournament+goleadores context.
  - `DELETE /publication/<id>`: revokes publication immediately; intentionally permitted even when `PLAYER_PHOTO_MODE=recovery`.
  - All responses set `Cache-Control: private, no-store, max-age=0`, `CDN-Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: no-referrer`, and `Vary: Cookie, Authorization`.
- **Public hydration & image optimizer**:
  - `app_private.get_public_tournament_bundle` resolves `photo_url` exclusively through `app_private.published_player_photo_url`, so direct `anon` PostgREST calls never receive legacy Storage URLs, external URLs, or unapproved private IDs.
  - `src/utils/publicPhotoBundle.js` strips `original_photo_url` recursively and normalizes only valid UUID `/avatar/` or `/published/` paths to `/published/<uuid>`, nulling all legacy/external URLs while preserving team `logo_url`.
  - `next.config.mjs` sets `images: { unoptimized: true }` so `/_next/image` cannot proxy or cache `/api/player-photos/*`.

## 2. Image Limits & Hosting Runtime Constraints

- **Archival / Storage / Migration limit**: **8 MiB** (`8,388,608` bytes), `<= 24,000,000` input pixels, `1..8192` px per side, single-frame JPEG/PNG/WebP decoded with Sharp (`failOn: "warning"`). Supports the known **5,023,188-byte** legacy original without recompression.
- **Interactive Next.js upload limit**: **4 MiB** (`4,194,304` bytes total multipart payload), enforced consistently in `PlayerManager.jsx` (client pre-check) and `playerPhotos.js` (`uploadLimit`).
- **Vercel Functions platform constraint**: Standard Vercel Serverless Functions enforce a hard **4.5 MB** incoming request body limit (`413 FUNCTION_PAYLOAD_TOO_LARGE` at the edge before user code runs).
  - *Reading* historical originals up to 8 MiB (including 5,023,188 bytes) works via streamed `Response` (`new Blob([bytes]).stream()`).
  - *Uploading* new interactive originals > 4 MiB from a browser on Vercel would require a two-step presigned upload architecture (short-lived signed PUT URL to a staging prefix + server-side decode/SHA-256 verification and finalize) or an alternate upload service.

## 3. Transition, C1 Compatibility & Rollback Boundaries

1. **Additive SQL phase (C1 compatible)**: Applying `20261223090000_private_player_photos.sql` does **not** restrict `logos/players/*` policies. Existing C1 clients continue reading and writing legacy `logos/players/*` paths until the dedicated private writer deployment is active. Unrelated `logos/teams/*` and `logos/leagues/*` assets remain untouched.
2. **Dual-format reader / paused writer (`PLAYER_PHOTO_MODE=recovery`)**: The new deployment reads both legacy URLs and migrated `/api/player-photos/*` routes while blocking new private uploads (`503`) and still allowing immediate publication revocation (`DELETE /publication/<id>`).
3. **Rollback boundary — when C1 and D2 stop being sufficient**:
   - **Before any `players.photo_url` cutover (`linkBatch`) or private write (`PLAYER_PHOTO_MODE=write`)**: C1 and D2 remain valid rollback candidates; any copied private objects can be left inert without touching `players`.
   - **After the first `players.photo_url` cutover to `/api/player-photos/avatar/<uuid>`**: C1 and D2 do **not** have `/api/player-photos/[...path]` and cannot render migrated avatars or originals. A dual-format recovery deployment (serving this handler in `PLAYER_PHOTO_MODE=recovery`) MUST be built and verified **before** running `linkBatch` or enabling `PLAYER_PHOTO_MODE=write`.
   - **No public re-exposure on recovery**: `bind_player_photo()` rejects downgrading migrated players back to legacy public URLs (`private downgrade`), and `recoverPrivate()` restores missing private objects only from a verified private backup checked against manifest SHA-256 hashes — never re-enabling legacy public originals.
