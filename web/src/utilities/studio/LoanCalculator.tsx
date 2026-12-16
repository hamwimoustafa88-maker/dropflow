"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Loan / mortgage: monthly payment, total interest, month-by-month amortisation table and CSV export.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { amortCsv, amortize } from "./calc";
import { Button, NumberField, Results, useFormat } from "./kit";

export default function LoanCalculator() {
  const t = useTranslations("utilities.loan-calculator");
  const fmt = useFormat();
  const [amount, setAmount] = useState(100000);
  const [rate, setRate] = useState(6);
  const [years, setYears] = useState(20);
  const [extra, setExtra] = useState(0);
  const [all, setAll] = useState(false);
  const months = Math.max(1, Math.min(600, Math.round(years * 12)));
  const r = amortize(Math.max(0, amount), Math.max(0, rate), months, Math.max(0, extra));
  const headers: [string, string, string, string, string] = [t("month"), t("payment"), t("principal"), t("interest"), t("balance")];
  const shown = all ? r.rows : r.rows.slice(0, 24);
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label={t("amount")} value={amount} min={0} onChange={setAmount} testId="loan-amount" />
        <NumberField label={t("rate")} value={rate} min={0} max={100} onChange={setRate} suffix="%" testId="loan-rate" />
        <NumberField label={t("years")} value={years} min={0.1} max={50} onChange={setYears} testId="loan-years" />
        <NumberField label={t("extra")} value={extra} min={0} onChange={setExtra} hint={t("extraHint")} />
      </div>
      <Results
        rows={[
          [t("monthly"), fmt(r.payment + (extra || 0)), "payment"],
          [t("totalInterest"), fmt(r.totalInterest), "interest"],
          [t("totalPaid"), fmt(r.totalPaid), "total"],
          [t("payments"), fmt(r.rows.length, 0), "count"],
        ]}
      />
      <div className="mt-5 flex flex-wrap gap-3">
        <Button onClick={() => saveBlob(new Blob(["\ufeff" + amortCsv(r.rows, headers)], { type: "text/csv;charset=utf-8" }), "amortization.csv")} testId="loan-csv">
          {t("csv")}
        </Button>
        {r.rows.length > 24 ? <Button onClick={() => setAll((a) => !a)}>{all ? t("showLess") : t("showAll", { n: r.rows.length })}</Button> : null}
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm tabular-nums" data-testid="loan-table">
          <thead>
            <tr className="text-muted">{headers.map((h) => <th key={h} className="py-1 text-end font-semibold first:text-start">{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.n} className="border-t border-border">
                <td className="py-1">{row.n}</td>
                <td className="text-end">{fmt(row.payment)}</td>
                <td className="text-end">{fmt(row.principal)}</td>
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
