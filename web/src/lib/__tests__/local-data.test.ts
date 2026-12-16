import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eraseLocalData, KNOWN_DATABASES } from "../erase";
import { foreignUrls } from "../net-count";
import { FAVORITES_KEY, RECENT_KEY, RECENT_MAX, addRecent, clearRecent, getFavorites, getRecent, prefsSnapshot, resetMemory, toggleFavorite } from "../prefs";
import { THEME_KEY, THEME_SCRIPT, applyTheme, readTheme } from "../theme";

class MemoryStorage {
  map = new Map<string, string>();
  blocked = false;
  get length() {
    return this.map.size;
  }
  getItem(k: string) {
    if (this.blocked) throw new Error("SecurityError");
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.blocked) throw new Error("QuotaExceededError");
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}

let store: MemoryStorage;
beforeEach(() => {
  store = new MemoryStorage();
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage: store }));
  resetMemory();
});
afterEach(() => vi.unstubAllGlobals());

describe("favourites and recently used", () => {
  it("toggles favourites, newest first, in localStorage", () => {
    expect(toggleFavorite("util:uuid-generator")).toBe(true);
    expect(toggleFavorite("tool:img.compress")).toBe(true);
    expect(getFavorites()).toEqual(["tool:img.compress", "util:uuid-generator"]);
    expect(JSON.parse(store.getItem(FAVORITES_KEY)!)).toEqual(getFavorites());
    expect(toggleFavorite("util:uuid-generator")).toBe(false);
    expect(getFavorites()).toEqual(["tool:img.compress"]);
  });

  it(`keeps at most ${RECENT_MAX} recents, most recent first, without duplicates`, () => {
    for (let i = 0; i < 20; i++) addRecent(`util:tool-${i}`);
    addRecent("util:tool-5");
    const r = getRecent();
    expect(r).toHaveLength(RECENT_MAX);
    expect(r[0]).toBe("util:tool-5");
    expect(new Set(r).size).toBe(r.length);
    clearRecent();
    expect(getRecent()).toEqual([]);
    expect(store.getItem(RECENT_KEY)).toBeNull();
  });

  it("ignores malformed ids and corrupt storage", () => {
    expect(toggleFavorite("javascript:alert(1)")).toBe(false);
    addRecent("<img>");
    expect(getRecent()).toEqual([]);
    store.setItem(FAVORITES_KEY, "{not json");
    expect(getFavorites()).toEqual([]);
    store.setItem(FAVORITES_KEY, JSON.stringify(["util:ok", 5, "bad id", "page:/cli"]));
    expect(getFavorites()).toEqual(["util:ok", "page:/cli"]);
  });

  it("still works for the tab when storage is blocked", () => {
    store.blocked = true;
    expect(toggleFavorite("util:uuid-generator")).toBe(true);
    expect(getFavorites()).toEqual(["util:uuid-generator"]);
    expect(prefsSnapshot()).toContain("util:uuid-generator");
  });

  it("tells subscribers when something changes", () => {
    const seen = vi.fn();
    (window as unknown as EventTarget).addEventListener("dropflow:prefs", seen);
    addRecent("page:/cli");
    toggleFavorite("page:/cli");
    expect(seen).toHaveBeenCalledTimes(2);
  });
});

describe("theme", () => {
  const attrs = () => {
    const a = new Map<string, string>();
    return { a, root: { setAttribute: (n: string, v: string) => a.set(n, v), removeAttribute: (n: string) => a.delete(n) } };
  };

  it("remembers light/dark and forgets 'system'", () => {
    const { a, root } = attrs();
    applyTheme("dark", root);
    expect(a.get("data-theme")).toBe("dark");
    expect(store.getItem(THEME_KEY)).toBe("dark");
    expect(readTheme()).toBe("dark");
    applyTheme("system", root);
    expect(a.has("data-theme")).toBe(false);
    expect(store.getItem(THEME_KEY)).toBeNull();
    expect(readTheme()).toBe("system");
  });

  it("the inline head script applies a stored theme and ignores anything else, without throwing", () => {
    for (const [stored, want] of [["dark", "dark"], ["light", "light"], ["evil", undefined], [null, undefined]] as const) {
      const { a, root } = attrs();
      const ls = { getItem: (k: string) => (k === THEME_KEY ? stored : null) };
      new Function("localStorage", "document", THEME_SCRIPT)(ls, { documentElement: root });
      expect(a.get("data-theme"), String(stored)).toBe(want);
    }
    expect(() => new Function("localStorage", "document", THEME_SCRIPT)({ getItem: () => { throw new Error("blocked"); } }, {})).not.toThrow();
  });

  it("the CSS has the same dark tokens for 'system' and for a chosen dark theme", () => {
    const blocks = (file: string) => {
      const css = readFileSync(join(process.cwd(), file), "utf8");
      const sys = /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{([^}]*)\}/.exec(css)?.[1] ?? "";
      const chosen = /:root\[data-theme="dark"\] \{([^}]*)\}/.exec(css)?.[1] ?? "";
      const decls = (s: string) => s.split(";").map((d) => d.trim()).filter((d) => d.startsWith("--")).sort();
      return { sys: decls(sys), chosen: decls(chosen) };
    };
    for (const file of ["src/app/globals.css", "src/app/[locale]/app/app.css"]) {
      const { sys, chosen } = blocks(file);
      expect(sys.length, file).toBeGreaterThan(2);
      expect(chosen, file).toEqual(sys);
    }
  });
});

describe("erase all local data", () => {
  it("clears storage, deletes every database, cache and service worker", async () => {
    const deleted: string[] = [];
    const idb = {
      databases: async () => [{ name: "dropflow-handoff" }, { name: "other" }],
      deleteDatabase(name: string) {
        const req = { onsuccess: null as null | (() => void), onerror: null, onblocked: null };
        deleted.push(name);
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    };
    const cacheKeys = ["dropflow-shell-1", "dropflow-vendor-2"];
    const caches = { keys: async () => [...cacheKeys], delete: vi.fn(async (key: string) => key.length > 0) };
    const unregister = vi.fn(async () => true);
    const session = { clear: vi.fn() };
    store.setItem("dropflow.favorites", "[]");
    const report = await eraseLocalData({ localStorage: store, sessionStorage: session, indexedDB: idb, caches, serviceWorker: { getRegistrations: async () => [{ unregister }] } });
    expect(store.length).toBe(0);
    expect(session.clear).toHaveBeenCalled();
    expect(deleted.sort()).toEqual(["dropflow-handoff", "other"]);
    expect(caches.delete.mock.calls.map((c) => c[0])).toEqual(cacheKeys);
    expect(report).toMatchObject({ localStorage: true, caches: cacheKeys, serviceWorkers: 1, errors: [] });
  });

  it("deletes the known databases where databases() does not exist, and reports failures without stopping", async () => {
    const deleted: string[] = [];
    const idb = {
      deleteDatabase(name: string) {
        const req = { onsuccess: null as null | (() => void), onerror: null, onblocked: null };
        deleted.push(name);
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    };
    const caches = { keys: async () => { throw new Error("denied"); }, delete: async () => true };
    const report = await eraseLocalData({ localStorage: store, indexedDB: idb, caches });
    expect(deleted).toEqual([...KNOWN_DATABASES]);
    expect(report.errors).toEqual(["caches: denied"]);
    expect(report.localStorage).toBe(true);
  });
});

describe("0-bytes badge", () => {
  it("counts only other origins over http(s)", () => {
    const origin = "https://dropflow.scouthub.dev";
    const list = [
      `${origin}/_next/static/a.js`,
      `${origin}/vendor/ffmpeg/x.wasm`,
      "data:image/png;base64,AAAA",
      "blob:https://dropflow.scouthub.dev/1234",
      "https://example.com/file.pdf",
      "http://cdn.example.org/x.js",
      "not a url",
    ].map((name) => ({ name }));
    expect(foreignUrls(list, origin)).toEqual(["https://example.com", "http://cdn.example.org"]);
  });
});
