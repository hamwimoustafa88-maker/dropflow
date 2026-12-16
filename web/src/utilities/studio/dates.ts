// SPDX-License-Identifier: GPL-3.0-or-later
// Calendar dates without time zones (all maths in UTC days, so daylight saving never shifts a day): age, differences,
// adding days, working days, and Hijri <-> Gregorian with the browser's Umm al-Qura calendar (Intl "islamic-umalqura").

export interface Ymd {
  y: number;
  m: number; // 1..12
  d: number;
}

const DAY = 86_400_000;

export function parseYmd(s: string): Ymd | null {
  const m = /^(-?\d{1,6})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const v = { y: +m[1], m: +m[2], d: +m[3] };
  return isValid(v) ? v : null;
}

export function isValid({ y, m, d }: Ymd): boolean {
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export const formatYmd = ({ y, m, d }: Ymd) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export const toDayNumber = ({ y, m, d }: Ymd) => {
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d);
  t.setUTCHours(0, 0, 0, 0);
  return Math.round(t.getTime() / DAY);
};

export const fromDayNumber = (n: number): Ymd => {
  const t = new Date(n * DAY);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};

/** Today in the visitor's own calendar day. */
export function today(now = new Date()): Ymd {
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

/** Whole years, months and days from a to b (b >= a), the way people count birthdays (29 Feb birthdays move to 28 Feb in common years). */
export function ymdBetween(a: Ymd, b: Ymd): { years: number; months: number; days: number } {
  // The most whole months k with a + k months <= b (months added with the day clamped: 31 Jan + 1 = 28 Feb), then the days left.
  const end = toDayNumber(b);
  let k = (b.y - a.y) * 12 + (b.m - a.m);
  while (k > 0 && toDayNumber(addMonths(a, k)) > end) k--;
  const days = end - toDayNumber(addMonths(a, k));
  return { years: Math.floor(k / 12), months: k % 12, days };
}

export function age(birth: Ymd, on: Ymd) {
  const span = ymdBetween(birth, on);
  const totalDays = toDayNumber(on) - toDayNumber(birth);
  // next birthday (29 Feb -> 28 Feb in common years)
  const bday = (y: number): Ymd => ({ y, m: birth.m, d: Math.min(birth.d, daysInMonth(y, birth.m)) });
  let next = bday(on.y);
  if (toDayNumber(next) < toDayNumber(on)) next = bday(on.y + 1);
  const toNext = toDayNumber(next) - toDayNumber(on);
  return { ...span, totalDays, totalWeeks: Math.floor(totalDays / 7), totalMonths: span.years * 12 + span.months, toNext, nextWeekday: weekday(next) };
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(d: Ymd): number {
  return (((toDayNumber(d) + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
}

export function addDays(d: Ymd, n: number): Ymd {
  return fromDayNumber(toDayNumber(d) + n);
}

/** Adds months, keeping the day when it exists (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(d: Ymd, n: number): Ymd {
  const idx = d.y * 12 + (d.m - 1) + n;
  const y = Math.floor(idx / 12), m = (idx % 12) + 1;
  return { y, m, d: Math.min(d.d, daysInMonth(y, m)) };
}

/** Working days from a to b, counting a and excluding b (like most HR tools); weekend = list of weekday numbers. */
export function workingDaysBetween(a: Ymd, b: Ymd, weekend: number[]): number {
  let s = toDayNumber(a), e = toDayNumber(b);
  const sign = e < s ? -1 : 1;
  if (sign < 0) [s, e] = [e, s];
  let n = 0;
  for (let x = s; x < e; x++) if (!weekend.includes((((x + 4) % 7) + 7) % 7)) n++;
  return sign * n;
}

/** Adds working days (skipping the weekend days). */
export function addWorkingDays(d: Ymd, n: number, weekend: number[]): Ymd {
  let x = toDayNumber(d);
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(n);
  while (left > 0) {
    x += step;
    if (!weekend.includes((((x + 4) % 7) + 7) % 7)) left--;
  }
  return fromDayNumber(x);
}

/** Common weekends: Friday–Saturday (Gulf, Egypt, Jordan…), Saturday–Sunday (Lebanon, Morocco, Tunisia, Europe…), Friday only. */
export const WEEKENDS: Record<string, number[]> = { "fri-sat": [5, 6], "sat-sun": [6, 0], fri: [5], sun: [0] };

// ---------- Hijri (Umm al-Qura) ----------

export type Hijri = Ymd;

const UQ = "en-u-ca-islamic-umalqura-nu-latn";

export function gregorianToHijri(g: Ymd): Hijri {
  const date = new Date(toDayNumber(g) * DAY);
  const parts = new Intl.DateTimeFormat(UQ, { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** The Gregorian date of a Hijri date, or null when that day does not exist (day 30 of a 29-day month). */
export function hijriToGregorian(h: Hijri): Ymd | null {
  if (h.m < 1 || h.m > 12 || h.d < 1 || h.d > 30 || h.y < 1) return null;
  // Start from the arithmetic (civil) calendar, then look around it: Umm al-Qura differs by at most a day or two.
  const jd = h.d + Math.ceil(29.5 * (h.m - 1)) + (h.y - 1) * 354 + Math.floor((3 + 11 * h.y) / 30) + 1948439.5 - 1;
  const guess = Math.round(jd - 2440587.5); // days since 1970-01-01
  for (const off of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
    const g = fromDayNumber(guess + off);
    const back = gregorianToHijri(g);
    if (back.y === h.y && back.m === h.m && back.d === h.d) return g;
  }
  return null;
}

/** Days in a Hijri month (29 or 30) by Umm al-Qura. */
export function hijriMonthLength(y: number, m: number): number {
  return hijriToGregorian({ y, m, d: 30 }) ? 30 : 29;
}

/** ICU has the Umm al-Qura tables for 1300–1600 AH (1882–2174 CE); outside it uses the arithmetic calendar. */
export const UMM_AL_QURA_RANGE = { from: 1300, to: 1600 };

export function hijriMonthNames(locale: string): string[] {
  const f = new Intl.DateTimeFormat(`${locale === "ar" ? "ar" : "en"}-u-ca-islamic-umalqura`, { timeZone: "UTC", month: "long" });
  const names: string[] = [];
  // walk through 1446 AH month by month
  for (let m = 1; m <= 12; m++) {
    const g = hijriToGregorian({ y: 1446, m, d: 10 })!;
    names.push(f.format(new Date(toDayNumber(g) * DAY)));
  }
  return names;
}

/** Long date text in a calendar ("gregory" or "islamic-umalqura"), Western digits. */
export function longDate(d: Ymd, locale: string, calendar: "gregory" | "islamic-umalqura"): string {
  return new Intl.DateTimeFormat(`${locale === "ar" ? "ar" : "en"}-u-ca-${calendar}-nu-latn`, { timeZone: "UTC", dateStyle: "full" }).format(new Date(toDayNumber(d) * DAY));
}
