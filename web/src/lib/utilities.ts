// SPDX-License-Identifier: GPL-3.0-or-later
// Utilities: tools that need no file (generators, calculators, encoders, design helpers…). Each one is a static page
// /<locale>/tools/<slug> that runs entirely in the visitor's browser; the hub is /<locale>/tools.
//
// The list is data, one JSON file per group so parallel work never touches the same file:
//   src/data/utilities/<group>.json   -> [{ "slug", "category", "keywords"? }]
//   src/utilities/<group>/index.ts    -> { "<slug>": () => import("./Component") }
//   messages/groups/<group>.<locale>.json -> { "utilities": { "<slug>": { "name", "description", ... } } }
// The build scripts (csp-hashes.mjs, next.config.ts) read the same JSON files to know every page.
import dev from "@/data/utilities/dev.json";
import studio from "@/data/utilities/studio.json";

export const UTILITY_CATEGORIES = [
  "developer",
  "text",
  "security",
  "design",
  "social",
  "media",
  "business",
  "calculators",
  "time",
] as const;
export type UtilityCategory = (typeof UTILITY_CATEGORIES)[number];

export interface UtilityMeta {
  /** URL part and message key: lower-case words joined by "-". */
  slug: string;
  category: UtilityCategory;
  /** Extra search words (formats, synonyms, Arabic words) for the hub filter and Ctrl+K. */
  keywords?: string[];
}

export const UTILITIES: readonly UtilityMeta[] = [...(dev as UtilityMeta[]), ...(studio as UtilityMeta[])];

export function utilityBySlug(slug: string): UtilityMeta | undefined {
  return UTILITIES.find((u) => u.slug === slug);
}

export function utilitiesIn(category: UtilityCategory): UtilityMeta[] {
  return UTILITIES.filter((u) => u.category === category);
}
