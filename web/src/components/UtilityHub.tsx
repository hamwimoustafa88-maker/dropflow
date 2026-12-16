"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { matches, type HubItem } from "@/lib/search";

export type { HubItem };


export function UtilityHub({
  items,
  categories,
  labels,
}: {
  items: HubItem[];
  categories: { id: string; name: string }[];
  labels: { search: string; hint: string; none: string; files: string; localOnly: string };
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => items.filter((i) => matches(i, query)), [items, query]);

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
        <Link href="/app" className="btn-primary inline-flex min-h-11 items-center rounded-full px-5 font-semibold">
          {labels.files}
        </Link>
      </div>
      <p className="mt-3 text-sm text-muted">{labels.localOnly}</p>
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
