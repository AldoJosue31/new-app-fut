# Bracket Unity — I6-A: Embedded Zod Vulnerability Remediation

- **Phase:** I6-A (Local implementation & read-only research)
- **Repository:** `AldoJosue31/new-app-fut`
- **Base `main`:** `599dd54e72eebbeed66778cab5cf4962a618bb64`
- **Branch:** `security/i6-background-removal`
- **Production:** `https://futbolapp.vercel.app` (unchanged in I6-A)
- **Active writer / Recovery:** `dpl_HqoxNhXind9TVhwCTx8pUh8vSzHX` / `dpl_6z6TTdLSXXEJrtcCi1VFxFcF2a4A` (unchanged)

## 1. Advisory & Practical Reachability Assessment

- **Advisory:** `GHSA-mrhx-c7xc-m3w5` (`CVE-2023-54404`, **High**, CVSS `7.5`, CWE-770)
- **Affected range:** Zod `< 4.6.6` (fixed in `4.6.6`, commit `colinhacks/zod@a0ebf970f2d752e5f58527cd2942ff48be4f46bd`)
- **Mechanism:** Uncontrolled memory exhaustion in `$ZodArray` (`handleArrayResult` / `ZodArray`) when parsing oversized array inputs.
- **Root dependency status:** Root `zod` was already pinned to `4.6.7` via `package.json` `overrides`. `npm audit` alone did not detect the vulnerable copy bundled inside `@imgly/background-removal`.
- **Installed vulnerable bundle:** `@imgly/background-removal@1.7.0` embedded `zod@3.24.2` verbatim via esbuild inside `dist/index.mjs` (171,349 B) and `dist/index.cjs` (171,808 B), containing 15 `ZodArray` references.
- **Reachability in Bracket Unity:** Practically **unreachable** prior to remediation:
  - `ConfigSchema` uses only object/string/boolean/enum/any/function(tuple)/number (`z.array`: 0 hits).
  - Application callers (`personEngine.js`, `logoEngine.js`) pass only a validated `Blob` with no user-supplied config.
  - However, the vulnerable `zod@3.24.2` code still shipped inside client bundles, and `@imgly/background-removal@1.7.0` carries a **GNU AGPL-3.0** license.

## 2. Upstream IMG.LY Status

- Latest published npm release of `@imgly/background-removal` is **`1.7.0`**.
- Unpublished `1.8.0` on `imgly/background-removal-js` `main` (PR #188, 2026-12-04) still pins `"zod": "^3.23.8"`.
- **Conclusion:** No official patched upgrade exists.

## 3. Priority-Ordered Solution Evaluation

| Priority | Option | Verdict | Notes |
| --- | --- | --- | --- |
| 1 | Official patched `@imgly/background-removal` upgrade | **Unavailable** | Latest npm is `1.7.0`; `main` (`1.8.0`) still pins `zod ^3.23.8`. |
| 2 | Compatible, free, permissively licensed client-side replacement | **Selected** | Direct zero-Zod `onnxruntime-web/wasm` (`1.24.3`, MIT) + pinned IS-Net ONNX models (Apache-2.0 primary, MIT fallback). |
| 3 | Patching embedded `zod@3.24.2` inside `@imgly` dist bundles | Rejected | Fragile binary/bundle patching; retains AGPL-3.0 dependency and duplicate `onnxruntime-web@1.21.0`. |
| 4 | Residual risk acceptance | Rejected | Viable only if no clean replacement existed; direct ONNX matting removes vulnerable code, reduces bundle/model size, and eliminates AGPL-3.0. |

### Model & Runtime Tradeoffs (Measured)

| Model | License | Size | Chromium Init | Chromium Portrait / Logo | Firefox Single Infer | Selection |
| --- | --- | --- | --- | --- | --- | --- |
| `Ko033/isnet-general-use-onnx` (`onnx/model_quantized.onnx`, rev `5349b617...`) | Apache-2.0 | **43.78 MB** | **501 ms** | **7,843 ms / 8,104 ms** (corner α `1.1`/`0.0`, center α `249.0`/`253.5`) | **120.2 s** (`123,644 ms` total) | **Primary** |
| `imgly/isnet-general-onnx` (`onnx/model_fp16.onnx`, rev `440dea96...`) | MIT | 84.07 MB | 639 ms | 14,040 ms / 13,917 ms (corner α `0.1`/`0.0`, center α `253.0`/`253.7`) | 168.4 s (`170,383 ms` total) | **Fallback** (HTTP/network error only) |

- **Download size:** Primary model is **48% smaller** than `imgly/isnet-general-onnx` fp16.
- **Performance:** Primary model is **44% faster** in Chromium (portrait), **42% faster** in Chromium (logo), and **29% faster** in Firefox single-threaded WASM.
- **Integrity & supply chain:** Both sources pin 40-hex Hugging Face commit revisions and 64-hex SHA-256 digests verified via Web Crypto (`crypto.subtle.digest`) before `InferenceSession.create` and before returning cached entries. `loadVerifiedModelFromSources` falls back from primary to MIT fallback **only** on HTTP/network errors and fails closed (`ModelIntegrityError`, `code: "MODEL_INTEGRITY_ERROR"`) on any SHA-256 mismatch.
- **Privacy:** 100% client-side execution. Only a single read-only CORS `GET` (`credentials: "omit"`) fetches the pinned model weights; zero player images or logos ever leave the browser.
- **Browser compatibility & known tradeoff:** Verified working across Chromium, WebKit, and Firefox. Firefox single-threaded WASM runs INT8 `IS-Net` slower (~118–125 s per image) than Chromium (~8.6–10.6 s) and WebKit (~14.1–16.7 s); even the fp16 legacy IMG.LY model takes ~168 s in Firefox. Multi-threaded WASM requires cross-origin isolation (COOP/COEP), which is out of scope for I6-A to avoid impacting other routes/embeds.
- **Same-origin WASM staging:** `scripts/sync-ort-wasm.mjs` (wired to `postinstall`, `predev`, `prebuild`) copies only `ort-wasm-simd-threaded.wasm` (12,361,745 B) and `ort-wasm-simd-threaded.mjs` (24,274 B) into gitignored `public/ort/`. Switching to `import("onnxruntime-web/wasm")` ensures the compiled runtime exclusively references `ort-wasm-simd-threaded.wasm` (not `.jsep.wasm`).
- **Dependency hygiene:** `package-lock.json` reduced from `349` → `342` package entries; deduplicated `onnxruntime-web` from two copies (`1.21.0` root + `1.24.3` nested under `@paddleocr/paddleocr-js`) to a single unified `1.24.3`. `deno.lock` changed by `-1/+1` line replacing `npm:@imgly/background-removal@^1.7.0` with `npm:onnxruntime-web@1.24.3`.

## 4. Proof of Embedded Zod `3.24.2` Removal

- **`package.json` / `package-lock.json` / `deno.lock`:** 0 matches for `imgly` or `3.24.2`. `node_modules/@imgly/background-removal` removed. Only `node_modules/zod@4.6.7` exists.
- **`npm audit` / `npm audit --omit=dev`:** `0 vulnerabilities`.
- **Compiled Next.js production build scan** (`140` `.next/static` JS files = `25.46 MB` including existing PaddleOCR worker + `141` `.next/server` JS files = `4.65 MB`):
  - `3.24.2`: **0 hits**
  - `@imgly/background-removal`: **0 hits**
  - `handleArrayResult`: **0 hits**
  - `staticimgly`: **0 hits**
  - `ZodFirstPartyTypeKind`: **0 hits**
- **Chunk sizing:**
  - Background removal module chunk (`static/chunks/8960.b3831295d4fb1c8e.js`): **6,139 B** (6.0 KB)
  - WASM-only ORT runtime chunk (`static/chunks/5367.559b903535816c13.js`): **70,528 B** (68.9 KB), `hasBaseWasm=True`, `hasJsep=False`
  - Existing PaddleOCR chunks (`037f3a08`, `worker-entry-C9UNuyOJ`) are unchanged and remain the only `.jsep` references.

## 5. Verification Results

- `npm run lint` (`--max-warnings 0`): **PASS** (0 errors, 0 warnings)
- `npm run test:unit`: **448/448 PASS** (includes 6/6 in `tests/bgRemoval.test.js`)
- `npm run test:next-api`: **49/49 PASS** (includes `playerPhotos.test.js` & `securityBoundaries.test.js`)
- `npm run test:edge`: **115/115 PASS**
- `npm run test:contract`: **PASS** (`21/21` apiContracts + `49/49` next-api + `6/6` manage-delegate-account)
- `npm run build`: **PASS** (exit 0; TypeScript clean; 4/4 static pages generated)
- `tests/photos.browser.spec.js` (isolated loopback recovery build, synthetic only): **2/2 PASS** (`11.0s`)
  - Auth/CSRF/rate-limit/revoke route checks: **PASS** (`1.4s`)
  - Real Goleadores PNG & Tournament Summary PDF exports with mediated avatar & blocked original URLs: **PASS** (`5.1s`)
- `tests/e2e/bg-removal.spec.js` (strict `/ort/` serving from `public/ort/` only, **6/6 PASS**):

| Browser | Test 1 (4 formats + no image egress) | `portrait.png` | `portrait.jpg` | `portrait.webp` | `logo.png` | Test 2 (malformed + tampered SHA-256 + `fallbackRequests=0`) |
| --- | --- | --- | --- | --- | --- | --- |
| Chromium | PASS (`37.5s`) | `10,633 ms` (α `4.1`/`209.7`) | `8,846 ms` (α `5.9`/`210.9`) | `9,046 ms` (α `3.3`/`210.1`) | `8,635 ms` (α `0.0`/`255.0`) | PASS (`872 ms`) |
| Firefox | PASS (`8.1m`) | `124,105 ms` (α `4.1`/`209.7`) | `118,377 ms` (α `5.9`/`210.9`) | `124,887 ms` (α `3.3`/`210.1`) | `118,053 ms` (α `0.0`/`255.0`) | PASS (`1.1s`) |
| WebKit | PASS (`59.7s`) | `16,696 ms` (α `2.7`/`209.9`) | `14,140 ms` (α `5.5`/`211.0`) | `14,230 ms` (α `3.0`/`211.5`) | `14,163 ms` (α `0.0`/`255.0`) | PASS (`1.5s`) |

## 6. Changes Made (`security/i6-background-removal`)

- Modified: `.gitignore`, `deno.lock`, `package.json`, `package-lock.json`, `src/utils/bgRemoval/personEngine.js`, `src/utils/bgRemoval/removeImageBackground.js`, `tests/next-api/securityBoundaries.test.js`
- Added: `scripts/sync-ort-wasm.mjs`, `src/utils/bgRemoval/onnxMatting.js`, `tests/bgRemoval.test.js`, `tests/e2e/bg-removal.spec.js`, `playwright.bg-removal.config.js`, `docs/security-i6-background-removal.md`
- **No changes** to Supabase schema/RPCs, I4 Storage guards, active writer/recovery deployments, or unrelated dependencies.

## 7. Rollback Strategy

- **Pre-merge (I6-A / I6-B PR):** Discard branch `security/i6-background-removal` or close the PR; `main` (`599dd54e72eebbeed66778cab5cf4962a618bb64`) remains untouched.
- **Post-merge (if a regression appears after deployment):**
  1. Revert the single I6 merge commit (`git revert -m 1 <merge-sha>`), restoring `@imgly/background-removal@^1.7.0` and removing `public/ort/` staging.
  2. Or promote the previous healthy Vercel deployment (`dpl_HqoxNhXind9TVhwCTx8pUh8vSzHX`) immediately with zero DB/Storage changes required.

## 8. I6-B Readiness Checklist (Requires Separate Authorization)

- [ ] Push `security/i6-background-removal` and open a narrowly scoped PR targeting `main`.
- [ ] Run required GitHub CI checks (note: keep `playwright.bg-removal.config.js` opt-in or run Chromium/WebKit fast lane in CI so Firefox's 8m single-threaded test does not delay routine PRs).
- [ ] Confirm `postinstall` / `prebuild` stages `public/ort/ort-wasm-simd-threaded.{wasm,mjs}` cleanly in Vercel build environment (and check CSP headers if production adds `connect-src` restricting `huggingface.co`).
- [ ] Merge PR only after checks pass; manually smoke-test portrait/logo background removal on preview/production before promoting.
- [ ] Preserve active I4 writer/recovery protections and verify zero Supabase/Storage modifications.

## 9. I6-B Final Quality Gate — Dedicated Web Worker & Cancellation

To eliminate the main-thread UI freeze measured in Firefox (`121,669 ms` event-loop stall during single-threaded WASM inference), ONNX inference was moved into a dedicated ES module Web Worker (`src/utils/bgRemoval/bgRemovalWorker.js`) with zero COOP/COEP changes, identical pinned models/SHA-256 verification, CacheStorage reuse, and immediate cancellation via `worker.terminate()`.

### Before vs After Main-Thread Responsiveness (`tests/e2e/bg-removal.spec.js`, 9/9 PASS)

| Browser | Metric | Before (Main Thread) | After (Web Worker) |
| --- | --- | --- | --- |
| Firefox | `portrait.png` max event-loop gap | **`121,669 ms`** (`27` ticks) | **`67 ms`** (`2,386` ticks, `-99.94%`) |
| Firefox | All 4 formats max gap | ~`122,000 ms` | **`60–148 ms`** |
| Firefox | Cancel latency (`worker.terminate()`) | Not supported | **`1 ms`** (clean recovery: `126,229 ms`) |
| Chromium | All 4 formats max gap | ~`8,600–10,600 ms` | **`64–105 ms`** (`188–235` ticks) |
| Chromium | Cancel latency (`worker.terminate()`) | Not supported | **`2 ms`** (clean recovery: `10,374 ms`) |
| WebKit | All 4 formats max gap | ~`14,100–16,700 ms` | **`64–390 ms`** (`222–260` ticks) |
| WebKit | Cancel latency (`worker.terminate()`) | Not supported | **`1 ms`** (clean recovery: `16,000 ms`) |

- **UI integration:** `PhotoUploader.jsx` and `SponsorLogoEditor.jsx` display live stage progress (`loading-model`, `verifying-model`, `initializing`, `inferring`, `finalizing`), expose a cancel button backed by `AbortController`, abort on modal close/unmount, guard stale state updates, and suppress error toasts on intentional cancellation.
- **Additional checks:** `npm run lint` (0 warnings), `test:unit` (449/449), `test:next-api` (49/49), `test:edge` (115/115), `test:contract` (21 + 49 + 6), OCR unit tests (11/11), `npm run build` (0 embedded Zod 3.x / `@imgly` hits), and `tests/photos.browser.spec.js` (2/2).
