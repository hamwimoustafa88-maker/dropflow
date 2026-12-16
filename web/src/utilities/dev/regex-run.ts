// SPDX-License-Identifier: GPL-3.0-or-later
// Runs a user's regular expression on a text: every match with its groups, and the replaced text. Pure; the page runs it
// in a Web Worker (regex.worker.ts) with a time limit, because a pattern like (a+)+$ can take forever on some texts.

export type RegexMatch = { index: number; text: string; groups: (string | undefined)[]; named: Record<string, string | undefined> };
export type RegexRun = { matches: RegexMatch[]; truncated: boolean; replaced?: string } | { error: string };

export const MAX_MATCHES = 5000;

export function runRegex(pattern: string, flags: string, text: string, replacement?: string): RegexRun {
  let re: RegExp;
  try {
    re = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  const matches: RegexMatch[] = [];
  let truncated = false;
  if (pattern !== "") {
    for (const m of text.matchAll(re)) {
      if (matches.length >= MAX_MATCHES) {
        truncated = true;
        break;
      }
      matches.push({ index: m.index ?? 0, text: m[0], groups: m.slice(1), named: { ...(m.groups ?? {}) } });
      if (!flags.includes("g")) break; // without g only the first match counts, as String.match does
    }
  }
  let replaced: string | undefined;
  if (replacement !== undefined) {
    const once = new RegExp(pattern, flags);
    replaced = pattern === "" ? text : text.replace(once, replacement);
  }
  return { matches, truncated, replaced };
}

/** Plain-text find (no pattern syntax): escapes the text so it can go through the same runner. */
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
