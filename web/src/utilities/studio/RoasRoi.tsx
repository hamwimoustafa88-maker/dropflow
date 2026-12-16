"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Advertising returns: ROAS, ROI, ROI on gross profit and the break-even ROAS for your margin.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { adReturns } from "./business";
import { NumberField, Results, useFormat } from "./kit";

export default function RoasRoi() {
  const t = useTranslations("utilities.roas-roi-calculator");
  const fmt = useFormat();
  const [spend, setSpend] = useState(1000);
  const [revenue, setRevenue] = useState(4000);
  const [other, setOther] = useState(0);
  const [gm, setGm] = useState(40);
  const r = adReturns(spend, revenue, other, gm);
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label={t("spend")} value={spend} min={0} onChange={setSpend} testId="roas-spend" />
        <NumberField label={t("revenue")} value={revenue} min={0} onChange={setRevenue} testId="roas-revenue" />
        <NumberField label={t("other")} value={other} min={0} onChange={setOther} hint={t("otherHint")} />
        <NumberField label={t("grossMargin")} value={gm} min={0} max={100} onChange={setGm} suffix="%" hint={t("grossMarginHint")} />
      </div>
      <Results
        rows={[
          ["ROAS", `${fmt(r.roas)}×`, "roas"],
          [t("roi"), `${fmt(r.roi)}%`, "roi"],
          [t("profitRoi"), `${fmt(r.profitRoi)}%`, "profit-roi"],
          [t("breakEvenRoas"), `${fmt(r.breakEvenRoas)}×`, "be-roas"],
        ]}
      />
      <p className="mt-3 text-xs text-muted">{t("explain")}</p>
    </ToolPanel>
  );
}
