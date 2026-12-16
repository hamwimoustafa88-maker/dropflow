"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Fuel cost of a trip from distance, consumption (L/100 km, km/L or mpg) and fuel price, split between passengers.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { fuelCost, type Consumption } from "./calc";
import { NumberField, Results, SelectField, useFormat } from "./kit";

export default function FuelCost() {
  const t = useTranslations("utilities.fuel-cost");
  const fmt = useFormat();
  const [km, setKm] = useState(100);
  const [miles, setMiles] = useState(false);
  const [value, setValue] = useState(8);
  const [unit, setUnit] = useState<Consumption>("l100");
  const [price, setPrice] = useState(1.2);
  const [people, setPeople] = useState(1);
  const [round, setRound] = useState(false);
  const r = fuelCost(miles ? km * 1.609344 : km, value, unit, price, Math.max(1, Math.round(people)), round);
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-3">
        <NumberField label={miles ? t("distanceMi") : t("distanceKm")} value={km} min={0} onChange={setKm} testId="fuel-distance" />
        <NumberField label={t("consumption")} value={value} min={0.1} onChange={setValue} testId="fuel-consumption" />
        <SelectField label={t("unit")} value={unit} onChange={setUnit} options={(["l100", "kml", "mpg-us", "mpg-uk"] as const).map((u) => [u, t(`units.${u}`)] as const)} />
        <NumberField label={t("price")} value={price} min={0} onChange={setPrice} hint={t("priceHint")} testId="fuel-price" />
        <NumberField label={t("people")} value={people} min={1} step={1} onChange={setPeople} />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={miles} onChange={(e) => setMiles(e.target.checked)} />
          {t("inMiles")}
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={round} onChange={(e) => setRound(e.target.checked)} />
          {t("roundTrip")}
        </label>
      </div>
      <Results rows={[[t("cost"), fmt(r.cost), "cost"], [t("litres"), fmt(r.litres, 2), "litres"], [t("each"), fmt(r.each), "each"]]} />
    </ToolPanel>
  );
}
