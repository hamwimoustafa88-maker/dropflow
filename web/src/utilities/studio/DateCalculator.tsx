"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Days between two dates (calendar and working days, Arab or Western weekend) and adding or subtracting days, weeks, months.
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { addDays, addMonths, addWorkingDays, formatYmd, longDate, parseYmd, toDayNumber, today, WEEKENDS, workingDaysBetween, ymdBetween } from "./dates";
import { NumberField, Results, SelectField, TextField, useFormat } from "./kit";

export default function DateCalculator() {
  const t = useTranslations("utilities.date-calculator");
  const locale = useLocale();
  const fmt = useFormat();
  const [a, setA] = useState(() => formatYmd(today()));
  const [b, setB] = useState(() => formatYmd(addDays(today(), 30)));
  const [weekend, setWeekend] = useState(locale === "ar" ? "fri-sat" : "sat-sun");
  const [start, setStart] = useState(() => formatYmd(today()));
  const [n, setN] = useState(10);
  const [unit, setUnit] = useState<"days" | "weeks" | "months" | "workdays">("days");
  const [sign, setSign] = useState<"add" | "sub">("add");
  const A = parseYmd(a), B = parseYmd(b), S = parseYmd(start);
  const span = A && B ? (toDayNumber(B) >= toDayNumber(A) ? ymdBetween(A, B) : ymdBetween(B, A)) : null;
  const k = (sign === "add" ? 1 : -1) * Math.round(n || 0);
  const res = S ? (unit === "days" ? addDays(S, k) : unit === "weeks" ? addDays(S, 7 * k) : unit === "months" ? addMonths(S, k) : addWorkingDays(S, k, WEEKENDS[weekend])) : null;
  const weekendOpts = Object.keys(WEEKENDS).map((w) => [w, t(`weekends.${w}`)] as const);
  return (
    <ToolPanel>
      <h2 className="text-sm font-bold">{t("between")}</h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-3">
        <TextField label={t("from")} type="date" value={a} onChange={setA} testId="date-a" />
        <TextField label={t("to")} type="date" value={b} onChange={setB} testId="date-b" />
        <SelectField label={t("weekend")} value={weekend} onChange={setWeekend} options={weekendOpts} testId="date-weekend" />
      </div>
      {A && B && span ? (
        <Results
          rows={[
            [t("days"), fmt(Math.abs(toDayNumber(B) - toDayNumber(A)), 0), "days"],
            [t("span"), t("ymd", { y: span.years, m: span.months, d: span.days }), "span"],
            [t("weeks"), fmt(Math.abs(toDayNumber(B) - toDayNumber(A)) / 7, 1), "weeks"],
            [t("workdays"), fmt(Math.abs(workingDaysBetween(A, B, WEEKENDS[weekend])), 0), "workdays"],
          ]}
          testId="date-diff"
        />
      ) : null}
      <p className="mt-2 text-xs text-muted">{t("countNote")}</p>
      <h2 className="mt-8 text-sm font-bold">{t("addTitle")}</h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-4">
        <TextField label={t("start")} type="date" value={start} onChange={setStart} testId="date-start" />
        <SelectField label={t("operation")} value={sign} onChange={setSign} options={[["add", t("add")], ["sub", t("sub")]]} />
        <NumberField label={t("amount")} value={n} min={0} onChange={setN} testId="date-n" />
        <SelectField label={t("unit")} value={unit} onChange={setUnit} options={(["days", "weeks", "months", "workdays"] as const).map((u) => [u, t(`units.${u}`)] as const)} testId="date-unit" />
      </div>
      {res ? (
        <Results rows={[[t("result"), longDate(res, locale, "gregory"), "result"], [t("hijri"), longDate(res, locale, "islamic-umalqura"), "hijri"]]} testId="date-add" />
      ) : null}
    </ToolPanel>
  );
}
