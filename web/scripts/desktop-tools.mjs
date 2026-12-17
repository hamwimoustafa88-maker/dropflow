// SPDX-License-Identifier: GPL-3.0-or-later
// Builds the offline bundle of the utilities (the /tools hub and every /tools/<slug> page, Arabic and English) for the Windows app's
// Tools window: a static export (next.config.ts, DROPFLOW_DESKTOP_EXPORT=1) trimmed to those pages and their own scripts, styles and
// fonts, plus tools-index.json (names and search words, read by the app's Ctrl+K search). Output: web/.desktop-tools/ (gitignored);
// installer/build.ps1 and the release workflows copy it into the app folder as tools-web/.
//
//   node scripts/desktop-tools.mjs            build the export, then assemble the bundle
//   node scripts/desktop-tools.mjs --assemble assemble from an existing .next-desktop/ (no build)
//
// The export build uses .next/ as its working folder, which would replace a normal website build: an existing .next/ is moved aside
// and put back afterwards. The bundle must not load anything from another site: every script, style, font, icon and image the pages
// reference is checked to be a local file that is copied with them, and the build fails otherwise.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const EXPORT = join(root, ".next-desktop");
const OUT = join(root, ".desktop-tools");
const LOCALES = ["ar", "en"];

const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));

/** Every utility (data files), in the order of the site's hub. */
export function utilities(webRoot = root) {
  const dir = join(webRoot, "src", "data", "utilities");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .flatMap((f) => readJson(join(dir, f)));
}

/** The `utilities` messages of one locale: the main file merged with every group file. */
export function utilityMessages(locale, webRoot = root) {
  const merged = { ...(readJson(join(webRoot, "messages", `${locale}.json`)).utilities ?? {}) };
  const groups = join(webRoot, "messages", "groups");
  for (const f of readdirSync(groups).filter((n) => n.endsWith(`.${locale}.json`)).sort()) Object.assign(merged, readJson(join(groups, f)).utilities ?? {});
  return merged;
}

/** tools-index.json: what the app's search needs, nothing else. */
export function buildIndex(webRoot = root) {
  const m = Object.fromEntries(LOCALES.map((l) => [l, utilityMessages(l, webRoot)]));
  const list = utilities(webRoot);
  const categories = [...new Set(list.map((u) => u.category))];
  return {
    version: 1,
    categories: Object.fromEntries(categories.map((c) => [c, { en: m.en.categories?.[c] ?? c, ar: m.ar.categories?.[c] ?? c }])),
    tools: list.map((u) => {
      for (const l of LOCALES) if (!m[l][u.slug]?.name) throw new Error(`desktop-tools: no ${l} name for ${u.slug}`);
      return {
        slug: u.slug,
        category: u.category,
        en: m.en[u.slug].name,
        ar: m.ar[u.slug].name,
        enDescription: m.en[u.slug].description ?? "",
        arDescription: m.ar[u.slug].description ?? "",
        keywords: u.keywords ?? [],
      };
    }),
  };
}

/** Local files an HTML page loads (scripts, styles, preloads, icons, images), and any such reference to another site. */
export function references(html) {
  const local = new Set();
  const remote = [];
  const tags = html.match(/<(?:script|link|img|source|video|audio|iframe)\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const rel = /\brel="([^"]*)"/i.exec(tag)?.[1]?.toLowerCase() ?? "";
    // <link rel="canonical|alternate"> are addresses for search engines, never requested by the browser.
    if (/^link/i.test(tag.slice(1)) && /\b(canonical|alternate)\b/.test(rel)) continue;
    for (const [, attr, value] of tag.matchAll(/\b(src|href|srcset)="([^"]*)"/gi)) {
      for (const url of attr.toLowerCase() === "srcset" ? value.split(",").map((s) => s.trim().split(/\s+/)[0]) : [value]) {
        if (!url || url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("#")) continue;
        if (/^(?:[a-z]+:)?\/\//i.test(url)) remote.push(url);
        else if (url.startsWith("/")) local.add(decodeURI(url.split(/[?#]/)[0]));
      }
    }
  }
  return { local: [...local], remote };
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}

function build() {
  const saved = join(root, ".next-web-saved");
  const hadBuild = existsSync(join(root, ".next"));
  if (existsSync(saved)) throw new Error(`desktop-tools: ${saved} exists (an earlier run stopped half way): put it back as .next or delete it`);
  if (hadBuild) renameSync(join(root, ".next"), saved);
  try {
    rmSync(EXPORT, { recursive: true, force: true });
    // The same preparation `npm run build` gets from "prebuild" (engines under /vendor, the share-image font): a fresh
    // checkout (CI, the release) has neither, and the share image then failed to prerender during the export.
    for (const step of ["vendor.mjs", "og-font.mjs"]) {
      const p = spawnSync(process.execPath, [join(root, "scripts", step)], { cwd: root, stdio: "inherit" });
      if (p.status !== 0) throw new Error(`desktop-tools: scripts/${step} failed (exit ${p.status})`);
    }
    // `next build` sometimes stops with a "SecurityFatalError" notice on this machine: retry a few times.
    for (let attempt = 1; ; attempt++) {
      const r = spawnSync(process.execPath, [join(root, "node_modules", "next", "dist", "bin", "next"), "build"], {
        cwd: root,
        stdio: "inherit",
        env: { ...process.env, DROPFLOW_DESKTOP_EXPORT: "1", NEXT_TELEMETRY_DISABLED: "1" },
      });
      if (r.status === 0) break;
      if (attempt >= 4) throw new Error(`desktop-tools: the export build failed (exit ${r.status})`);
      console.warn(`desktop-tools: build attempt ${attempt} failed, retrying`);
    }
  } finally {
    rmSync(join(root, ".next"), { recursive: true, force: true });
    if (hadBuild) renameSync(saved, join(root, ".next"));
  }
}

function assemble() {
  if (!existsSync(EXPORT)) throw new Error("desktop-tools: no .next-desktop/ export (run without --assemble)");
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const copy = (rel) => {
    const from = join(EXPORT, rel);
    const to = join(OUT, rel);
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to, { recursive: true });
  };

  const slugs = utilities().map((u) => u.slug);
  const pages = LOCALES.flatMap((l) => [`${l}/tools.html`, ...slugs.map((s) => `${l}/tools/${s}.html`)]);
  const missing = pages.filter((p) => !existsSync(join(EXPORT, p)));
  if (missing.length) throw new Error(`desktop-tools: pages missing from the export: ${missing.slice(0, 5).join(", ")}`);

  // The client code (chunks, styles, self-hosted fonts) and the page shown for anything else.
  copy("_next/static");
  for (const f of ["404.html", "icon.svg"]) if (existsSync(join(EXPORT, f))) copy(f);
  const assets = new Set();
  const remote = new Set();
  for (const p of pages) {
    copy(p);
    const refs = references(readFileSync(join(EXPORT, p), "utf8"));
    refs.remote.forEach((u) => remote.add(`${p}: ${u}`));
    for (const r of refs.local) if (!r.startsWith("/_next/static/")) assets.add(r.slice(1));
  }
  if (remote.size) throw new Error(`desktop-tools: a page loads something from another site:\n${[...remote].slice(0, 10).join("\n")}`);
  for (const a of assets) {
    const file = join(EXPORT, a);
    if (existsSync(file) && statSync(file).isFile()) copy(a);
    else if (!existsSync(join(EXPORT, `${a}.html`))) throw new Error(`desktop-tools: a page loads /${a}, which the export does not have`);
  }
  // Styles load fonts and pictures with url(): those must be local too.
  for (const css of walk(join(OUT, "_next", "static")).filter((f) => f.endsWith(".css"))) {
    for (const [, u] of readFileSync(css, "utf8").matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
      if (/^(?:[a-z]+:)?\/\//i.test(u) && !u.startsWith("data:")) throw new Error(`desktop-tools: ${relative(OUT, css)} loads ${u}`);
    }
  }
  // Source maps are not needed by the app.
  for (const f of walk(OUT).filter((f) => f.endsWith(".map"))) rmSync(f);

  const index = buildIndex();
  writeFileSync(join(OUT, "tools-index.json"), JSON.stringify(index));
  const files = walk(OUT);
  const bytes = files.reduce((n, f) => n + statSync(f).size, 0);
  console.log(`desktop-tools: ${index.tools.length} tools x ${LOCALES.length} languages, ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB -> ${relative(process.cwd(), OUT) || "."}${sep}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!process.argv.includes("--assemble")) build();
  assemble();
}
