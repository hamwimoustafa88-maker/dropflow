// SPDX-License-Identifier: GPL-3.0-or-later
// Prayer times computed in the page with the standard astronomical method (sun position from the Astronomical Almanac's
// low-precision formulas, as used by most published timetables): Fajr and Isha when the sun is a given angle below the
// horizon, sunrise/sunset at 0.833° (refraction + the sun's radius), Dhuhr at solar noon, Asr when an object's shadow
// equals its length (Shafi'i, Maliki, Hanbali) or twice it (Hanafi) plus the noon shadow. Written from the formulas; no
// library and no network. Times are rounded to the nearest minute.

export type HighLatRule = "angle" | "middle" | "seventh" | "none";

export interface Method {
  id: string;
  fajr: number;
  /** degrees below the horizon, or minutes after Maghrib */
  isha: { angle: number } | { minutes: number };
  /** Isha minutes in Ramadan when different (Umm al-Qura: 120) */
  ishaRamadanMinutes?: number;
}

/** Calculation conventions (angles from each authority's published parameters). */
export const METHODS: readonly Method[] = [
  { id: "mwl", fajr: 18, isha: { angle: 17 } }, // Muslim World League
  { id: "umm-al-qura", fajr: 18.5, isha: { minutes: 90 }, ishaRamadanMinutes: 120 }, // Umm al-Qura University, Makkah
  { id: "egypt", fajr: 19.5, isha: { angle: 17.5 } }, // Egyptian General Authority of Survey
  { id: "karachi", fajr: 18, isha: { angle: 18 } }, // University of Islamic Sciences, Karachi
  { id: "isna", fajr: 15, isha: { angle: 15 } }, // Islamic Society of North America
  { id: "dubai", fajr: 18.2, isha: { angle: 18.2 } }, // UAE (General Authority of Islamic Affairs)
  { id: "kuwait", fajr: 18, isha: { angle: 17.5 } }, // Kuwait
  { id: "qatar", fajr: 18, isha: { minutes: 90 } }, // Qatar
];

export const methodById = (id: string) => METHODS.find((m) => m.id === id) ?? METHODS[0];

export interface PrayerInput {
  y: number;
  m: number;
  d: number;
  lat: number;
  lon: number;
  /** hours east of UTC on that date (Beirut summer: 3) */
  tz: number;
  method: Method;
  /** 1 = Shafi'i/Maliki/Hanbali, 2 = Hanafi */
  asr: 1 | 2;
  highLat: HighLatRule;
  /** for Umm al-Qura's Ramadan Isha */
  ramadan?: boolean;
  /** minutes added to each time (local adjustments some mosques publish) */
  offsets?: Partial<Record<PrayerName, number>>;
}

export const PRAYER_NAMES = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha", "midnight"] as const;
export type PrayerName = (typeof PRAYER_NAMES)[number];

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const fix = (a: number, b: number) => {
  a = a - b * Math.floor(a / b);
  return a < 0 ? a + b : a;
};
const fixHour = (h: number) => fix(h, 24);

function julian(y: number, m: number, d: number): number {
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

/** Sun declination (degrees) and equation of time (hours) for a Julian date. */
export function sunPosition(jd: number): { decl: number; eqt: number } {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360);
  const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15;
  const eqt = q / 15 - fixHour(RA);
  const decl = deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L))));
  return { decl, eqt };
}

/** Times as fractional hours of local time (NaN when the sun never reaches an angle that day). */
export function prayerHours(p: PrayerInput): Record<PrayerName, number> {
  const jDate = julian(p.y, p.m, p.d) - p.lon / (15 * 24);
  const midDay = (t: number) => fixHour(12 - sunPosition(jDate + t).eqt);
  const sunAngleTime = (angle: number, t: number, ccw: boolean) => {
    const decl = sunPosition(jDate + t).decl;
    const noon = midDay(t);
    const x = (-Math.sin(rad(angle)) - Math.sin(rad(decl)) * Math.sin(rad(p.lat))) / (Math.cos(rad(decl)) * Math.cos(rad(p.lat)));
    const h = deg(Math.acos(x)) / 15; // NaN when |x| > 1
    return noon + (ccw ? -h : h);
  };
  const asrTime = (factor: number, t: number) => {
    const decl = sunPosition(jDate + t).decl;
    const angle = -deg(Math.atan(1 / (factor + Math.tan(rad(Math.abs(p.lat - decl))))));
    return sunAngleTime(angle, t, false);
  };
  const riseSet = 0.833;
  // one refinement pass from rough guesses (hours / 24 = part of the day)
  const g = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
  const t = {
    fajr: sunAngleTime(p.method.fajr, g.fajr / 24, true),
    sunrise: sunAngleTime(riseSet, g.sunrise / 24, true),
    dhuhr: midDay(g.dhuhr / 24),
    asr: asrTime(p.asr, g.asr / 24),
    sunset: sunAngleTime(riseSet, g.sunset / 24, false),
    isha: "angle" in p.method.isha ? sunAngleTime(p.method.isha.angle, g.isha / 24, false) : NaN,
  };
  // to local time
  const shift = p.tz - p.lon / 15;
  for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += shift;

  // high latitudes: Fajr / Isha no later (earlier) than a portion of the night from sunrise (sunset)
  const night = fixHour(t.sunrise - t.sunset);
  if (p.highLat !== "none") {
    const portion = (angle: number) => (p.highLat === "angle" ? angle / 60 : p.highLat === "middle" ? 1 / 2 : 1 / 7) * night;
    const fajrMax = portion(p.method.fajr);
    if (Number.isNaN(t.fajr) || fixHour(t.sunrise - t.fajr) > fajrMax) t.fajr = t.sunrise - fajrMax;
    if ("angle" in p.method.isha) {
      const ishaMax = portion(p.method.isha.angle);
      if (Number.isNaN(t.isha) || fixHour(t.isha - t.sunset) > ishaMax) t.isha = t.sunset + ishaMax;
    }
  }
  const maghrib = t.sunset;
  let isha = t.isha;
  if ("minutes" in p.method.isha) isha = maghrib + (p.ramadan && p.method.ishaRamadanMinutes ? p.method.ishaRamadanMinutes : p.method.isha.minutes) / 60;
  const out: Record<PrayerName, number> = {
    fajr: t.fajr,
    sunrise: t.sunrise,
    dhuhr: t.dhuhr,
    asr: t.asr,
    maghrib,
    isha,
    midnight: t.sunset + night / 2,
  };
  for (const k of PRAYER_NAMES) out[k] = fixHour(out[k] + (p.offsets?.[k] ?? 0) / 60);
  return out;
}

/** "HH:MM" (24 h) rounded to the nearest minute, or "—". */
export function hhmm(hours: number): string {
  if (!Number.isFinite(hours)) return "—";
  const total = Math.round(fixHour(hours) * 60) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Minutes between two "HH:MM" texts (b - a). */
export function minutesBetween(a: string, b: string): number {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  return m(b) - m(a);
}

/** Qibla: initial great-circle bearing from a place to the Kaaba (degrees clockwise from true north). */
export function qibla(lat: number, lon: number): number {
  const k = { lat: 21.422487, lon: 39.826206 };
  const y = Math.sin(rad(k.lon - lon));
  const x = Math.cos(rad(lat)) * Math.tan(rad(k.lat)) - Math.sin(rad(lat)) * Math.cos(rad(k.lon - lon));
  return fix(deg(Math.atan2(y, x)), 360);
}
