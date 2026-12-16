import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { webTools } from "@/engine/catalog-web";
import { registry } from "@/engine/registry";
import { mergeMessages } from "@/i18n/merge";
import { MESSAGE_GROUPS } from "@/i18n/groups";
import { SITE_MESSAGE_FILES } from "@/i18n/site-files";
import { PAIRS } from "../pairs";
import { appEntryId, appHref, parseAppTool, resolve, search, type PaletteEntry } from "../palette";
import { MAIN_PAGES, buildPaletteIndex, webConversions } from "../palette-data";
import { PAGES } from "../seo";
import { UTILITIES } from "../utilities";

const root = process.cwd();
const read = (...p: string[]) => JSON.parse(readFileSync(join(root, ...p), "utf8"));
type Tree = Record<string, unknown>;
const messages = (locale: string) =>
  mergeMessages(
    read("messages", `${locale}.json`),
    ...MESSAGE_GROUPS.map((g) => read("messages", "groups", `${g}.${locale}.json`)),
    ...SITE_MESSAGE_FILES.map((f) => read("messages", "site", `${f}.${locale}.json`)),
  ) as Tree;
const get = (tree: Tree, path: string): string => {
  const v = path.split(".").reduce<unknown>((o, k) => (o as Tree)?.[k], tree);
  if (typeof v !== "string") throw new Error(`missing message ${path}`);
  return v;
};
const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

function indexFor(locale: "ar" | "en"): PaletteEntry[] {
  const m = messages(locale);
  return buildPaletteIndex(locale, registry, {
    page: (k) => get(m, `palette.pages.${k}`),
    pageWords: (k) => get(m, `palette.words.${k}`),
    utility: (slug) => get(m, `utilities.${slug}.name`),
    utilityCategory: (c) => get(m, `utilities.categories.${c}`),
    conversion: (what, to) => fill(get(m, "palette.conversion"), { what, to }),
    pair: (from, to) => fill(get(m, "palette.pair"), { from, to }),
  });
}

describe("command palette index", () => {
  const en = indexFor("en");
  const ar = indexFor("ar");

  it("has every main page, utility, web-app tool and popular conversion page, with unique ids", () => {
    for (const idx of [en, ar]) {
      const ids = idx.map((e) => e.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const p of MAIN_PAGES) expect(ids).toContain(`page:${p.path || "/"}`);
      for (const u of UTILITIES) expect(ids).toContain(`util:${u.slug}`);
      for (const p of PAIRS) expect(ids).toContain(`pair:${p.slug}`);
      const implemented = registry.implementedOperations;
      for (const t of webTools.filter((x) => implemented.has(x.id))) expect(ids).toContain(`tool:${t.id}`);
    }
  });

  it("lists the browser's conversions, and nothing the web app cannot run", () => {
    const conv = webConversions(registry).map((c) => `${c.cat.id}:${c.out}`);
    for (const want of ["image:png", "image:webp", "image:pdf", "image:txt", "audio:mp3", "video:gif", "pdf:png"]) expect(conv).toContain(want);
    // Office documents and slides are desktop-only categories.
    expect(conv.some((c) => c.startsWith("document:") || c.startsWith("slides:"))).toBe(false);
    for (const c of en.filter((e) => e.k === "conv")) expect(parseAppTool(c.h.slice(4))).not.toBeNull();
  });

  it("links every page the palette offers to a real page of the site", () => {
    const paths = new Set(PAGES);
    for (const e of en.filter((x) => x.k !== "tool" && x.k !== "conv")) expect(paths.has(e.h === "/" ? "" : e.h), e.h).toBe(true);
    for (const e of en.filter((x) => x.k === "tool" || x.k === "conv")) expect(e.h.startsWith("/app?tool=")).toBe(true);
  });

  it("stays small: names and search words only, no descriptions", () => {
    for (const [locale, idx] of [["en", en], ["ar", ar]] as const) {
      const json = JSON.stringify({ locale, entries: idx });
      expect(Buffer.byteLength(json), locale).toBeLessThan(48 * 1024);
      const m = messages(locale);
      for (const u of UTILITIES) expect(json).not.toContain(get(m, `utilities.${u.slug}.description`));
    }
  });

  it("finds things in Arabic without diacritics, alef forms or taa marbuta, and in English", () => {
    expect(search(ar, "ضغط الصور")[0]?.id).toBe("tool:img.compress");
    expect(search(ar, "مولد").map((e) => e.id)).toContain("util:uuid-generator");
    expect(search(ar, "الإعدادات")[0]?.id).toBe("page:/settings");
    expect(search(ar, "الاعدادات")[0]?.id).toBe("page:/settings"); // إ written as ا
    expect(search(ar, "compress").map((e) => e.id)).toContain("tool:img.compress"); // English word on the Arabic index
    expect(search(en, "uuid")[0]?.id).toBe("util:uuid-generator");
    expect(search(en, "heic jpg")[0]?.id).toBe("pair:heic-to-jpg");
    expect(search(en, "images png").map((e) => e.id)).toContain("conv:image:png");
    expect(search(en, "dark theme")[0]?.id).toBe("page:/settings");
    expect(search(en, "zzzz-nothing")).toEqual([]);
    expect(search(en, "   ")).toEqual([]);
  });

  it("resolves favourite ids in order and drops unknown ones", () => {
    expect(resolve(en, ["util:uuid-generator", "tool:nope", "page:/cli"]).map((e) => e.id)).toEqual(["util:uuid-generator", "page:/cli"]);
  });
});

describe("web-app links of the palette", () => {
  it("round-trips /app?tool=…&cat=…", () => {
    expect(appHref("img.compress")).toBe("/app?tool=img.compress");
    expect(parseAppTool(appHref("convert:png", "image").slice(4))).toEqual({ tool: "convert:png", cat: "image" });
    expect(parseAppTool("?tool=img.strip-gps")).toEqual({ tool: "img.strip-gps" });
  });

  it("refuses anything that is not a tool id", () => {
    for (const bad of ["", "?tool=", "?tool=javascript:alert(1)", "?tool=../x", "?tool=convert:<b>", "?tool=img.compress&cat=a b"]) {
      const r = parseAppTool(bad);
      if (bad.endsWith("cat=a b")) expect(r).toEqual({ tool: "img.compress" });
      else expect(r).toBeNull();
    }
  });

  it("names favourites/recents of the app the way the palette does", () => {
    expect(appEntryId("img.compress")).toBe("tool:img.compress");
    expect(appEntryId("convert:png", "image")).toBe("conv:image:png");
    expect(appEntryId("convert:png")).toBe("conv:other:png");
  });
});
