import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import sitePages from "@/data/site-pages.json";
import { SITE_MESSAGE_FILES } from "@/i18n/site-files";
import { PAGES } from "../seo";

const read = (...p: string[]) => JSON.parse(readFileSync(join(process.cwd(), ...p), "utf8"));
const keys = (o: unknown, p = ""): string[] =>
  typeof o === "object" && o !== null
    ? Object.entries(o).flatMap(([k, v]) => keys(v, Array.isArray(o) ? `${p}[${k}]` : p ? `${p}.${k}` : k))
    : [p];

describe("settings, guides and comparison pages", () => {
  it("are in the sitemap list, and their pages exist", () => {
    for (const p of sitePages.pages) {
      expect(PAGES).toContain(p);
      expect(() => readFileSync(join(process.cwd(), "src", "app", "[locale]", ...p.slice(1).split("/"), "page.tsx"))).not.toThrow();
    }
  });

  it("have the same message keys in Arabic and English (arrays included), with short meta descriptions", () => {
    for (const f of SITE_MESSAGE_FILES) {
      const en = read("messages", "site", `${f}.en.json`);
      const ar = read("messages", "site", `${f}.ar.json`);
      expect(keys(ar).sort()).toEqual(keys(en).sort());
      for (const tree of [en, ar]) {
        for (const k of keys(tree).filter((x) => x.endsWith("metaDescription"))) {
          const v = k.split(".").reduce((o: Record<string, unknown>, s) => o[s] as Record<string, unknown>, tree) as unknown as string;
          expect(v.length, k).toBeLessThanOrEqual(160);
        }
      }
    }
  });

  it("never name another product or company (owner's rule for these pages)", () => {
    // The comparison is generic: local tools vs upload-based tools (no web address, no "alternative to"). Browser names in the guide are the visitor's own tools.
    const text = SITE_MESSAGE_FILES.flatMap((f) => ["en", "ar"].map((l) => readFileSync(join(process.cwd(), "messages", "site", `${f}.${l}.json`), "utf8"))).join("\n");
    expect(text).not.toMatch(/alternative to|بديل ل|\.com\b|\.io\b|\.dev\b/i);
  });
});
