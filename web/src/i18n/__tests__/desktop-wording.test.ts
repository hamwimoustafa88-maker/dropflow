import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { desktopWording } from "@/i18n/desktop-wording";
import { MESSAGE_GROUPS } from "@/i18n/groups";
import { mergeMessages } from "@/i18n/merge";

const root = process.cwd();
const load = (locale: string) =>
  mergeMessages(
    JSON.parse(readFileSync(join(root, "messages", `${locale}.json`), "utf8")),
    ...MESSAGE_GROUPS.map((g) => JSON.parse(readFileSync(join(root, "messages", "groups", `${g}.${locale}.json`), "utf8"))),
  );

type Tree = { [k: string]: unknown };
const strings = (o: unknown, p = ""): [string, string][] =>
  typeof o === "string" ? [[p, o]] : typeof o === "object" && o ? Object.entries(o).flatMap(([k, v]) => strings(v, p ? `${p}.${k}` : k)) : [];

describe("desktop wording (Tools window in the Windows app)", () => {
  it("says the tools run on your computer", () => {
    const ar = desktopWording(load("ar"), "ar").utilities as Tree;
    const en = desktopWording(load("en"), "en").utilities as Tree;
    expect((ar.common as Tree).localOnly).toBe("يعمل على جهازك. لا يُرفع شيء.");
    expect((en.common as Tree).localOnly).toBe("Runs on your computer. Nothing is uploaded.");
    expect((ar.hub as Tree).title).toBe("أدوات مجانية تعمل على جهازك");
  });

  it.each(["ar", "en"])("leaves no 'browser' wording in %s except where it is about browsers", (locale) => {
    const out = desktopWording(load(locale), locale).utilities as Tree;
    const left = strings(out)
      .filter(([path]) => !path.startsWith("user-agent-parser.") && path !== "glassmorphism-builder.note")
      .filter(([path]) => !path.startsWith("hub.meta") && path !== "hub.pageMetaTitle") // page titles for search engines: not shown in the app
      .filter(([, text]) => /browser|متصفح/i.test(text));
    expect(left.map(([p, t]) => `${p}: ${t}`)).toEqual([]);
  });

  it("keeps the website wording untouched and browser facts where they belong", () => {
    const web = load("en").utilities as Tree;
    expect((web.common as Tree).localOnly).toBe("Runs in this browser. Nothing is uploaded.");
    const app = desktopWording(load("en"), "en").utilities as Tree;
    expect((app["user-agent-parser"] as Tree).mine).toBe("Use this browser");
  });
});
