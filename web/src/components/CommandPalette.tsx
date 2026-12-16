"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Ctrl+K / ⌘K on every page: one search over the main pages, the utilities, the web app's tools and conversions and the popular
// conversion pages. Keyboard first (arrows, Enter, Esc), a modal dialog with a focus trap, a combobox + listbox for screen
// readers, right-to-left in Arabic. The index is a small static JSON of this site, loaded the first time the palette opens.
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { resolve, search, type PaletteEntry, type PaletteKind } from "@/lib/palette";
import { usePaletteIndex, usePrefs } from "./site-hooks";

export const PALETTE_EVENT = "dropflow:palette";
/** Fired instead of a page load when a web-app tool is picked while the web app is already open (detail = "?tool=…"). */
export const CHOOSE_TOOL_EVENT = "dropflow:choose-tool";

/** Opens the palette from anywhere (header buttons). */
export function openPalette(): void {
  window.dispatchEvent(new Event(PALETTE_EVENT));
}

type Row = { type: "head"; key: string; label: string } | { type: "item"; key: string; entry: PaletteEntry; optionId: string };

function KindIcon({ kind }: { kind: PaletteKind }) {
  const d: Record<PaletteKind, string> = {
    page: "M4 5h16v14H4zM4 9h16",
    util: "M14 6l4 4-8 8H6v-4l8-8z",
    tool: "M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z",
    conv: "M4 8h13l-3-3M20 16H7l3 3",
    pair: "M4 8h13l-3-3M20 16H7l3 3",
  };
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d[kind]} />
    </svg>
  );
}

export function CommandPalette() {
  const locale = useLocale();
  const t = useTranslations("ux.search");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const index = usePaletteIndex(locale, open);
  const prefs = usePrefs();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const uid = useId();
  const listId = `${uid}-list`;

  const show = useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setQuery("");
    setActive(0);
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    setOpen(false);
    // Back to whatever had focus before (the header button, the page).
    requestAnimationFrame(() => returnFocus.current?.focus?.());
  }, []);

  // Ctrl+K / ⌘K anywhere (also inside text fields: it is the one shortcut people expect there); the header buttons send PALETTE_EVENT.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (open) hide();
        else show();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(PALETTE_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(PALETTE_EVENT, show);
    };
  }, [open, show, hide]);

  // While open: the page behind does not scroll, and the input has focus.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    inputRef.current?.focus();
    return () => {
      root.style.overflow = before;
    };
  }, [open]);

  const entries = useMemo(() => (index.status === "ready" ? index.entries : []), [index]);
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    let n = 0;
    const group = (key: string, label: string, list: PaletteEntry[]) => {
      if (list.length === 0) return;
      out.push({ type: "head", key: `h-${key}`, label });
      for (const entry of list) out.push({ type: "item", key: `${key}-${entry.id}`, entry, optionId: `${uid}-o${n++}` });
    };
    if (query.trim()) {
      group("results", t("groups.results"), search(entries, query));
    } else {
      group("fav", t("groups.favorites"), resolve(entries, prefs.favorites).slice(0, 8));
      group("recent", t("groups.recent"), resolve(entries, prefs.recent).slice(0, 6));
      group("page", t("groups.page"), entries.filter((e) => e.k === "page"));
    }
    return out;
  }, [entries, query, prefs, t, uid]);
  const items = useMemo(() => rows.filter((r): r is Extract<Row, { type: "item" }> => r.type === "item"), [rows]);
  const current = items[Math.min(active, items.length - 1)];

  // Keep the active option in view.
  useEffect(() => {
    if (!current) return;
    document.getElementById(current.optionId)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const go = useCallback(
    (entry: PaletteEntry) => {
      const appPath = `/${locale}/app`;
      if (entry.h.startsWith("/app?") && window.location.pathname === appPath) {
        window.dispatchEvent(new CustomEvent(CHOOSE_TOOL_EVENT, { detail: entry.h.slice(4) }));
        setOpen(false);
        return;
      }
      setOpen(false);
      // A full page load: each page brings its own security policy (the web app's is not the landing page's).
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose: each page has its own CSP
      window.location.assign(`/${locale}${entry.h === "/" ? "" : entry.h}`);
    },
    [locale],
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      hide();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (items.length ? (Math.min(a, items.length - 1) + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (items.length ? (Math.min(a, items.length - 1) - 1 + items.length) % items.length : 0));
    } else if (e.key === "Home" && e.ctrlKey) {
      setActive(0);
    } else if (e.key === "End" && e.ctrlKey) {
      setActive(Math.max(0, items.length - 1));
    } else if (e.key === "Enter") {
      if (current) {
        e.preventDefault();
        go(current.entry);
      }
    } else if (e.key === "Tab") {
      // Focus trap: the only stops are the search field and the close button.
      const stops = [...(dialogRef.current?.querySelectorAll<HTMLElement>("input, button") ?? [])];
      if (stops.length === 0) return;
      const i = stops.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      stops[(i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
    }
  };

  if (!open) return null;
  const kindLabel = (k: PaletteKind) => t(`groups.${k}`);
  const count = query.trim() ? items.length : null;

  return (
    <div className="fixed inset-0 z-[60] grid items-start justify-items-center overflow-y-auto bg-fg/25 px-3 pt-[10vh] pb-6 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && hide()} data-testid="palette-backdrop">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("label")}
        onKeyDown={onKeyDown}
        className="palette-in w-full max-w-xl overflow-hidden rounded-3xl border border-border bg-surface shadow-soft"
        data-testid="palette"
      >
        <div className="flex items-center gap-3 border-b border-border px-4">
          <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={current?.optionId}
            aria-label={t("label")}
            placeholder={t("placeholder")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            className="min-h-14 min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-muted"
            data-testid="palette-input"
          />
          <button type="button" onClick={hide} className="grid min-h-9 place-items-center rounded-lg border border-border px-2 font-mono text-xs text-muted hover:text-fg" aria-label={t("close")} data-testid="palette-close">
            Esc
          </button>
        </div>

        <ul ref={listRef} id={listId} role="listbox" aria-label={t("label")} className="max-h-[min(60vh,28rem)] overflow-y-auto p-2" data-testid="palette-list">
          {rows.map((r) =>
            r.type === "head" ? (
              <li key={r.key} role="presentation" className="px-3 pb-1 pt-3 text-xs font-semibold text-muted">
                {r.label}
              </li>
            ) : (
              <li
                key={r.key}
                id={r.optionId}
                role="option"
                aria-selected={current?.optionId === r.optionId}
                data-id={r.entry.id}
                data-testid="palette-option"
                onMouseMove={() => setActive(items.indexOf(r))}
                onClick={() => go(r.entry)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${current?.optionId === r.optionId ? "bg-primary-soft text-fg" : "text-fg"}`}
              >
                <span className={current?.optionId === r.optionId ? "text-primary" : "text-muted"}>
                  <KindIcon kind={r.entry.k} />
                </span>
                <span className="min-w-0 flex-1 truncate font-medium" dir="auto">
                  {r.entry.n}
                </span>
                <span className="shrink-0 text-xs text-muted">{r.entry.k === "conv" || r.entry.k === "page" ? kindLabel(r.entry.k) : (r.entry.g ?? kindLabel(r.entry.k))}</span>
              </li>
            ),
          )}
          {index.status === "loading" || index.status === "idle" ? <li role="presentation" className="px-3 py-6 text-center text-sm text-muted">{t("loading")}</li> : null}
          {index.status === "failed" ? <li role="presentation" className="px-3 py-6 text-center text-sm text-muted">{t("failed")}</li> : null}
          {index.status === "ready" && query.trim() && items.length === 0 ? (
            <li role="presentation" className="px-3 py-6 text-center text-sm text-muted" data-testid="palette-none">
              {t("none")}
            </li>
          ) : null}
        </ul>
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2 text-xs text-muted">
          <span>{t("hint")}</span>
          <span aria-live="polite" data-testid="palette-count">
            {count === null ? "" : t("results", { count })}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The header's search button: shows the shortcut, opens the palette. */
export function PaletteButton({ className = "" }: { className?: string }) {
  const t = useTranslations("ux.search");
  const [mac, setMac] = useState(false);
  useEffect(() => {
    // After hydration only: the server cannot know the visitor's keyboard.
    const id = requestAnimationFrame(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <button
      type="button"
      onClick={openPalette}
      aria-label={t("label")}
      aria-keyshortcuts="Control+K Meta+K"
      data-testid="palette-open"
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-border bg-surface px-2.5 text-sm font-semibold text-muted transition-colors duration-200 hover:border-primary hover:text-fg sm:px-3.5 ${className}`}
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <kbd dir="ltr" className="hidden font-mono text-xs lg:inline">
        {mac ? "⌘K" : "Ctrl K"}
      </kbd>
    </button>
  );
}

