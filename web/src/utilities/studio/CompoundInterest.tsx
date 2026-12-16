"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Compound interest with monthly contributions: final balance, contributions vs. interest, year-by-year table.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { compound } from "./calc";
import { NumberField, Results, SelectField, useFormat } from "./kit";

export default function CompoundInterest() {
  const t = useTranslations("utilities.compound-interest");
  const fmt = useFormat();
  const [principal, setPrincipal] = useState(1000);
  const [monthly, setMonthly] = useState(100);
  const [rate, setRate] = useState(5);
  const [years, setYears] = useState(10);
  const [n, setN] = useState("12");
  const r = compound(Math.max(0, principal), rate, Math.max(0, Math.min(100, years)), Number(n), Math.max(0, monthly));
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label={t("principal")} value={principal} min={0} onChange={setPrincipal} testId="ci-principal" />
        <NumberField label={t("monthly")} value={monthly} min={0} onChange={setMonthly} testId="ci-monthly" />
        <NumberField label={t("rate")} value={rate} onChange={setRate} suffix="%" testId="ci-rate" />
        <NumberField label={t("years")} value={years} min={0} max={100} onChange={setYears} testId="ci-years" />
        <SelectField label={t("compounding")} value={n} onChange={setN} options={[["1", t("yearly")], ["4", t("quarterly")], ["12", t("monthlyC")], ["365", t("daily")]]} />
      </div>
      <Results rows={[[t("final"), fmt(r.balance), "balance"], [t("contributions"), fmt(r.contributions), "contributions"], [t("interest"), fmt(r.interest), "interest"]]} />
      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-muted">
              <th className="py-1 text-start font-semibold">{t("year")}</th>
              <th className="text-end font-semibold">{t("contributions")}</th>
              <th className="text-end font-semibold">{t("interest")}</th>
              <th className="text-end font-semibold">{t("balance")}</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <tr key={row.year} className="border-t border-border">
                <td className="py-1">{row.year}</td>
                <td className="text-end">{fmt(row.contributions)}</td>
                <td className="text-end">{fmt(row.interest)}</td>
                <td className="text-end">{fmt(row.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted">{t("note")}</p>
    </ToolPanel>
  );
}
