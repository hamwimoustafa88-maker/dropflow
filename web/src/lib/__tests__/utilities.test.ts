import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { matches, normalizeSearch } from "@/lib/search";
import { mergeMessages } from "@/i18n/merge";
import { MESSAGE_GROUPS } from "@/i18n/groups";
import { UTILITIES, UTILITY_CATEGORIES } from "@/lib/utilities";
import { LOADERS } from "@/utilities/registry";
import { uuidV7 } from "@/utilities/dev/UuidGenerator";

const root = process.cwd();
const messages = (locale: string) =>
  mergeMessages(
    JSON.parse(readFileSync(join(root, "messages", `${locale}.json`), "utf8")),
    ...MESSAGE_GROUPS.map((g) => JSON.parse(readFileSync(join(root, "messages", "groups", `${g}.${locale}.json`), "utf8"))),
  ) as { utilities: Record<string, Record<string, unknown>> };

describe("utilities registry", () => {
  it("every group data file, loader map and message file exists, and slugs are unique and well formed", () => {
    const files = readdirSync(join(root, "src", "data", "utilities")).filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", ""));
    expect(files.sort()).toEqual([...MESSAGE_GROUPS].sort());
    const slugs = UTILITIES.map((u) => u.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const u of UTILITIES) {
      expect(u.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(UTILITY_CATEGORIES).toContain(u.category);
    }
  });

  it("every utility has a component and nothing else does", () => {
    expect(Object.keys(LOADERS).sort()).toEqual(UTILITIES.map((u) => u.slug).sort());
  });

  it.each(["en", "ar"])("every utility has a name and a description in %s, and the hub strings exist", (locale) => {
    const m = messages(locale).utilities;
    for (const u of UTILITIES) {
      expect(typeof m[u.slug]?.name, `${locale}: ${u.slug}.name`).toBe("string");
      expect(typeof m[u.slug]?.description, `${locale}: ${u.slug}.description`).toBe("string");
      expect(String(m[u.slug].description).length).toBeLessThanOrEqual(160); // it is also the page's meta description
    }
    for (const c of UTILITY_CATEGORIES) expect(typeof (m.categories as Record<string, unknown>)[c]).toBe("string");
  });

  it("each utility has the same keys in Arabic and English", () => {
    const en = messages("en").utilities;
    const ar = messages("ar").utilities;
    const keys = (o: unknown, p = ""): string[] =>
      typeof o === "object" && o !== null ? Object.entries(o).flatMap(([k, v]) => keys(v, p ? `${p}.${k}` : k)) : [p];
    expect(keys(ar).sort()).toEqual(keys(en).sort());
  });
});

describe("message merge", () => {
  it("merges trees and refuses a key defined twice", () => {
    expect(mergeMessages({ a: { b: 1 } }, { a: { c: 2 } })).toEqual({ a: { b: 1, c: 2 } });
    expect(() => mergeMessages({ a: { b: 1 } }, { a: { b: 2 } })).toThrow(/a\.b/);
  });
});

describe("hub search", () => {
  const item = { slug: "uuid-generator", category: "developer", name: "مولّد UUID", description: "معرّفات عشوائية", keywords: ["guid"] };
  it("ignores case, tashkeel and alef forms, and needs every word", () => {
    expect(normalizeSearch("مُوَلِّد أإآ ة")).toBe("مولد ااا ه");
    expect(matches(item, "مولد")).toBe(true);
    expect(matches(item, "GUID uuid")).toBe(true);
    expect(matches(item, "uuid pdf")).toBe(false);
  });
});

describe("UUID v7", () => {
  it("puts the time first, version 7 and the RFC 9562 variant", () => {
    const id = uuidV7(0x0189_e0a1_2b3c, new Uint8Array(10).fill(0xff));
    expect(id).toBe("0189e0a1-2b3c-7fff-bfff-ffffffffffff");
  });
});
