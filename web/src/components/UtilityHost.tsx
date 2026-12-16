"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Loads one utility's component in the browser (its code is downloaded only on its own page).
import { lazy, Suspense, useMemo } from "react";
import { LOADERS } from "@/utilities/registry";

export function UtilityHost({ slug }: { slug: string }) {
  const Tool = useMemo(() => (LOADERS[slug] ? lazy(LOADERS[slug]) : null), [slug]);
  if (!Tool) return null;
  return (
    <Suspense fallback={<div className="glass h-48 animate-pulse rounded-4xl" aria-busy="true" />}>
      <Tool />
    </Suspense>
  );
}
