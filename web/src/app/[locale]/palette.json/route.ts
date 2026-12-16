// SPDX-License-Identifier: GPL-3.0-or-later
// The command palette's index, one static JSON per locale, written at build time (generateStaticParams + no dynamic input).
// Names and search words only (src/lib/palette-data.ts); the palette fetches it from this origin the first time it opens.
import { getTranslations } from "next-intl/server";
import { registry } from "@/engine/registry";
import { routing } from "@/i18n/routing";
import { buildPaletteIndex } from "@/lib/palette-data";
import type { PaletteIndex } from "@/lib/palette";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const lang = locale === "en" ? "en" : "ar";
  const t = await getTranslations({ locale: lang, namespace: "palette" });
  const u = await getTranslations({ locale: lang, namespace: "utilities" });
  const entries = buildPaletteIndex(lang, registry, {
    page: (key) => t(`pages.${key}`),
    pageWords: (key) => t(`words.${key}`),
    utility: (slug) => u(`${slug}.name`),
    utilityCategory: (c) => u(`categories.${c}`),
    conversion: (what, to) => t("conversion", { what, to }),
    pair: (from, to) => t("pair", { from, to }),
  });
  const body: PaletteIndex = { locale: lang, entries };
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=0, must-revalidate" } });
}
