// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import { routing } from "@/i18n/routing";
import { PAGE_GUIDES } from "../page-guides";
import { INDEXED_PAGES, MAX_TITLE, PAGES, pageMetadata } from "../seo";

const words = (g: (typeof PAGE_GUIDES)[string][string]) => [...g.sections.flatMap((s) => [s.h, ...s.p]), ...g.faq.flatMap((f) => [f.q, f.a])].join(" ").split(/\s+/).length;
const meta = (path: string) => pageMetadata({ locale: "ar", path, title: "t", description: "d", imageAlt: "i" });

describe("pages offered to search engines", () => {
  it("are real pages, listed once", () => {
    expect(new Set(INDEXED_PAGES).size).toBe(INDEXED_PAGES.length);
    for (const p of INDEXED_PAGES) expect(PAGES, p).toContain(p);
  });

  it("include a tool or conversion exactly when it has guide text in both languages", () => {
    const listed = INDEXED_PAGES.filter((p) => /^\/(tools|convert)\//.test(p)).sort();
    for (const l of routing.locales) expect(Object.keys(PAGE_GUIDES[l]).sort(), l).toEqual(listed);
  });

  it("are the whole sitemap, and every other page says noindex, follow", () => {
    expect(sitemap()).toHaveLength(INDEXED_PAGES.length * routing.locales.length);
    for (const p of PAGES) expect(meta(p).robots, p).toEqual(INDEXED_PAGES.includes(p) ? undefined : { index: false, follow: true });
  });
});

describe("guide texts", () => {
  it("have enough to say, the same shape in both languages, and titles that fit", () => {
    for (const [path, ar] of Object.entries(PAGE_GUIDES.ar)) {
      const en = PAGE_GUIDES.en[path];
      expect(ar.sections.map((s) => s.p.length), path).toEqual(en.sections.map((s) => s.p.length));
      expect(ar.faq.length, path).toBe(en.faq.length);
      for (const g of [ar, en]) {
        expect(words(g), path).toBeGreaterThan(180);
        expect(!!g.title, path).toBe(path.startsWith("/tools/"));
        expect(g.title?.length ?? 0, path).toBeLessThanOrEqual(MAX_TITLE);
      }
    }
  });
});
