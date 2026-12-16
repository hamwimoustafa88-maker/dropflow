// SPDX-License-Identifier: GPL-3.0-or-later
// Light / Dark / System. "System" (the default) is pure CSS (prefers-color-scheme in globals.css); a chosen theme sets
// <html data-theme="light|dark"> and is remembered in localStorage. THEME_SCRIPT runs inline in <head> before the first paint
// so a chosen theme never flashes the other one; its SHA-256 lands in each page's CSP like Next's own inline scripts
// (scripts/csp-hashes.mjs hashes every inline script of the prerendered HTML).

export const THEME_KEY = "dropflow.theme";
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Inline, dependency-free, never throws. Keep it byte-stable: its hash is part of every page's CSP. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export function isTheme(v: unknown): v is Theme {
  return typeof v === "string" && (THEMES as readonly string[]).includes(v);
}

export function readTheme(): Theme {
  try {
    const v = window.localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/** Applies a theme to the page now and remembers it ("system" forgets the choice). */
export function applyTheme(theme: Theme, root: { setAttribute(n: string, v: string): void; removeAttribute(n: string): void } = document.documentElement): void {
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
  try {
    if (theme === "system") window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* blocked storage: the choice lasts for this page only */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("dropflow:theme"));
}
