// SPDX-License-Identifier: GPL-3.0-or-later
// Builds the command palette's index for one locale (server / build time only; see src/app/[locale]/palette.json/route.ts).
// Names and search words only: every page carries the palette, so the index stays small and is fetched on first use.
import { DEFAULT_IMAGE_CAPS, getImageCaps, setImageCaps } from "@/engine/caps";
import { formatLabel, webTools } from "@/engine/catalog-web";
import type { Registry } from "@/engine/registry";
import { WEB_EXTRA_OUTPUTS } from "@/engine/wheel";
import { categories, type CatalogCategory } from "./catalog";
import { PAIRS, formatName } from "./pairs";
import { appHref, type PaletteEntry } from "./palette";
import { UTILITIES } from "./utilities";

/** The main pages, as paths after the locale. Their names are `palette.pages.<key>`. */
export const MAIN_PAGES = [
  { key: "home", path: "" },
  { key: "app", path: "/app" },
  { key: "tools", path: "/tools" },
  { key: "cli", path: "/cli" },
  { key: "settings", path: "/settings" },
  { key: "verify", path: "/guides/verify-no-upload" },
  { key: "install", path: "/guides/install-offline" },
  { key: "compare", path: "/compare/local-vs-cloud" },
  { key: "privacy", path: "/privacy" },
  { key: "terms", path: "/terms" },
] as const;

/** Converters that need a runtime probe (the ffmpeg core) are taken at their word: the app checks again with the real files. */
const PROBED: ReadonlySet<string> = new Set(["media"]);
const PROBED_CATEGORIES: ReadonlySet<string> = new Set(["audio", "video"]);

/** Every (category, output) the web app converts: catalog categories on the web, outputs some registered converter really writes. */
export function webConversions(registry: Pick<Registry, "converters">, cats: readonly CatalogCategory[] = categories): { cat: CatalogCategory; out: string }[] {
  // A current Chromium browser (WebP encoder, AVIF decoder): the index is shared by every visitor; the app re-checks on drop.
  const saved = getImageCaps();
  setImageCaps({ ...DEFAULT_IMAGE_CAPS, encode: { ...DEFAULT_IMAGE_CAPS.encode, webp: true }, decodeAvif: true });
  try {
    const out: { cat: CatalogCategory; out: string }[] = [];
    for (const cat of cats) {
      if (!cat.platforms.includes("web")) continue;
      for (const target of new Set([...cat.outputs, ...(WEB_EXTRA_OUTPUTS[cat.id] ?? [])])) {
        const op = `convert:${target}`;
        const ok = registry.converters.some((c) =>
          c.operations.includes(op) && (PROBED.has(c.id) ? PROBED_CATEGORIES.has(cat.id) : cat.inputs.some((ext) => ext !== target && c.supports(op, ext))),
        );
        if (ok) out.push({ cat, out: target });
      }
    }
    return out;
  } finally {
    setImageCaps(saved);
  }
}

export interface PaletteText {
  /** Name of a main page by key. */
  page: (key: (typeof MAIN_PAGES)[number]["key"]) => string;
  /** Search words of a main page (may be empty). */
  pageWords: (key: (typeof MAIN_PAGES)[number]["key"]) => string;
  /** Utility name / category name. */
  utility: (slug: string) => string;
  utilityCategory: (category: string) => string;
  /** "Convert {what} to {to}" style label of a conversion. */
  conversion: (from: string, to: string) => string;
  /** "{from} to {to}" label of a popular conversion page. */
  pair: (from: string, to: string) => string;
}

export function buildPaletteIndex(locale: "ar" | "en", registry: Pick<Registry, "converters">, text: PaletteText): PaletteEntry[] {
  const other = locale === "ar" ? "en" : "ar";
  const catName = (id: string | undefined) => {
    const c = categories.find((x) => x.id === id);
    return c ? c[locale] : undefined;
  };
  const implemented = new Set(registry.converters.flatMap((c) => c.operations));
  const entries: PaletteEntry[] = [];

  for (const p of MAIN_PAGES) entries.push({ id: `page:${p.path || "/"}`, k: "page", n: text.page(p.key), w: text.pageWords(p.key) || undefined, h: p.path || "/" });

  for (const u of UTILITIES) {
    entries.push({ id: `util:${u.slug}`, k: "util", n: text.utility(u.slug), g: text.utilityCategory(u.category), w: (u.keywords ?? []).join(" ") || undefined, h: `/tools/${u.slug}` });
  }

  for (const tool of webTools) {
    if (!implemented.has(tool.id)) continue;
    // The other language's name is a search word too (an Arabic visitor may type "compress").
    entries.push({ id: `tool:${tool.id}`, k: "tool", n: tool[locale], g: catName(tool.cat), w: tool[other], h: appHref(tool.id) });
  }

  for (const { cat, out } of webConversions(registry)) {
    const label = formatLabel(out);
    entries.push({
      id: `conv:${cat.id}:${out}`,
      k: "conv",
      n: text.conversion(cat[locale], label),
      g: cat[locale],
      // Input formats (a few) and the other language's category name: "heic", "photos".
      w: [out, cat[other], ...cat.inputs.slice(0, 8)].join(" "),
      h: appHref(`convert:${out}`, cat.id),
    });
  }

  for (const p of PAIRS) {
    entries.push({ id: `pair:${p.slug}`, k: "pair", n: text.pair(formatName(p.from, locale), formatName(p.to, locale)), w: `${p.from} ${p.to}`, h: `/convert/${p.slug}` });
  }
  return entries;
}
