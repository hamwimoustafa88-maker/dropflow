// SPDX-License-Identifier: GPL-3.0-or-later
// Favourites and "recently used" (palette ids such as "util:uuid-generator", "tool:img.compress"), kept ONLY in this browser's
// localStorage. Storage can be blocked (private mode, a policy): every access is wrapped and falls back to memory for the tab.

export const FAVORITES_KEY = "dropflow.favorites";
export const RECENT_KEY = "dropflow.recent";
export const RECENT_MAX = 12;
export const FAVORITES_MAX = 60;
const EVENT = "dropflow:prefs";
const ID = /^(page|tool|conv|util|pair):[\w./:-]{1,80}$/;

const memory = new Map<string, string>();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function read(key: string): string[] {
  let raw: string | null | undefined;
  try {
    raw = storage()?.getItem(key);
  } catch {
    raw = undefined;
  }
  if (raw === undefined || raw === null) raw = memory.get(key) ?? null;
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && ID.test(x)) : [];
  } catch {
    return [];
  }
}

function write(key: string, list: readonly string[]): void {
  const raw = JSON.stringify(list);
  memory.set(key, raw);
  try {
    if (list.length) storage()?.setItem(key, raw);
    else storage()?.removeItem(key);
  } catch {
    /* blocked or full: the memory copy keeps it for this tab */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export const getFavorites = (): string[] => read(FAVORITES_KEY);
export const getRecent = (): string[] => read(RECENT_KEY);
export const isFavorite = (id: string): boolean => getFavorites().includes(id);

/** Adds or removes a favourite (newest first); returns whether it is a favourite now. */
export function toggleFavorite(id: string): boolean {
  if (!ID.test(id)) return false;
  const list = getFavorites();
  const on = !list.includes(id);
  write(FAVORITES_KEY, on ? [id, ...list].slice(0, FAVORITES_MAX) : list.filter((x) => x !== id));
  return on;
}

/** Moves an id to the front of "recently used" (at most RECENT_MAX). */
export function addRecent(id: string): void {
  if (!ID.test(id)) return;
  const list = getRecent();
  if (list[0] === id) return;
  write(RECENT_KEY, [id, ...list.filter((x) => x !== id)].slice(0, RECENT_MAX));
}

export function clearRecent(): void {
  write(RECENT_KEY, []);
}

/** Forgets the in-memory copies (after "Erase all local data"). */
export function resetMemory(): void {
  memory.clear();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** For useSyncExternalStore: changes in this tab (EVENT) and in other tabs (storage). */
export function subscribePrefs(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** A string that changes whenever favourites or recents change (stable between calls otherwise). */
export function prefsSnapshot(): string {
  return `${JSON.stringify(getFavorites())}|${JSON.stringify(getRecent())}`;
}
