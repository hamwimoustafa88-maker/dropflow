"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// A star that keeps a tool in "Favourites" (this browser only), and a tiny helper that records a visit in "Recently used".
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { addRecent, toggleFavorite } from "@/lib/prefs";
import { usePrefs } from "./site-hooks";

export function StarIcon({ on, className = "size-5" }: { on: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.7l5.9-.9L12 3.5Z" />
    </svg>
  );
}

export function FavoriteStar({ id, name, className = "" }: { id: string; name?: string; className?: string }) {
  const t = useTranslations("ux.fav");
  const { favorites } = usePrefs();
  const on = favorites.includes(id);
  const label = on ? t("remove") : t("add");
  return (
    <button
      type="button"
      onClick={() => toggleFavorite(id)}
      aria-pressed={on}
      aria-label={name ? `${label}: ${name}` : label}
      title={label}
      data-testid="fav-star"
      data-fav-id={id}
      className={`grid size-11 shrink-0 place-items-center rounded-full border border-border bg-surface transition-colors duration-200 hover:border-primary ${on ? "text-primary" : "text-muted hover:text-fg"} ${className}`}
    >
      <StarIcon on={on} />
    </button>
  );
}

/** Records one visit of a page (a utility) in "Recently used". Renders nothing. */
export function RecordRecent({ id }: { id: string }) {
  useEffect(() => addRecent(id), [id]);
  return null;
}
