"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Settings & privacy: the theme, and everything this site keeps in the browser, with what each item is for, how much space
// the site uses (navigator.storage.estimate) and two buttons: clear "recently used", erase everything (after a confirmation).
import { useCallback, useEffect, useRef, useState } from "react";
import { eraseLocalData } from "@/lib/erase";
import { clearRecent, getFavorites, getRecent, resetMemory } from "@/lib/prefs";
import { applyTheme, readTheme, THEMES, type Theme } from "@/lib/theme";

export interface SettingsLabels {
  theme: { title: string; system: string; light: string; dark: string };
  storage: { title: string; used: string; unknown: string };
  items: Record<"prefs" | "theme" | "app" | "offline" | "handoff", { name: string; what: string }>;
  clearRecent: string;
  recentCleared: string;
  erase: { button: string; confirm: string; yes: string; no: string; done: string; partial: string };
  verify: string;
  verifyHref: string;
}

interface Snapshot {
  used: number | null;
  prefs: number;
  app: number;
  caches: number;
  worker: boolean;
  handoff: boolean;
}

const KNOWN_KEYS = new Set(["dropflow.favorites", "dropflow.recent", "dropflow.theme"]);

function bytes(n: number, locale: string): string {
  const units = ["B", "KB", "MB", "GB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: i === 0 ? 0 : 1 }).format(v)} ${units[i]}`;
}

async function snapshot(): Promise<Snapshot> {
  const s: Snapshot = { used: null, prefs: getFavorites().length + getRecent().length, app: 0, caches: 0, worker: false, handoff: false };
  try {
    const keys = Object.keys(window.localStorage);
    s.app = keys.filter((k) => k.startsWith("dropflow.") && !KNOWN_KEYS.has(k)).length;
  } catch {
    /* blocked */
  }
  try {
    const e = await navigator.storage?.estimate?.();
    if (e && typeof e.usage === "number") s.used = e.usage;
  } catch {
    /* not reported */
  }
  try {
    if ("caches" in window) s.caches = (await caches.keys()).length;
  } catch {
    /* blocked */
  }
  try {
    if ("serviceWorker" in navigator) s.worker = (await navigator.serviceWorker.getRegistrations()).length > 0;
  } catch {
    /* blocked */
  }
  try {
    const dbs = (await indexedDB.databases?.()) ?? [];
    s.handoff = dbs.some((d) => d.name === "dropflow-handoff");
  } catch {
    /* blocked */
  }
  return s;
}

export function SettingsPanel({ labels, locale }: { labels: SettingsLabels; locale: string }) {
  const [theme, setTheme] = useState<Theme>("system");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState("");
  const cancelRef = useRef<HTMLButtonElement>(null);

  const refresh = useCallback(() => {
    void snapshot().then(setSnap);
  }, []);

  useEffect(() => {
    const id = requestAnimationFrame(() => setTheme(readTheme()));
    refresh();
    return () => cancelAnimationFrame(id);
  }, [refresh]);

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);

  const pickTheme = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
    refresh();
  };

  const erase = async () => {
    const report = await eraseLocalData();
    resetMemory();
    applyTheme("system");
    setTheme("system");
    setConfirming(false);
    setStatus(report.errors.length ? labels.erase.partial.replace("{list}", report.errors.join("; ")) : labels.erase.done);
    refresh();
  };

  const count = (n: number) => new Intl.NumberFormat(locale).format(n);
  const value: Record<keyof SettingsLabels["items"], string> = {
    prefs: snap ? count(snap.prefs) : "…",
    theme: labels.theme[theme],
    app: snap ? count(snap.app) : "…",
    offline: snap ? (snap.worker || snap.caches ? count(snap.caches) : "0") : "…",
    handoff: snap ? (snap.handoff ? "1" : "0") : "…",
  };

  return (
    <div className="mt-10 grid gap-8">
      <section className="glass rounded-4xl p-5 sm:p-7" aria-labelledby="set-theme">
        <h2 id="set-theme" className="text-xl font-bold">
          {labels.theme.title}
        </h2>
        <div role="radiogroup" aria-labelledby="set-theme" className="mt-4 inline-grid grid-cols-3 gap-1.5 rounded-2xl bg-surface-2 p-1.5" data-testid="theme-picker">
          {THEMES.map((th) => (
            <label key={th} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-4 text-sm font-semibold transition-colors duration-200 has-focus-visible:outline-2 has-focus-visible:outline-ring ${theme === th ? "bg-primary text-on-primary" : "text-muted hover:text-fg"}`}>
              <input type="radio" name="theme" value={th} checked={theme === th} onChange={() => pickTheme(th)} className="sr-only" data-testid={`theme-${th}`} />
              {labels.theme[th]}
            </label>
          ))}
        </div>
      </section>

      <section className="glass rounded-4xl p-5 sm:p-7" aria-labelledby="set-storage">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="set-storage" className="text-xl font-bold">
            {labels.storage.title}
          </h2>
          <p className="text-sm font-semibold text-muted" data-testid="storage-used">
            {snap === null ? "…" : snap.used === null ? labels.storage.unknown : labels.storage.used.replace("{used}", bytes(snap.used, locale))}
          </p>
        </div>
        <ul className="mt-4 divide-y divide-border" data-testid="storage-items">
          {(Object.keys(labels.items) as (keyof SettingsLabels["items"])[]).map((k) => (
            <li key={k} className="flex items-center justify-between gap-4 py-3" data-item={k}>
              <div>
                <p className="font-semibold">{labels.items[k].name}</p>
                <p className="text-sm text-muted">{labels.items[k].what}</p>
              </div>
              <span className="shrink-0 rounded-full bg-surface-2 px-3 py-1 text-sm font-semibold tabular-nums" data-testid={`storage-${k}`}>
                {value[k]}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              clearRecent();
              setStatus(labels.recentCleared);
              refresh();
            }}
            className="min-h-11 rounded-full border border-border bg-surface px-5 text-sm font-semibold hover:border-primary"
            data-testid="clear-recent"
          >
            {labels.clearRecent}
          </button>
          {!confirming ? (
            <button type="button" onClick={() => setConfirming(true)} className="min-h-11 rounded-full border border-warn-border bg-warn-soft px-5 text-sm font-semibold text-warn" data-testid="erase-all">
              {labels.erase.button}
            </button>
          ) : null}
        </div>
        {confirming ? (
          <div role="alertdialog" aria-labelledby="erase-q" className="mt-4 rounded-3xl border border-warn-border bg-warn-soft p-4" data-testid="erase-confirm">
            <p id="erase-q" className="font-semibold text-warn">
              {labels.erase.confirm}
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" onClick={() => void erase()} className="min-h-11 rounded-full bg-warn px-5 text-sm font-bold text-bg" data-testid="erase-yes">
                {labels.erase.yes}
              </button>
              <button ref={cancelRef} type="button" onClick={() => setConfirming(false)} className="min-h-11 rounded-full border border-border bg-surface px-5 text-sm font-semibold" data-testid="erase-no">
                {labels.erase.no}
              </button>
            </div>
          </div>
        ) : null}
        <p role="status" aria-live="polite" className="mt-3 min-h-6 text-sm font-semibold text-ok" data-testid="settings-status">
          {status}
        </p>
      </section>

      <p>
        <a href={labels.verifyHref} className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline" data-testid="settings-verify">
          {labels.verify}
        </a>
      </p>
    </div>
  );
}
