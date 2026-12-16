import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  addWorkingDays,
  age,
  formatYmd,
  gregorianToHijri,
  hijriMonthLength,
  hijriMonthNames,
  hijriToGregorian,
  longDate,
  parseYmd,
  toDayNumber,
  weekday,
  workingDaysBetween,
  WEEKENDS,
  ymdBetween,
} from "../dates";
import { dayShift, offsetLabel, offsetMinutes, overlapHours, wallClock, zonedToInstant } from "../tz";
import { CITIES } from "../cities";

const d = (s: string) => parseYmd(s)!;

describe("dates", () => {
  it("parses and validates", () => {
    expect(parseYmd("2024-02-29")).toEqual({ y: 2024, m: 2, d: 29 });
    expect(parseYmd("2023-02-29")).toBeNull();
    expect(parseYmd("2023-13-01")).toBeNull();
    expect(formatYmd({ y: 5, m: 1, d: 2 })).toBe("0005-01-02");
  });
  it("differences in years, months, days", () => {
    expect(ymdBetween(d("2000-01-15"), d("2025-03-10"))).toEqual({ years: 25, months: 1, days: 23 });
    expect(ymdBetween(d("2025-01-31"), d("2025-03-01"))).toEqual({ years: 0, months: 1, days: 1 });
    expect(ymdBetween(d("2024-02-29"), d("2025-02-28"))).toEqual({ years: 1, months: 0, days: 0 });
    expect(ymdBetween(d("2025-05-05"), d("2025-05-05"))).toEqual({ years: 0, months: 0, days: 0 });
  });
  it("age with total days and the next birthday", () => {
    const a = age(d("1990-06-15"), d("2025-06-14"));
    expect([a.years, a.months, a.days]).toEqual([34, 11, 30]);
    expect(a.toNext).toBe(1);
    expect(a.totalDays).toBe(toDayNumber(d("2025-06-14")) - toDayNumber(d("1990-06-15")));
    expect(age(d("2000-02-29"), d("2025-03-01")).toNext).toBe(364);
  });
  it("adding days and months, weekdays", () => {
    expect(formatYmd(addDays(d("2024-12-31"), 1))).toBe("2025-01-01");
    expect(formatYmd(addDays(d("2025-03-01"), -1))).toBe("2025-02-28");
    expect(formatYmd(addMonths(d("2025-01-31"), 1))).toBe("2025-02-28");
    expect(formatYmd(addMonths(d("2025-01-31"), -2))).toBe("2024-11-30");
    expect(weekday(d("2025-12-25"))).toBe(4); // Thursday
    expect(weekday(d("1970-01-01"))).toBe(4);
  });
  it("working days with Arab and Western weekends", () => {
    // Mon 2025-12-01 .. Mon 2025-12-08 (7 days): Sat–Sun weekend -> 5 working days; Fri–Sat -> 5 too; Fri only -> 6
    expect(workingDaysBetween(d("2025-12-01"), d("2025-12-08"), WEEKENDS["sat-sun"])).toBe(5);
    expect(workingDaysBetween(d("2025-12-01"), d("2025-12-08"), WEEKENDS["fri-sat"])).toBe(5);
    expect(workingDaysBetween(d("2025-12-01"), d("2025-12-08"), WEEKENDS.fri)).toBe(6);
    expect(workingDaysBetween(d("2025-12-08"), d("2025-12-01"), WEEKENDS["sat-sun"])).toBe(-5);
    // Thursday + 1 working day with a Fri–Sat weekend = Sunday
    expect(formatYmd(addWorkingDays(d("2025-12-04"), 1, WEEKENDS["fri-sat"]))).toBe("2025-12-07");
    expect(formatYmd(addWorkingDays(d("2025-12-08"), -1, WEEKENDS["sat-sun"]))).toBe("2025-12-05");
  });
});

describe("Hijri (Umm al-Qura)", () => {
  it("known dates from the Umm al-Qura calendar", () => {
    expect(gregorianToHijri(d("2025-03-01"))).toEqual({ y: 1446, m: 9, d: 1 }); // 1 Ramadan 1446
    expect(gregorianToHijri(d("2025-06-26"))).toEqual({ y: 1447, m: 1, d: 1 }); // 1 Muharram 1447
    expect(gregorianToHijri(d("2024-04-10"))).toEqual({ y: 1445, m: 10, d: 1 }); // Eid al-Fitr 1445
  });
  it("converts back to the Gregorian date", () => {
    expect(formatYmd(hijriToGregorian({ y: 1446, m: 9, d: 1 })!)).toBe("2025-03-01");
    expect(formatYmd(hijriToGregorian({ y: 1447, m: 1, d: 1 })!)).toBe("2025-06-26");
    expect(formatYmd(hijriToGregorian({ y: 1445, m: 12, d: 10 })!)).toBe("2024-06-16"); // Eid al-Adha 1445
  });
  it("round-trips every day of several years and knows 29- and 30-day months", () => {
    for (let n = toDayNumber(d("2023-01-01")); n < toDayNumber(d("2027-01-01")); n++) {
      const g = { ...addDays(d("1970-01-01"), n) };
      const h = gregorianToHijri(g);
      expect(formatYmd(hijriToGregorian(h)!)).toBe(formatYmd(g));
    }
    const lens = Array.from({ length: 12 }, (_, i) => hijriMonthLength(1446, i + 1));
    expect(lens.every((l) => l === 29 || l === 30)).toBe(true);
    expect(lens.reduce((a, b) => a + b)).toBeGreaterThanOrEqual(354);
    expect(hijriToGregorian({ y: 1446, m: 9, d: 30 })).toBeNull(); // Ramadan 1446 had 29 days
  });
  it("month names and long dates in both languages", () => {
    expect(hijriMonthNames("en")[8]).toMatch(/Ramadan/);
    expect(hijriMonthNames("ar")[8]).toBe("رمضان");
    expect(longDate(d("2025-03-01"), "ar", "islamic-umalqura")).toContain("رمضان");
    expect(longDate(d("2025-03-01"), "en", "gregory")).toContain("2025");
  });
});

describe("time zones", () => {
  it("offsets follow daylight saving", () => {
    expect(offsetMinutes("Asia/Riyadh", Date.UTC(2025, 0, 1))).toBe(180);
    expect(offsetMinutes("Asia/Beirut", Date.UTC(2025, 0, 15))).toBe(120);
    expect(offsetMinutes("Asia/Beirut", Date.UTC(2025, 6, 15))).toBe(180);
    expect(offsetMinutes("America/New_York", Date.UTC(2025, 6, 1))).toBe(-240);
    expect(offsetMinutes("Asia/Kolkata", Date.UTC(2025, 6, 1))).toBe(330);
    expect(offsetLabel(330)).toBe("UTC+05:30");
    expect(offsetLabel(-240)).toBe("UTC−04:00");
  });
  it("wall time in a zone -> instant -> wall time elsewhere", () => {
    const t = zonedToInstant("Asia/Beirut", 2025, 7, 15, 9, 30);
    expect(new Date(t).toISOString()).toBe("2025-07-15T06:30:00.000Z");
    expect(wallClock("Asia/Dubai", t)).toMatchObject({ h: 10, min: 30 });
    expect(wallClock("America/New_York", t)).toMatchObject({ d: 15, h: 2, min: 30 });
    const late = zonedToInstant("Asia/Tokyo", 2025, 7, 15, 1, 0);
    expect(dayShift(late, "America/New_York", "Asia/Tokyo")).toBe(-1);
  });
  it("meeting planner finds the common working hours", () => {
    const { common } = overlapHours(["Asia/Beirut", "Europe/London", "Asia/Dubai"], "Asia/Beirut", 2025, 1, 15, 9, 17);
    // Beirut UTC+2, London UTC+0, Dubai UTC+4: everyone works 11:00–15:00 Beirut time
    expect(common).toEqual([11, 12, 13, 14]);
  });
  it("every built-in city has a valid zone and coordinates", () => {
    for (const c of CITIES) {
      expect(() => new Intl.DateTimeFormat("en", { timeZone: c.zone })).not.toThrow();
      expect(Math.abs(c.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(c.lon)).toBeLessThanOrEqual(180);
      expect(c.ar.length).toBeGreaterThan(0);
    }
  });
});

describe("timers", async () => {
  const { stopwatchText } = await import("../Stopwatch");
  const { nextPhase } = await import("../PomodoroTimer");
  it("stopwatch text", () => {
    expect(stopwatchText(0)).toBe("00:00.00");
    expect(stopwatchText(61_234)).toBe("01:01.23");
    expect(stopwatchText(3_600_000 + 5_000)).toBe("1:00:05.00");
  });
  it("pomodoro: a long break after every 4th work round", () => {
    expect(nextPhase("work", 1, 4)).toBe("short");
    expect(nextPhase("work", 4, 4)).toBe("long");
    expect(nextPhase("short", 1, 4)).toBe("work");
    expect(nextPhase("long", 4, 4)).toBe("work");
  });
});
