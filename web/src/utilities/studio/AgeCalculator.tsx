"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Exact age in years, months and days, totals, the next birthday, and the birth date in the Hijri calendar.
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { age, formatYmd, longDate, parseYmd, toDayNumber, today } from "./dates";
import { Results, TextField, useFormat } from "./kit";

export default function AgeCalculator() {
  const t = useTranslations("utilities.age-calculator");
  const locale = useLocale();
  const fmt = useFormat();
  const [birth, setBirth] = useState("1990-01-01");
  const [on, setOn] = useState(() => formatYmd(today()));
  const b = parseYmd(birth), o = parseYmd(on);
  const ok = b && o && toDayNumber(o) >= toDayNumber(b);
  const a = ok ? age(b, o) : null;
  const weekdays = t.raw("weekdays") as string[];
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("birth")} type="date" value={birth} onChange={setBirth} testId="age-birth" />
        <TextField label={t("on")} type="date" value={on} onChange={setOn} testId="age-on" />
      </div>
      {!a ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn">{t("invalid")}</p>
      ) : (
        <>
          <p className="mt-6 text-3xl font-bold" data-testid="age-result">
            {t("age", { y: a.years, m: a.months, d: a.days })}
          </p>
          <Results
            rows={[
              [t("totalMonths"), fmt(a.totalMonths, 0), "months"],
              [t("totalWeeks"), fmt(a.totalWeeks, 0), "weeks"],
              [t("totalDays"), fmt(a.totalDays, 0), "days"],
              [t("nextBirthday"), a.toNext === 0 ? t("today") : t("inDays", { n: a.toNext, day: weekdays[a.nextWeekday] }), "next"],
              [t("hijriBirth"), longDate(b!, locale, "islamic-umalqura"), "hijri"],
            ]}
          />
        </>
      )}
    </ToolPanel>
  );
}
