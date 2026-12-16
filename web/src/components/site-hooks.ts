"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Shared client hooks: favourites/recents (localStorage, lib/prefs.ts) and the palette index (/<locale>/palette.json, this
// site's own static file, fetched once per page and only when something needs it).
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { PaletteEntry, PaletteIndex } from "@/lib/palette";
import { prefsSnapshot, subscribePrefs } from "@/lib/prefs";

const EMPTY = "[]|[]";

export function usePrefs(): { favorites: string[]; recent: string[] } {
  const snap = useSyncExternalStore(subscribePrefs, prefsSnapshot, () => EMPTY);
  return useMemo(() => {
    const [f, r] = snap.split("|");
    return { favorites: JSON.parse(f) as string[], recent: JSON.parse(r) as string[] };
  }, [snap]);
}

const cache = new Map<string, Promise<PaletteEntry[]>>();

/** The index of one locale; the same promise for every caller on the page. A failed load can be retried later. */
export function loadPaletteIndex(locale: string): Promise<PaletteEntry[]> {
  let p = cache.get(locale);
  if (!p) {
    p = fetch(`/${locale}/palette.json`, { credentials: "same-origin" })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<PaletteIndex>;
      })
      .then((i) => i.entries);
    p.catch(() => cache.delete(locale));
    cache.set(locale, p);
  }
  return p;
}

export type IndexState = { status: "idle" | "loading" | "failed" } | { status: "ready"; entries: PaletteEntry[] };

/** Loads the index when `enabled` turns true; stays idle (no request) otherwise. */
export function usePaletteIndex(locale: string, enabled: boolean): IndexState {
  const [state, setState] = useState<IndexState>({ status: "idle" });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    // The status changes inside a promise callback, never synchronously in the effect body.
    void Promise.resolve().then(() => live && setState((s) => (s.status === "ready" ? s : { status: "loading" })));
    loadPaletteIndex(locale).then(
      (entries) => live && setState({ status: "ready", entries }),
      () => live && setState({ status: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [locale, enabled]);
  return state;
}
