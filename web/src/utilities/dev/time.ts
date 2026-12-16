// SPDX-License-Identifier: GPL-3.0-or-later
// Unix time <-> dates. Seconds, milliseconds, microseconds and nanoseconds are told apart by size (documented on detectUnit).

export type TimeUnit = "s" | "ms" | "us" | "ns";

/**
 * Guesses the unit of a Unix time by its size: below 10^11 = seconds (up to year 5138), below 10^14 = milliseconds,
 * below 10^17 = microseconds, otherwise nanoseconds.
 */
export function detectUnit(n: number): TimeUnit {
  const a = Math.abs(n);
  return a < 1e11 ? "s" : a < 1e14 ? "ms" : a < 1e17 ? "us" : "ns";
}

const PER_MS: Record<TimeUnit, number> = { s: 1e-3, ms: 1, us: 1e3, ns: 1e6 };

export function timestampToDate(text: string, unit: TimeUnit | "auto" = "auto"): { date: Date; unit: TimeUnit } {
  const t = text.trim().replace(/[\s_,]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(t)) throw new Error("number");
  const n = Number(t);
  const u = unit === "auto" ? detectUnit(n) : unit;
  const date = new Date(n / PER_MS[u]);
  if (Number.isNaN(date.getTime())) throw new Error("range");
  return { date, unit: u };
}

/** "YYYY-MM-DDTHH:mm[:ss[.sss]]" read as local time or UTC; throws on anything else. */
export function parseLocalDateTime(text: string, utc: boolean): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(text.trim());
  if (!m) throw new Error("date");
  const [y, mo, d, h = "0", mi = "0", s = "0", ms = "0"] = m.slice(1);
  const parts = [Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s), Number(ms.padEnd(3, "0"))] as const;
  const date = utc ? new Date(Date.UTC(...parts)) : new Date(...parts);
  // reject 2026-02-31 and the like (Date would roll them over)
  const back = utc ? [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()] : [date.getFullYear(), date.getMonth(), date.getDate()];
  if (back[0] !== parts[0] || back[1] !== parts[1] || back[2] !== parts[2]) throw new Error("date");
  return date;
}

/** The value for an <input type="datetime-local"> (seconds included), in local time or UTC. */
export function toDateTimeInput(d: Date, utc: boolean): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return utc
    ? `${p(d.getUTCFullYear(), 4)}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
    : `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** Relative wording ("3 days ago", "في غضون ساعتين") with the browser's own Intl data. */
export function relativeTime(date: Date, locale: string, nowMs = Date.now()): string {
  const diff = (date.getTime() - nowMs) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
    ["second", 1],
  ];
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [u, s] of units) if (Math.abs(diff) >= s || u === "second") return rtf.format(Math.round(diff / s), u);
  return "";
}
