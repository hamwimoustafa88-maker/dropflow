// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { buildIndex, references, utilities } from "../../../scripts/desktop-tools.mjs";
import { DESKTOP_EXPORT } from "../desktop";

describe("desktop Tools bundle", () => {
  it("indexes every utility with an Arabic and an English name for the app's search", () => {
    const index = buildIndex();
    const slugs = utilities().map((u: { slug: string }) => u.slug);
    expect(index.version).toBe(1);
    expect(index.tools.map((t: { slug: string }) => t.slug)).toEqual(slugs);
    expect(slugs.length).toBeGreaterThanOrEqual(90);
    for (const t of index.tools) {
      expect(t.en.length, t.slug).toBeGreaterThan(0);
      expect(t.ar.length, t.slug).toBeGreaterThan(0);
      expect(index.categories[t.category], t.slug).toBeDefined();
    }
    expect(index.categories.developer).toEqual({ en: "Developer", ar: "للمطورين" });
  });

  it("finds what a page loads and anything loaded from another site", () => {
    const html = `<link rel="stylesheet" href="/_next/static/a.css"><link rel="canonical" href="https://dropflow.scouthub.dev/en/tools">
      <link rel="alternate" hrefLang="ar" href="https://dropflow.scouthub.dev/ar/tools"><script src="/_next/static/b.js?x=1"></script>
      <img srcset="/icons/a%20b.png 1x, //cdn.example/x.png 2x"><img src="data:image/png;base64,AA"><script src="https://cdn.example/c.js"></script>`;
    const r = references(html);
    expect(r.local.sort()).toEqual(["/_next/static/a.css", "/_next/static/b.js", "/icons/a b.png"]);
    expect(r.remote).toEqual(["//cdn.example/x.png", "https://cdn.example/c.js"]);
  });

  it("is off in the normal website build", () => {
    expect(DESKTOP_EXPORT).toBe(false);
  });
});
