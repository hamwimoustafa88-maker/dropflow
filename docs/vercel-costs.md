# Vercel costs and limits

DropFlow's website does **no processing on a server**: conversions, OCR and background removal run in the visitor's browser
(WebAssembly). Vercel only serves static files, so a traffic spike costs **bandwidth and requests, never CPU**.

## What a visitor costs

| Item | Size | When |
|---|---|---|
| A page (HTML, CSS, JS) | a few hundred KB | every new visit |
| Video/audio engine (`/vendor/ffmpeg/ffmpeg-core.wasm`) | 31 MB (sent brotli-compressed) | first video/audio job |
| OCR (`/vendor/tesseract`, Arabic + English data) | ~16 MB | first OCR job |
| Background removal (`/vendor/ort` + `u2netp.onnx`) | ~18 MB | first background removal |

After the first use the service worker keeps these files on the device (cache-first, versioned cache), and a revalidation by a
browser without the service worker answers **304 with 0 bytes** (measured on the live site, 2026-11-12). So a returning visitor
costs almost nothing; long-lived `immutable` headers on `/vendor` would save only those small 304 requests and need versioned
paths everywhere, so they were not added.

Plan figures (vercel.com/pricing, 2026-11-12): Hobby 100 GB Fast Data Transfer + 1M CDN requests a month; Pro $20/month with
1 TB + 10M, then $0.15/GB and $2 per 1M requests. Vercel describes Hobby as being for personal, non-commercial projects.

## Done in the repository

- The locale proxy (`src/proxy.ts`) runs only for paths without a language (`/app` → `/ar/app`); `/ar/*` and `/en/*` pages
  never invoke it. The matcher is checked by `src/lib/__tests__/proxy-matcher.test.ts`.

## To do in the Vercel dashboard (not applied from Claude: production changes need the owner)

1. **Spend limit** (Pro): Team → Settings → Billing → *Spend Management* → set an amount (for example $20), turn on
   *Pause production deployments* at 100 %, keep the e-mail/SMS alerts at 50/75/100 %. On Hobby there is no on-demand billing;
   Vercel limits the account instead when the included usage runs out.
2. **Rate limit on the heavy engine files**: Project `dropflow` → Firewall → *Add rule*:
   - If: **Path** matches regex `^/vendor/.+\.(wasm|onnx|gz)$`
   - Then: **Rate limit**, fixed window **600 s**, **200** requests, key **IP**, action **Deny** (429), for 10 minutes.
   - A real visitor needs about 10 of these files once; the rule only stops someone downloading them in a loop.
   - Do **not** use *Challenge* / Attack Challenge Mode here: a challenge page blocks the browser's background engine downloads
     (the site once sat behind a bot checkpoint that showed visitors a dark page).
3. Watch **Usage** (Fast Data Transfer, CDN Requests) for a month before changing plan.

## Deployment storage (checked 2026-12-17)

The dashboard showed 3.61 GB for this project. Cause: every deployment keeps its own copy of the output, about 90 MB each
(`public/vendor` alone is 72 MB: ffmpeg 31, tesseract 16, ort 14, pdfjs 5, models 4.4, heif 2), and 39 deployments were kept.
About half were Preview deployments of Dependabot branches, most of which (NuGet, GitHub Actions) do not touch the site at all.

- **Done (project setting, not in the repo):** Settings → Git → Ignored Build Step =
  `[ "$VERCEL_GIT_COMMIT_REF" != "main" ] && exit 0; git diff --quiet "${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}" HEAD -- . ../catalog`.
  Only `main` builds, and only when `web/` or `catalog/` changed since the last successful deployment (a missing SHA in the
  shallow clone makes git fail, so the build runs: the safe side). Dependabot web bumps get no preview; CI still tests them.
  Verified: the docs-only push 5a405c6 was skipped (state CANCELED, no build).
- **Done (dashboard, 2026-12-17, owner's permission):** Settings → Build and Deployment → Deployment Retention Policy:
  Canceled / Errored / Pre-Production = 1 week, Production = 30 days (was 30 days for all; 30 days is the Hobby maximum).
  The current production deployment is never deleted; deleted ones stay restorable for a while under Settings → Security.
- Not wanted for now (owner, 2026-12-17): moving `/vendor` off Vercel (see below) would cut each deployment to ~20 MB but
  adds a second origin.

## If traffic grows

- Above ~500 GB a month, or a bill above ~$50: move only `/vendor` (the engines) to Cloudflare R2 behind a subdomain (no egress
  fees). The CSP and the service worker must allow that origin; user files still never leave the device.
- Coolify on a small VPS behind Cloudflare is the fallback for the whole site (DNS switch). It needs its own build/headers setup
  (`scripts/csp-hashes.mjs` expects Vercel's build layout) and a test run before it is relied on.
