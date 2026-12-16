"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// VAT / sales tax: add it to a net price or take it out of a price that includes it.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { vat } from "./business";
import { NumberField, Results, Segmented, useFormat } from "./kit";

const RATES = [5, 11, 14, 15, 16, 18, 20];

export default function VatCalculator() {
  const t = useTranslations("utilities.vat-calculator");
  const fmt = useFormat();
  const [amount, setAmount] = useState(100);
  const [rate, setRate] = useState(11);
  const [mode, setMode] = useState<"add" | "remove">("add");
  const r = vat(amount, rate, mode);
  return (
    <ToolPanel>
      <Segmented label={t("mode")} value={mode} onChange={setMode} options={[["add", t("add")], ["remove", t("remove")]]} testId="vat-mode" />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <NumberField label={mode === "add" ? t("net") : t("gross")} value={amount} min={0} onChange={setAmount} testId="vat-amount" />
        <NumberField label={t("rate")} value={rate} min={0} max={100} onChange={setRate} suffix="%" testId="vat-rate" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {RATES.map((x) => (
          <button key={x} type="button" onClick={() => setRate(x)} className="min-h-11 rounded-full border border-border px-3 text-sm hover:border-primary">
            {x}%
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">{t("ratesHint")}</p>
      <Results rows={[[t("net"), fmt(r.net), "net"], [t("tax"), fmt(r.tax), "tax"], [t("gross"), fmt(r.gross), "gross"]]} />
    </ToolPanel>
  );
}
