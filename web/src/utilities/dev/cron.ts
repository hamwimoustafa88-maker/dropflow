// SPDX-License-Identifier: GPL-3.0-or-later
// Standard 5-field cron (minute hour day-of-month month day-of-week), as Vixie cron / crontab(5) read it: lists, ranges,
// steps, JAN-DEC / SUN-SAT names, 7 = Sunday, and the @yearly/@monthly/@weekly/@daily/@hourly shortcuts. When both day
// fields are restricted a day matches if EITHER does (crontab rule). The words of the explanation are in the page's
// message files; this module returns the structure and the next run times.

export type CronField = "minute" | "hour" | "dom" | "month" | "dow";
export const FIELDS: readonly CronField[] = ["minute", "hour", "dom", "month", "dow"];
const LIMITS: Record<CronField, [number, number]> = { minute: [0, 59], hour: [0, 23], dom: [1, 31], month: [1, 12], dow: [0, 6] };
const NAMES: Partial<Record<CronField, string[]>> = {
  month: ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"],
  dow: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"],
};
const MACROS: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

export type ParsedField = { all: boolean; step?: number; values: number[]; source: string };
export type Cron = Record<CronField, ParsedField>;

export class CronError extends Error {
  constructor(
    readonly field: CronField | "count",
    readonly part: string,
  ) {
    super(`${field}:${part}`);
  }
}

function value(field: CronField, s: string): number {
  const names = NAMES[field];
  const lower = s.toLowerCase();
  if (names && names.includes(lower)) return names.indexOf(lower) + (field === "month" ? 1 : 0);
  if (!/^\d+$/.test(s)) throw new CronError(field, s);
  let n = Number(s);
  if (field === "dow" && n === 7) n = 0;
  const [lo, hi] = LIMITS[field];
  if (n < lo || n > hi) throw new CronError(field, s);
  return n;
}

function parseField(field: CronField, src: string): ParsedField {
  const [lo, hi] = LIMITS[field];
  const set = new Set<number>();
  let step: number | undefined;
  for (const part of src.split(",")) {
    const m = /^([^/]+)(?:\/(\d+))?$/.exec(part);
    if (!m) throw new CronError(field, part);
    const st = m[2] ? Number(m[2]) : 1;
    if (st < 1) throw new CronError(field, part);
    let a: number;
    let b: number;
    if (m[1] === "*") {
      a = lo;
      b = hi;
      if (m[2]) step = st;
    } else if (m[1].includes("-")) {
      const [x, y] = m[1].split("-");
      a = value(field, x);
      b = field === "dow" && y === "7" ? 7 : value(field, y);
      if (a > b) throw new CronError(field, part);
    } else {
      a = value(field, m[1]);
      b = m[2] ? hi : a; // "5/15" = from 5 to the end, every 15
    }
    for (let v = a; v <= b; v += st) set.add(field === "dow" ? v % 7 : v);
  }
  const values = [...set].sort((x, y) => x - y);
  return { all: src === "*" || (src.startsWith("*/") && step === 1), step: src.startsWith("*/") ? step : undefined, values, source: src };
}

export function parseCron(expr: string): Cron {
  const e = expr.trim().replace(/\s+/g, " ");
  const text = MACROS[e.toLowerCase()] ?? e;
  const parts = text.split(" ");
  if (parts.length !== 5) throw new CronError("count", String(parts.length));
  const out = {} as Cron;
  FIELDS.forEach((f, i) => (out[f] = parseField(f, parts[i])));
  return out;
}

/** Consecutive values as ranges: [0,1,2,5] -> [[0,2],[5,5]]. */
export function ranges(values: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const v of values) {
    const last = out[out.length - 1];
    if (last && v === last[1] + 1) last[1] = v;
    else out.push([v, v]);
  }
  return out;
}

function dayMatches(c: Cron, y: number, mo: number, d: number, utc: boolean): boolean {
  const date = utc ? new Date(Date.UTC(y, mo, d)) : new Date(y, mo, d);
  const dow = utc ? date.getUTCDay() : date.getDay();
  const domOk = c.dom.values.includes(d);
  const dowOk = c.dow.values.includes(dow);
  const domStar = c.dom.source.startsWith("*");
  const dowStar = c.dow.source.startsWith("*");
  if (!domStar && !dowStar) return domOk || dowOk;
  return domOk && dowOk;
}

/** The next `count` run times strictly after `from` (local time zone, or UTC). Gives up after 8 years without a match. */
export function nextRuns(c: Cron, from: Date, count: number, utc = false): Date[] {
  const out: Date[] = [];
  const get = (d: Date) =>
    utc
      ? [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()]
      : [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()];
  const make = (y: number, mo: number, d: number, h: number, mi: number) => (utc ? new Date(Date.UTC(y, mo, d, h, mi)) : new Date(y, mo, d, h, mi));
  let [y, mo, d, h, mi] = get(new Date(from.getTime() + 60_000));
  const endYear = y + 8;
  const daysIn = (yy: number, mm: number) => new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  outer: while (out.length < count && y <= endYear) {
    if (!c.month.values.includes(mo + 1)) {
      mo++;
      if (mo > 11) {
        mo = 0;
        y++;
      }
      d = 1;
      h = 0;
      mi = 0;
      continue;
    }
    if (d > daysIn(y, mo) || !dayMatches(c, y, mo, d, utc)) {
      d++;
      h = 0;
      mi = 0;
      if (d > daysIn(y, mo)) {
        d = 1;
        mo++;
        if (mo > 11) {
        mo = 0;
        y++;
      }
      }
      continue;
    }
    for (; h < 24; h++, mi = 0) {
      if (!c.hour.values.includes(h)) continue;
      for (; mi < 60; mi++) {
        if (!c.minute.values.includes(mi)) continue;
        const t = make(y, mo, d, h, mi);
        // skip times that do not exist locally (daylight saving gap) or land on another hour
        const back = get(t);
        if (back[3] === h && back[4] === mi && t.getTime() > from.getTime()) {
          out.push(t);
          if (out.length >= count) break outer;
        }
      }
    }
    d++;
    h = 0;
    mi = 0;
    if (d > daysIn(y, mo)) {
      d = 1;
      mo++;
      if (mo > 11) {
        mo = 0;
        y++;
      }
    }
  }
  return out;
}
