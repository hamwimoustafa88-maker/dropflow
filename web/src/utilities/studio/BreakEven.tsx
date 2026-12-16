"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Break-even point: how many units (and how much revenue) cover the fixed costs.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { breakEven } from "./business";
import { NumberField, Results, useFormat } from "./kit";

export default function BreakEven() {
  const t = useTranslations("utilities.break-even");
  const fmt = useFormat();
  const [fixed, setFixed] = useState(10000);
  const [price, setPrice] = useState(50);
  const [variable, setVariable] = useState(30);
  const r = breakEven(fixed, price, variable);
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-3">
        <NumberField label={t("fixed")} value={fixed} min={0} onChange={setFixed} hint={t("fixedHint")} testId="be-fixed" />
        <NumberField label={t("price")} value={price} min={0} onChange={setPrice} testId="be-price" />
        <NumberField label={t("variable")} value={variable} min={0} onChange={setVariable} hint={t("variableHint")} testId="be-variable" />
      </div>
      {Number.isNaN(r.units) ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn">{t("never")}</p>
      ) : (
        <Results rows={[[t("units"), fmt(r.unitsRounded ?? NaN, 0), "units"], [t("revenue"), fmt(r.revenue), "revenue"], [t("contribution"), fmt(r.contribution), "contribution"], [t("ratio"), `${fmt(r.contributionRatio)}%`, "ratio"]]} />
      )}
    </ToolPanel>
  );
}
