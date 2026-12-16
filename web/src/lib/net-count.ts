// SPDX-License-Identifier: GPL-3.0-or-later
// The "0 bytes sent" badge counts what the browser itself reports: every resource this page loaded (PerformanceObserver,
// "resource" entries) whose origin is not this site. Pure helper, unit-tested; the badge is components/NetBadge.tsx.

/** Addresses of other origins among the entries (data:, blob: and this site's own files do not count). */
export function foreignUrls(entries: readonly { name: string }[], origin: string): string[] {
  const out: string[] = [];
  for (const e of entries) {
    let u: URL;
    try {
      u = new URL(e.name);
    } catch {
      continue;
    }
    if ((u.protocol === "http:" || u.protocol === "https:") && u.origin !== origin) out.push(u.origin);
  }
  return out;
}
