// SPDX-License-Identifier: GPL-3.0-or-later
// The Ctrl+K command palette's data model and ranking. Pure (no DOM), so it is unit-tested in Node.
//
// The index is built on the server at build time (src/app/[locale]/palette.json/route.ts) into one small static JSON per
// locale: names and search words only, never descriptions or a utility's own strings. The palette downloads it the first
// time it opens, from this site's own origin.
import { normalizeSearch } from "./search";

/** page = a main page, tool = a web-app tool, conv = a web-app conversion, util = a utility (/tools/<slug>), pair = a popular conversion page. */
export type PaletteKind = "page" | "tool" | "conv" | "util" | "pair";

export interface PaletteEntry {
  /** Stable id, also the key of favourites and recents: "util:uuid-generator", "tool:img.compress", "conv:image:png", "pair:heic-to-jpg", "page:/cli". */
  id: string;
  k: PaletteKind;
  /** Name shown in the list. */
  n: string;
  /** Group shown next to the name (a category), optional. */
  g?: string;
  /** Extra search words (formats, synonyms, English words on the Arabic index), space-separated. */
  w?: string;
  /** Path after the locale: "/tools/uuid-generator", "/app?tool=img.compress". */
  h: string;
}

export interface PaletteIndex {
  locale: string;
  entries: PaletteEntry[];
}

/** Kinds in the order their groups are listed when the search box is empty. */
export const KIND_ORDER: readonly PaletteKind[] = ["page", "util", "tool", "conv", "pair"];

/** The web-app link of a tool or a conversion: /app?tool=<operation>[&cat=<category>]. */
export function appHref(operation: string, category?: string): string {
  const q = new URLSearchParams({ tool: operation });
  if (category) q.set("cat", category);
  return `/app?${q.toString()}`;
}

/** Reads /app?tool=…&cat=… back; null when there is no (valid) tool. Operations are catalog ids or "convert:<ext>". */
export function parseAppTool(search: string): { tool: string; cat?: string } | null {
  const q = new URLSearchParams(search);
  const tool = q.get("tool") ?? "";
  if (!/^(convert:[a-z0-9]{1,8}|[a-z]{2,6}\.[a-z0-9-]{1,40})$/.test(tool)) return null;
  const cat = q.get("cat") ?? "";
  return /^[a-z]{2,20}$/.test(cat) ? { tool, cat } : { tool };
}

/** Palette id of an operation run in the web app ("img.compress" -> "tool:img.compress", "convert:png" + image -> "conv:image:png"). */
export function appEntryId(operation: string, category?: string): string {
  return operation.startsWith("convert:") ? `conv:${category || "other"}:${operation.slice(8)}` : `tool:${operation}`;
}

/** Score of one entry for a query (0 = no match). Every word must appear; names count more than groups and search words. */
export function score(entry: PaletteEntry, words: readonly string[]): number {
  if (words.length === 0) return 1;
  const name = normalizeSearch(entry.n);
  const rest = normalizeSearch(`${entry.g ?? ""} ${entry.w ?? ""} ${entry.id.replace(/[:.\-/]/g, " ")}`);
  const nameWords = name.split(/[\s→/()،,.-]+/).filter(Boolean);
  let total = 0;
  for (const w of words) {
    if (name === w) total += 100;
    else if (name.startsWith(w)) total += 60;
    else if (nameWords.some((x) => x.startsWith(w))) total += 40;
    else if (name.includes(w)) total += 25;
    else if (rest.split(/\s+/).some((x) => x.startsWith(w))) total += 12;
    else if (rest.includes(w)) total += 6;
    else return 0;
  }
  // Short names first among equals; main pages and utilities slightly before the long list of conversions.
  const kindBonus = entry.k === "page" ? 3 : entry.k === "util" || entry.k === "tool" ? 2 : entry.k === "pair" ? 1 : 0;
  return total + kindBonus - Math.min(entry.n.length, 60) / 100;
}

/** Entries matching the query, best first (at most `limit`). */
export function search(entries: readonly PaletteEntry[], query: string, limit = 40): PaletteEntry[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return entries
    .map((e, i) => ({ e, i, s: score(e, words) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}

/** Looks ids up in the index, keeping the ids' order and dropping unknown ones. */
export function resolve(entries: readonly PaletteEntry[], ids: readonly string[]): PaletteEntry[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  return ids.map((id) => byId.get(id)).filter((e): e is PaletteEntry => !!e);
}
