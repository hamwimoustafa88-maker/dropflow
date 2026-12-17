import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const isProd = process.env.NODE_ENV === "production";
// DROPFLOW_DESKTOP_EXPORT=1 (scripts/desktop-tools.mjs): a static export of the pages for the Windows app's offline Tools window,
// built into .next-desktop/ (never deployed). Export has no server, so no redirects, headers or proxy: the app serves the files
// itself and blocks every other request (src/DropFlow.App/Tools). The normal build is untouched when the variable is not set.
const desktopExport = process.env.DROPFLOW_DESKTOP_EXPORT === "1";

// DropFlow Web must never send a file anywhere. Besides the code never doing so, the browser enforces it: on /app the
// page, its Web Workers (module workers take their policy from their OWN script response, hence the headers on
// /_next/static and /vendor too) and the service worker may only talk to their own origin (static assets and WASM),
// with ONE exception: `https:` in connect-src lets the "drop a link" feature download the file at an address the
// user gave (src/engine/lib/fetch-link.ts, a GET without credentials or body; the static no-upload test allows no
// other network call). Forms, beacons over http, WebSockets and image pings stay blocked.
// 'unsafe-inline' scripts are Next's inline bootstrap, and only a fallback: the production build replaces it with the hashes of
// exactly those scripts (withHashes below); 'wasm-unsafe-eval' lets ffmpeg.wasm / pdf.js compile WebAssembly;
// media-src blob: plays the converted audio/video previews.
const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self' data: blob:",
  "connect-src 'self' blob: data: https:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

// Every other page (landing, legal pages) is static HTML that loads only its own scripts, styles, fonts and images.
// JSON-LD is a data block (type="application/ld+json"), never executed, so it needs nothing here. As above, 'unsafe-inline' in
// script-src is replaced by the page's script hashes in the production build.
const SITE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// Utility pages (/tools/*) play sounds and recordings made in the page (blob: URLs), so they also allow media-src blob:.
const TOOLS_CSP = `${SITE_CSP}; media-src 'self' blob:`;

// The few utilities that need a device ask the browser for it only after a button press; their pages alone may do so
// (every other page keeps camera=(), microphone=(), geolocation=()). display-capture is the screen recorder's share.
const DEVICE_PAGES: Record<string, string> = {
  "audio-recorder": "camera=(), microphone=(self), geolocation=(), browsing-topics=()",
  "screen-recorder": "camera=(), microphone=(self), display-capture=(self), geolocation=(), browsing-topics=()",
  "webcam-snapshot": "camera=(self), microphone=(), geolocation=(), browsing-topics=()",
  "prayer-times": "camera=(), microphone=(), geolocation=(self), browsing-topics=()",
};

// The site's own origin: replaces the CDN's default `Access-Control-Allow-Origin: *` (nothing here is meant for other sites).
const ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || "https://dropflow.scouthub.dev").replace(/\/+$/, "");

// Sent on every response. COOP alone isolates the browsing context from pop-ups/openers; no COEP is sent: ffmpeg.wasm
// runs as the SINGLE-thread core, which needs no SharedArrayBuffer, so cross-origin isolation is not needed.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Access-Control-Allow-Origin", value: ORIGIN },
];

// Static pages whose CSP carries the SHA-256 hashes of their own inline scripts. csp-hashes.json is written by
// scripts/csp-hashes.mjs after the first build pass and read here by the second (see package.json "build"); without it a page
// keeps the plain policy. With hashes present they REPLACE 'unsafe-inline' in script-src: only Next's own inline scripts of
// that exact build may run (styles keep 'unsafe-inline': Next and the components set inline styles).
const LOCALES = ["ar", "en"];
const PAIRS_FILE = [typeof __dirname !== "undefined" ? join(__dirname, "src", "data", "pairs.json") : "", join(process.cwd(), "src", "data", "pairs.json"), join(process.cwd(), "web", "src", "data", "pairs.json")].find((f) => f && existsSync(f));
const PAIR_PAGES: string[] = PAIRS_FILE ? (JSON.parse(readFileSync(PAIRS_FILE, "utf8")).pairs as { slug: string }[]).map((p) => `/convert/${p.slug}`) : [];
// The utility pages (/tools and /tools/<slug>) from src/data/utilities/*.json, found next to this file like pairs.json.
const UTILITY_DIR = [typeof __dirname !== "undefined" ? join(__dirname, "src", "data", "utilities") : "", join(process.cwd(), "src", "data", "utilities"), join(process.cwd(), "web", "src", "data", "utilities")].find((d) => d && existsSync(d));
const UTILITY_PAGES: string[] = UTILITY_DIR
  ? ["/tools", ...readdirSync(UTILITY_DIR).filter((f) => f.endsWith(".json")).flatMap((f) => (JSON.parse(readFileSync(join(UTILITY_DIR, f), "utf8")) as { slug: string }[]).map((u) => `/tools/${u.slug}`))]
  : [];
// Settings, guides and the comparison page (src/data/site-pages.json).
const SITE_PAGES_FILE = [typeof __dirname !== "undefined" ? join(__dirname, "src", "data", "site-pages.json") : "", join(process.cwd(), "src", "data", "site-pages.json"), join(process.cwd(), "web", "src", "data", "site-pages.json")].find((f) => f && existsSync(f));
const SITE_PAGES: string[] = SITE_PAGES_FILE ? (JSON.parse(readFileSync(SITE_PAGES_FILE, "utf8")).pages as string[]) : [];
const HASHED_PAGES = ["", "/privacy", "/terms", "/cli", ...SITE_PAGES, ...PAIR_PAGES, ...UTILITY_PAGES];
// Looked up next to this file first: a build tool may evaluate the config with another working directory (Vercel did).
const HASH_FILE = [
  typeof __dirname !== "undefined" ? join(__dirname, "csp-hashes.json") : "",
  join(process.cwd(), "csp-hashes.json"),
  join(process.cwd(), "web", "csp-hashes.json"),
].find((f) => f && existsSync(f));
const CSP_HASHES: Record<string, string[]> = HASH_FILE ? JSON.parse(readFileSync(HASH_FILE, "utf8")) : {};
const withHashes =(policy: string, hashes: string[] | undefined) =>
  hashes?.length
    ? policy
        .split("; ")
        .map((d) =>
          d.startsWith("script-src ")
            ? [...d.split(" ").filter((s) => s !== "'unsafe-inline'"), ...hashes].join(" ")
            : d,
        )
        .join("; ")
    : policy;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(desktopExport ? { output: "export" as const, distDir: ".next-desktop", trailingSlash: false, images: { unoptimized: true } } : {}),
  // A stable build id (the commit on Vercel) keeps the inline bootstrap scripts identical between the two build passes, so the
  // CSP hashes computed after the first pass match the HTML of the second (see scripts/csp-hashes.mjs).
  generateBuildId: async () => process.env.VERCEL_GIT_COMMIT_SHA || process.env.DROPFLOW_BUILD_ID || "dropflow-local",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  ...(desktopExport ? {} : { redirects, headers }),
};

// Arabic first: "/" always opens the Arabic site (308), never guessed from Accept-Language; the switcher is visible.
async function redirects() {
  return [{ source: "/", destination: "/ar", permanent: true }];
}

async function headers() {
  const csp = { key: "Content-Security-Policy", value: APP_CSP };
  // Later entries override earlier ones for the same header, so the strict /app policy below wins over the site policy.
  return [
    { source: "/:path*", headers: [...SECURITY_HEADERS, ...(isProd ? [{ key: "Content-Security-Policy", value: SITE_CSP }] : [])] },
    ...Object.entries(DEVICE_PAGES).map(([slug, value]) => ({ source: `/:locale(ar|en)/tools/${slug}`, headers: [{ key: "Permissions-Policy", value }] })),
    {
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Service-Worker-Allowed", value: "/" },
      ],
    },
    ...(isProd
      ? [
          {
            source: "/:locale(ar|en)/app",
            headers: [csp, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "no-referrer" }],
          },
          { source: "/_next/static/:path*", headers: [csp] },
          ...LOCALES.flatMap((locale) => [
            ...HASHED_PAGES.map((page) => ({
              source: `/${locale}${page}`,
              headers: [{ key: "Content-Security-Policy", value: withHashes(page.startsWith("/tools/") ? TOOLS_CSP : SITE_CSP, CSP_HASHES[`/${locale}${page}`]) }],
            })),
            {
              source: `/${locale}/app`,
              headers: [{ key: "Content-Security-Policy", value: withHashes(APP_CSP, CSP_HASHES[`/${locale}/app`]) }],
            },
          ]),
          { source: "/vendor/:path*", headers: [csp] },
        ]
      : []),
  ];
}

const withNextIntl = createNextIntlPlugin();
export default withNextIntl(nextConfig);
