import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { INDEXED_PAGES, languages } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

// Static either way; said explicitly because the desktop static export (DROPFLOW_DESKTOP_EXPORT) requires it.
export const dynamic = "force-static";

// Every page offered to search engines (src/data/indexed-pages.json) in every locale, each with its hreflang alternates (ar, en, x-default -> Arabic).
export default function sitemap(): MetadataRoute.Sitemap {
  return INDEXED_PAGES.flatMap((path) =>
    routing.locales.map((locale) => ({
      url: `${SITE_URL}/${locale}${path}`,
      changeFrequency: path === "" || path === "/app" ? ("weekly" as const) : ("monthly" as const),
      priority: path === "" ? 1 : path === "/app" ? 0.9 : path.startsWith("/convert/") ? 0.7 : path === "/tools" ? 0.6 : path.startsWith("/tools/") ? 0.5 : path === "/cli" ? 0.5 : 0.3,
      alternates: { languages: languages(path, SITE_URL) },
    })),
  );
}
