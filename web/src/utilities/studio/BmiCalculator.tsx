"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Body mass index for adults (WHO classes), metric or imperial, with the healthy weight range for the height.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { bmi, inToCm, lbToKg } from "./calc";
import { NumberField, Results, Segmented, useFormat } from "./kit";

export default function BmiCalculator() {
  const t = useTranslations("utilities.bmi-calculator");
  const fmt = useFormat();
  const [unit, setUnit] = useState<"metric" | "imperial">("metric");
  const [kg, setKg] = useState(70), [cm, setCm] = useState(175);
  const [lb, setLb] = useState(154), [ft, setFt] = useState(5), [inch, setInch] = useState(9);
  const w = unit === "metric" ? kg : lbToKg(lb);
  const h = unit === "metric" ? cm : inToCm(ft * 12 + inch);
  const ok = w > 0 && h > 50;
  const r = bmi(w, h);
  const range = (x: number) => (unit === "metric" ? `${fmt(x, 1)} ${t("kg")}` : `${fmt(x / 0.45359237, 1)} ${t("lb")}`);
  return (
    <ToolPanel>
      <Segmented label={t("units")} value={unit} onChange={setUnit} options={[["metric", t("metric")], ["imperial", t("imperial")]]} />
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {unit === "metric" ? (
          <>
            <NumberField label={t("weight")} value={kg} min={1} onChange={setKg} suffix={t("kg")} testId="bmi-kg" />
            <NumberField label={t("height")} value={cm} min={50} onChange={setCm} suffix={t("cm")} testId="bmi-cm" />
          </>
        ) : (
          <>
            <NumberField label={t("weight")} value={lb} min={1} onChange={setLb} suffix={t("lb")} />
            <NumberField label={t("feet")} value={ft} min={1} onChange={setFt} suffix="ft" />
            <NumberField label={t("inches")} value={inch} min={0} onChange={setInch} suffix="in" />
          </>
        )}
      </div>
      {ok ? (
        <Results rows={[["BMI", fmt(r.bmi, 1), "bmi"], [t("class"), t(`classes.${r.cls}`), "class"], [t("healthy"), `${range(r.healthyMin)} – ${range(r.healthyMax)}`, "range"]]} />
      ) : null}
      <p className="mt-3 text-xs text-muted">{t("note")}</p>
    </ToolPanel>
  );
}
