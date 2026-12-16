// SPDX-License-Identifier: GPL-3.0-or-later
// "Erase all local data": everything this site keeps in the browser, gone. localStorage + sessionStorage (favourites,
// recents, theme, wheel pins, limits, the media engine's probe), every IndexedDB database (the hand-over of dropped files),
// every Cache Storage cache (the offline app and the offline packs) and the service worker. Nothing of it ever left the device.
// Takes its environment as a parameter so it is unit-tested with fakes.

export interface EraseEnv {
  localStorage?: Pick<Storage, "clear" | "length"> | null;
  sessionStorage?: Pick<Storage, "clear"> | null;
  indexedDB?: { databases?: () => Promise<{ name?: string }[]>; deleteDatabase(name: string): IDBOpenDBRequest | { onsuccess: unknown; onerror: unknown; onblocked: unknown } } | null;
  caches?: Pick<CacheStorage, "keys" | "delete"> | null;
  serviceWorker?: { getRegistrations(): Promise<readonly { unregister(): Promise<boolean> }[]> } | null;
}

export interface EraseReport {
  localStorage: boolean;
  databases: string[];
  caches: string[];
  serviceWorkers: number;
  errors: string[];
}

/** IndexedDB databases this site creates; deleted even where `indexedDB.databases()` does not exist (older Firefox). */
export const KNOWN_DATABASES = ["dropflow-handoff"] as const;

function deleteDb(idb: NonNullable<EraseEnv["indexedDB"]>, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = idb.deleteDatabase(name) as { onsuccess: unknown; onerror: unknown; onblocked: unknown };
    req.onsuccess = () => resolve();
    // "blocked": another tab still has it open; the browser deletes it as soon as that tab lets go.
    req.onblocked = () => resolve();
    req.onerror = () => reject(new Error(`could not delete ${name}`));
  });
}

export async function eraseLocalData(env: EraseEnv = browserEnv()): Promise<EraseReport> {
  const report: EraseReport = { localStorage: false, databases: [], caches: [], serviceWorkers: 0, errors: [] };
  const step = async (label: string, fn: () => Promise<void> | void) => {
    try {
      await fn();
    } catch (e) {
      report.errors.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  await step("localStorage", () => {
    if (!env.localStorage) return;
    env.localStorage.clear();
    report.localStorage = true;
  });
  await step("sessionStorage", () => env.sessionStorage?.clear());
  await step("indexedDB", async () => {
    const idb = env.indexedDB;
    if (!idb) return;
    const listed = idb.databases ? (await idb.databases()).map((d) => d.name).filter((n): n is string => !!n) : [];
    for (const name of new Set([...listed, ...KNOWN_DATABASES])) {
      await deleteDb(idb, name);
      report.databases.push(name);
    }
  });
  await step("caches", async () => {
    if (!env.caches) return;
    for (const key of await env.caches.keys()) {
      await env.caches.delete(key);
      report.caches.push(key);
    }
  });
  await step("serviceWorker", async () => {
    if (!env.serviceWorker) return;
    for (const reg of await env.serviceWorker.getRegistrations()) if (await reg.unregister()) report.serviceWorkers++;
  });
  return report;
}

function browserEnv(): EraseEnv {
  const safe = <T>(get: () => T): T | null => {
    try {
      return get() ?? null;
    } catch {
      return null;
    }
  };
  return {
    localStorage: safe(() => window.localStorage),
    sessionStorage: safe(() => window.sessionStorage),
    indexedDB: safe(() => window.indexedDB) as EraseEnv["indexedDB"],
    caches: safe(() => ("caches" in window ? window.caches : null)),
    serviceWorker: safe(() => ("serviceWorker" in navigator ? navigator.serviceWorker : null)),
  };
}
