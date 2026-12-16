"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Loads one utility's component in the browser (its code is downloaded only on its own page).
import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from "react";
import { LOADERS } from "@/utilities/registry";

// Made once, outside render: React.lazy keeps the loaded module, and a component made during render would reset its state.
const TOOLS: Record<string, LazyExoticComponent<ComponentType>> = Object.fromEntries(Object.entries(LOADERS).map(([slug, load]) => [slug, lazy(load)]));

export function UtilityHost({ slug }: { slug: string }) {
  const Tool = TOOLS[slug];
  if (!Tool) return null;
  return (
    <Suspense fallback={<div className="glass h-48 animate-pulse rounded-4xl" aria-busy="true" />}>
      <Tool />
    </Suspense>
  );
}
