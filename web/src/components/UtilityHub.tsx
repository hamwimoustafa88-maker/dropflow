"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import type { PaletteEntry } from "@/lib/palette";
import { matches, type HubItem } from "@/lib/search";
import { FavoriteStar } from "./FavoriteStar";
import { usePaletteIndex, usePrefs } from "./site-hooks";

export type { HubItem };


export function UtilityHub({
  items,
  categories,
  labels,
  showFiles = true,
}: {
  items: HubItem[];
  categories: { id: string; name: string }[];
  labels: { search: string; hint: string; none: string; files: string; localOnly: string };
  /** The "convert files" button (to the web app). Off in the Windows app's Tools window, which converts files with its own wheel. */
  showFiles?: boolean;
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => items.filter((i) => matches(i, query)), [items, query]);
  const locale = useLocale();
  const tf = useTranslations("ux.fav");
  const prefs = usePrefs();
  // Favourites and recents: utilities are named from the props; anything else (web-app tools, pages) from the palette index,
  // fetched only when such an id is there.
  const needsIndex = [...prefs.favorites, ...prefs.recent].some((id) => !id.startsWith("util:"));
  const index = usePaletteIndex(locale, needsIndex);
  const lookup = useMemo(() => {
    const m = new Map<string, PaletteEntry>();
    if (index.status === "ready") for (const e of index.entries) m.set(e.id, e);
    for (const i of items) m.set(`util:${i.slug}`, { id: `util:${i.slug}`, k: "util", n: i.name, h: `/tools/${i.slug}` });
    return m;
  }, [index, items]);
  const mine = (ids: string[]) => ids.map((id) => lookup.get(id)).filter((e): e is PaletteEntry => !!e);
  const favorites = mine(prefs.favorites);
  const recent = mine(prefs.recent.filter((id) => !prefs.favorites.includes(id))).slice(0, 8);

  return (
    <>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm">
          <span className="font-semibold">{labels.search}</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={labels.hint}
            className="tool-input"
            data-testid="utility-search"
          />
        </label>
        {showFiles ? (
          <Link href="/app" className="btn-primary inline-flex min-h-11 items-center rounded-full px-5 font-semibold">
            {labels.files}
          </Link>
        ) : null}
      </div>
      <p className="mt-3 text-sm text-muted">{labels.localOnly}</p>
      {!query.trim()
        ? ([
            ["favorites", tf("favorites"), favorites],
            ["recent", tf("recent"), recent],
          ] as const).map(([key, title, list]) =>
            list.length ? (
              <section key={key} className="mt-10" aria-labelledby={`mine-${key}`} data-testid={`hub-${key}`}>
                <h2 id={`mine-${key}`} className="text-2xl font-bold tracking-tight">{title}</h2>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {list.map((e) => (
                    <li key={e.id} className="flex items-center gap-1 rounded-full border border-border bg-surface ps-1" data-testid="hub-mine-item" data-id={e.id}>
                      {e.k === "util" ? (
                        <Link href={e.h} prefetch={false} className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold hover:text-primary">
                          {e.n}
                        </Link>
                      ) : (
                        // Web-app links load the app page itself (its own security policy), not a client-side transition.
                        <a href={`/${locale}${e.h === "/" ? "" : e.h}`} className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold hover:text-primary">
                          {e.n}
                        </a>
                      )}
                      {key === "favorites" ? <FavoriteStar id={e.id} name={e.n} className="border-0 bg-transparent" /> : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null,
          )
        : null}
      {shown.length === 0 ? <p className="mt-10 text-muted" data-testid="utility-none">{labels.none}</p> : null}
      {categories.map((c) => {
        const list = shown.filter((i) => i.category === c.id);
        if (list.length === 0) return null;
        return (
          <section key={c.id} className="mt-10" aria-labelledby={`cat-${c.id}`}>
            <h2 id={`cat-${c.id}`} className="text-2xl font-bold tracking-tight">{c.name}</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((i) => (
                <li key={i.slug}>
                  <Link
                    href={`/tools/${i.slug}`}
                    prefetch={false}
                    className="glass block h-full rounded-3xl p-5 transition-transform duration-200 hover:-translate-y-0.5"
                    data-testid={`utility-card-${i.slug}`}
                  >
                    <span className="font-bold">{i.name}</span>
                    <span className="mt-1 block text-sm text-muted">{i.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
