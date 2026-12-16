// SPDX-License-Identifier: GPL-3.0-or-later
// Time zones with the browser's own database (Intl): offsets, wall time in a zone -> instant, and display.

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(zone: string) {
  let f = fmtCache.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    fmtCache.set(zone, f);
  }
  return f;
}

/** The zone's wall clock at an instant. */
export function wallClock(zone: string, ms: number) {
  const p = partsFormatter(zone).formatToParts(new Date(ms));
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour") % 24, min: get("minute"), s: get("second") };
}

/** UTC offset of a zone at an instant, in minutes (Beirut in summer: +180). */
export function offsetMinutes(zone: string, ms: number): number {
  const w = wallClock(zone, ms);
  const asUtc = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/** The instant when the wall clock in `zone` shows y-m-d h:min (the earlier one in a repeated hour, the shifted one in a skipped hour). */
export function zonedToInstant(zone: string, y: number, m: number, d: number, h: number, min: number): number {
  const naive = Date.UTC(y, m - 1, d, h, min);
  let t = naive - offsetMinutes(zone, naive) * 60000;
  t = naive - offsetMinutes(zone, t) * 60000;
  return t;
}

export function isValidZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Every zone the browser knows (IANA names), or a short fallback list. */
export function allZones(): string[] {
  const s = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  return s ? s("timeZone") : ["UTC", "Asia/Beirut", "Asia/Dubai", "Asia/Riyadh", "Africa/Cairo", "Europe/London", "America/New_York"];
}

export function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? "−" : "+";
  const a = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

export function timeText(ms: number, zone: string, locale: string, seconds = false): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : "en", { timeZone: zone, hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}) }).format(new Date(ms));
}

export function dateText(ms: number, zone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : "en", { timeZone: zone, weekday: "short", day: "numeric", month: "short" }).format(new Date(ms));
}

/** Day difference of the zone's date compared with another zone's date at the same instant (-1, 0, +1). */
export function dayShift(ms: number, zone: string, ref: string): number {
  const a = wallClock(zone, ms), b = wallClock(ref, ms);
  return Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 86_400_000);
}

/**
 * Meeting planner: for each hour of a day in the reference zone, the local hour in every zone and whether it is within
 * working hours [start, end). Returns the reference hours where everyone is at work.
 */
export function overlapHours(zones: string[], ref: string, y: number, m: number, d: number, start: number, end: number) {
  const rows = Array.from({ length: 24 }, (_, h) => {
    const t = zonedToInstant(ref, y, m, d, h, 0);
    const local = zones.map((z) => wallClock(z, t).h);
    return { refHour: h, instant: t, local, allWorking: local.every((x) => x >= start && x < end) };
  });
  return { rows, common: rows.filter((r) => r.allWorking).map((r) => r.refHour) };
}
