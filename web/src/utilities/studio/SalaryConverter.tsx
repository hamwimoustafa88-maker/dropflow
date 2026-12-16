"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Pay between hourly, daily, weekly, monthly and yearly, from the hours and days actually worked.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { convertPay, type PayPeriod } from "./business";
import { NumberField, Results, SelectField, useFormat } from "./kit";

const PERIODS: PayPeriod[] = ["hour", "day", "week", "month", "year"];

export default function SalaryConverter() {
  const t = useTranslations("utilities.salary-converter");
  const fmt = useFormat();
  const [amount, setAmount] = useState(1500);
  const [from, setFrom] = useState<PayPeriod>("month");
  const [hours, setHours] = useState(8);
  const [days, setDays] = useState(5);
  const [weeks, setWeeks] = useState(52);
  const r = convertPay(amount, from, hours, days, weeks);
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label={t("amount")} value={amount} min={0} onChange={setAmount} testId="salary-amount" />
        <SelectField label={t("per")} value={from} onChange={setFrom} options={PERIODS.map((p) => [p, t(`periods.${p}`)] as const)} testId="salary-from" />
        <NumberField label={t("hours")} value={hours} min={0.5} max={24} onChange={setHours} />
        <NumberField label={t("days")} value={days} min={1} max={7} onChange={setDays} />
        <NumberField label={t("weeks")} value={weeks} min={1} max={53} onChange={setWeeks} hint={t("weeksHint")} />
      </div>
      <Results rows={PERIODS.map((p) => [t(`periods.${p}`), fmt(r[p]), p] as const)} />
    </ToolPanel>
  );
}
