"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Discount (price after a % off) and markup (selling price from cost + %), with the margin that markup gives.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { discount, markup } from "./business";
import { NumberField, Results, Segmented, useFormat } from "./kit";

export default function DiscountMarkup() {
  const t = useTranslations("utilities.discount-markup");
  const fmt = useFormat();
  const [mode, setMode] = useState<"discount" | "markup">("discount");
  const [amount, setAmount] = useState(80);
  const [pct, setPct] = useState(25);
  const d = discount(amount, pct);
  const m = markup(amount, pct);
  return (
    <ToolPanel>
      <Segmented label={t("mode")} value={mode} onChange={setMode} options={[["discount", t("discount")], ["markup", t("markup")]]} testId="dm-mode" />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <NumberField label={mode === "discount" ? t("price") : t("cost")} value={amount} min={0} onChange={setAmount} testId="dm-amount" />
        <NumberField label={mode === "discount" ? t("off") : t("markupPct")} value={pct} min={0} onChange={setPct} suffix="%" testId="dm-pct" />
      </div>
      <Results
        rows={
          mode === "discount"
            ? [[t("final"), fmt(d.final), "final"], [t("saved"), fmt(d.saved), "saved"]]
            : [[t("sellPrice"), fmt(m.price), "price"], [t("profit"), fmt(m.profit), "profit"], [t("margin"), `${fmt(m.margin)}%`, "margin"]]
        }
      />
    </ToolPanel>
  );
}
