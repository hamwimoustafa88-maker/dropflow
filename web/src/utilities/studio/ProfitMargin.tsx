"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Profit margin and markup from cost and price, and the price needed for a target margin.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { margin, priceForMargin } from "./business";
import { NumberField, Results, useFormat } from "./kit";

export default function ProfitMargin() {
  const t = useTranslations("utilities.profit-margin");
  const fmt = useFormat();
  const [cost, setCost] = useState(60);
  const [price, setPrice] = useState(100);
  const [target, setTarget] = useState(40);
  const r = margin(cost, price);
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label={t("cost")} value={cost} min={0} onChange={setCost} testId="pm-cost" />
        <NumberField label={t("price")} value={price} min={0} onChange={setPrice} testId="pm-price" />
      </div>
      <Results rows={[[t("profit"), fmt(r.profit), "profit"], [t("margin"), `${fmt(r.margin)}%`, "margin"], [t("markup"), `${fmt(r.markup)}%`, "markup"]]} />
      <p className="mt-3 text-xs text-muted">{t("explain")}</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <NumberField label={t("target")} value={target} min={0} max={99.9} onChange={setTarget} suffix="%" testId="pm-target" />
      </div>
      <Results rows={[[t("priceForTarget"), fmt(priceForMargin(cost, target)), "target-price"]]} testId="pm-target-results" />
    </ToolPanel>
  );
}
