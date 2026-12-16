// SPDX-License-Identifier: GPL-3.0-or-later
// Search used by the utilities hub (and Ctrl+K): pure, so it is unit-tested without a browser.

export interface HubItem {
  slug: string;
  category: string;
  name: string;
  description: string;
  keywords: string[];
}

/** Arabic-friendly search text: lower case, no tashkeel or tatweel, alef forms joined, taa marbuta = haa. */
export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[̀-ͯ]/g, "");
}

export function matches(item: HubItem, query: string): boolean {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = normalizeSearch([item.name, item.description, item.slug.replace(/-/g, " "), ...item.keywords].join(" "));
  return words.every((w) => hay.includes(w));
}
