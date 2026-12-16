import { describe, expect, it } from "vitest";
import { hhmm, methodById, minutesBetween, prayerHours, qibla, type PrayerInput } from "../prayer";
import { offsetMinutes, zonedToInstant } from "../tz";

// Reference: timetables published by aladhan.com for these places and dates (fetched 2026-12-16), which follow the same
// conventions. We allow 2 minutes: published tables round differently and some add a minute of caution.
const CASES: { name: string; zone: string; date: [number, number, number]; lat: number; lon: number; method: string; asr: 1 | 2; times: Record<string, string> }[] = [
  { name: "Mecca, Umm al-Qura, 21 Jun 2025", zone: "Asia/Riyadh", date: [2025, 6, 21], lat: 21.4225, lon: 39.8262, method: "umm-al-qura", asr: 1, times: { fajr: "04:11", sunrise: "05:39", dhuhr: "12:23", asr: "15:42", maghrib: "19:06", isha: "20:36" } },
  { name: "Cairo, Egyptian, 10 Jan 2025", zone: "Africa/Cairo", date: [2025, 1, 10], lat: 30.0444, lon: 31.2357, method: "egypt", asr: 1, times: { fajr: "05:20", sunrise: "06:52", dhuhr: "12:03", asr: "14:54", maghrib: "17:13", isha: "18:35" } },
  { name: "Beirut, MWL, 1 Sep 2025", zone: "Asia/Beirut", date: [2025, 9, 1], lat: 33.8938, lon: 35.5018, method: "mwl", asr: 1, times: { fajr: "04:45", sunrise: "06:12", dhuhr: "12:38", asr: "16:15", maghrib: "19:04", isha: "20:25" } },
  { name: "Karachi, Karachi + Hanafi Asr, 20 Nov 2025", zone: "Asia/Karachi", date: [2025, 11, 20], lat: 24.8607, lon: 67.0011, method: "karachi", asr: 2, times: { fajr: "05:32", sunrise: "06:52", dhuhr: "12:18", asr: "16:08", maghrib: "17:43", isha: "19:03" } },
  { name: "New York, ISNA, 5 Apr 2025", zone: "America/New_York", date: [2025, 4, 5], lat: 40.7128, lon: -74.006, method: "isna", asr: 1, times: { fajr: "05:15", sunrise: "06:33", dhuhr: "12:59", asr: "16:36", maghrib: "19:25", isha: "20:43" } },
];

describe("prayer times against published tables", () => {
  it.each(CASES)("$name", (c) => {
    const [y, m, d] = c.date;
    const tz = offsetMinutes(c.zone, zonedToInstant(c.zone, y, m, d, 12, 0)) / 60;
    const p: PrayerInput = { y, m, d, lat: c.lat, lon: c.lon, tz, method: methodById(c.method), asr: c.asr, highLat: "angle" };
    const got = prayerHours(p);
    for (const [k, want] of Object.entries(c.times)) {
      const diff = Math.abs(minutesBetween(want, hhmm(got[k as keyof typeof got])));
      expect(diff, `${k}: got ${hhmm(got[k as keyof typeof got])}, published ${want}`).toBeLessThanOrEqual(2);
    }
  });

  it("Umm al-Qura puts Isha 120 minutes after Maghrib in Ramadan", () => {
    const base: PrayerInput = { y: 2025, m: 3, d: 15, lat: 21.4225, lon: 39.8262, tz: 3, method: methodById("umm-al-qura"), asr: 1, highLat: "angle" };
    const normal = prayerHours(base);
    const ramadan = prayerHours({ ...base, ramadan: true });
    expect(Math.round((normal.isha - normal.maghrib) * 60)).toBe(90);
    expect(Math.round((ramadan.isha - ramadan.maghrib) * 60)).toBe(120);
  });

  it("high latitudes: London in June still gets a Fajr and Isha with the angle-based rule", () => {
    const p: PrayerInput = { y: 2025, m: 6, d: 21, lat: 51.5074, lon: -0.1278, tz: 1, method: methodById("mwl"), asr: 1, highLat: "angle" };
    const t = prayerHours(p);
    expect(Number.isFinite(t.fajr)).toBe(true);
    expect(Number.isFinite(t.isha)).toBe(true);
    expect(t.fajr).toBeLessThan(t.sunrise);
    expect(hhmm(t.isha) > hhmm(t.maghrib)).toBe(true);
    const none = prayerHours({ ...p, highLat: "none" });
    expect(Number.isNaN(none.fajr)).toBe(true); // the sun never goes 18° below the horizon there in June
  });

  it("offsets move a time by whole minutes", () => {
    const p: PrayerInput = { y: 2025, m: 9, d: 1, lat: 33.8938, lon: 35.5018, tz: 3, method: methodById("mwl"), asr: 1, highLat: "angle" };
    const a = prayerHours(p), b = prayerHours({ ...p, offsets: { maghrib: 3 } });
    expect(Math.round((b.maghrib - a.maghrib) * 60)).toBe(3);
  });

  it("qibla bearings match known values (Beirut ~162°, London ~119°, New York ~58°)", () => {
    expect(qibla(33.8938, 35.5018)).toBeCloseTo(161.9, 0);
    expect(qibla(51.5074, -0.1278)).toBeCloseTo(119, 0);
    expect(qibla(40.7128, -74.006)).toBeCloseTo(58.5, 0);
  });
});
