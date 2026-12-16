"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Savings goal: the monthly amount needed to reach a target by a date, or how long a monthly amount takes.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { monthsToGoal, savingsNeeded } from "./calc";
import { NumberField, Results, useFormat } from "./kit";

export default function SavingsGoal() {
  const t = useTranslations("utilities.savings-goal");
  const fmt = useFormat();
  const [goal, setGoal] = useState(10000);
  const [current, setCurrent] = useState(1000);
  const [rate, setRate] = useState(3);
  const [months, setMonths] = useState(24);
  const [monthly, setMonthly] = useState(300);
  const need = savingsNeeded(goal, current, rate, Math.round(months));
  const m = monthsToGoal(goal, current, rate, monthly);
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-3">
        <NumberField label={t("goal")} value={goal} min={0} onChange={setGoal} testId="sg-goal" />
        <NumberField label={t("current")} value={current} min={0} onChange={setCurrent} testId="sg-current" />
        <NumberField label={t("rate")} value={rate} min={0} onChange={setRate} suffix="%" hint={t("rateHint")} />
      </div>
      <h2 className="mt-6 text-sm font-bold">{t("byDate")}</h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-3">
        <NumberField label={t("months")} value={months} min={1} max={1200} onChange={setMonths} testId="sg-months" />
      </div>
      <Results rows={[[t("perMonth"), fmt(need), "need"]]} testId="sg-need" />
      <h2 className="mt-6 text-sm font-bold">{t("byAmount")}</h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-3">
        <NumberField label={t("monthly")} value={monthly} min={0} onChange={setMonthly} testId="sg-monthly" />
      </div>
      <Results rows={[[t("time"), Number.isFinite(m) ? t("duration", { y: Math.floor(m / 12), m: m % 12 }) : t("never"), "time"]]} testId="sg-time" />
    </ToolPanel>
  );
}
