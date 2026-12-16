// SPDX-License-Identifier: GPL-3.0-or-later
// Hands files dropped or pasted on the landing page over to the web app (/app) in the same tab, through this browser's own
// IndexedDB: the landing page stores the File objects, opens /app?handoff=1, and the app takes them out (and deletes them)
// at once. Nothing is uploaded; the files never leave the device. A hand-over older than MAX_AGE_MS is thrown away.

export const HANDOFF_DB = "dropflow-handoff";
const STORE = "files";
const KEY = "pending";
export const MAX_AGE_MS = 10 * 60 * 1000;
export const HANDOFF_PARAM = "handoff";

interface Pending {
  at: number;
  files: File[];
}

function open(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = idb.open(HANDOFF_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexedDB open failed"));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("indexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("indexedDB transaction aborted"));
  });
}

/** Keeps the files for the app. Throws when IndexedDB is unavailable (the caller then opens the app without them). */
export async function stageFiles(files: readonly File[], idb: IDBFactory = indexedDB, now = Date.now()): Promise<void> {
  const db = await open(idb);
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ at: now, files: [...files] } satisfies Pending, KEY);
    await done(tx);
  } finally {
    db.close();
  }
}

/** Takes the staged files out (deleting them and the database); [] when there are none or they are too old. */
export async function takeStagedFiles(idb: IDBFactory = indexedDB, now = Date.now()): Promise<File[]> {
  const db = await open(idb);
  let pending: Pending | undefined;
  try {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const req = store.get(KEY);
    req.onsuccess = () => {
      pending = req.result as Pending | undefined;
      store.delete(KEY);
    };
    await done(tx);
  } finally {
    db.close();
  }
  // Leave no trace: the database itself goes too (best effort).
  try {
    idb.deleteDatabase(HANDOFF_DB);
  } catch {
    /* ignore */
  }
  if (!pending || !Array.isArray(pending.files) || now - pending.at > MAX_AGE_MS || pending.at > now + 60_000) return [];
  return pending.files.filter((f) => f instanceof Blob);
}
