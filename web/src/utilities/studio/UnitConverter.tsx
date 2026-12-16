"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Units of length, area (incl. dunam and feddan), volume, mass, temperature, speed, data, time, pressure and energy.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { Button, NumberField, SelectField } from "./kit";
import { convertUnit, tidyNumber, UNIT_CATEGORIES, unitsOf, type UnitCategory } from "./units";

const DEFAULTS: Record<UnitCategory, [string, string]> = {
  length: ["m", "ft"], area: ["dunam", "m2"], volume: ["l", "gal-us"], mass: ["kg", "lb"], temperature: ["C", "F"],
  speed: ["km/h", "mph"], data: ["GB", "GiB"], time: ["h", "min"], pressure: ["bar", "psi"], energy: ["kWh", "kJ"],
};
const key = (u: string) => u.replace("/", "_");

export default function UnitConverter() {
  const t = useTranslations("utilities.unit-converter");
  const [cat, setCat] = useState<UnitCategory>("length");
  const [from, setFrom] = useState("m");
  const [to, setTo] = useState("ft");
  const [value, setValue] = useState(1);
  const units = unitsOf(cat);
  const result = tidyNumber(convertUnit(cat, value, from, to));
  const opts = units.map((u) => [u, t(`units.${key(u)}`)] as const);
  return (
    <ToolPanel>
      <SelectField
        label={t("category")}
        value={cat}
        onChange={(c) => {
          setCat(c);
          setFrom(DEFAULTS[c][0]);
          setTo(DEFAULTS[c][1]);
        }}
        options={UNIT_CATEGORIES.map((c) => [c, t(`categories.${c}`)] as const)}
        testId="unit-category"
      />
      <div className="mt-4 grid items-end gap-4 sm:grid-cols-[1fr_auto_1fr]">
        <div className="grid gap-2">
          <NumberField label={t("value")} value={value} onChange={setValue} testId="unit-value" />
          <SelectField label={t("from")} value={from} onChange={setFrom} options={opts} testId="unit-from" />
        </div>
        <Button onClick={() => (setFrom(to), setTo(from))} testId="unit-swap">
          ⇄ {t("swap")}
        </Button>
        <div className="grid gap-2">
          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">{t("result")}</span>
            <output dir="ltr" className="tool-input flex items-center font-mono text-lg font-bold" data-testid="unit-result">
              {result}
            </output>
          </div>
          <SelectField label={t("to")} value={to} onChange={setTo} options={opts} testId="unit-to" />
        </div>
      </div>
      <div className="mt-3">
        <CopyButton text={result} />
      </div>
      {cat === "area" ? <p className="mt-4 text-xs text-muted">{t("areaNote")}</p> : null}
      {cat === "mass" ? <p className="mt-4 text-xs text-muted">{t("massNote")}</p> : null}
      {cat === "data" ? <p className="mt-4 text-xs text-muted">{t("dataNote")}</p> : null}
    </ToolPanel>
  );
}
