"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// A time-zone chooser: built-in cities first (Arabic or English names), then every IANA zone the browser knows.
import { useLocale } from "next-intl";
import { useMemo } from "react";
import { Field } from "../ui";
import { CITIES, cityName } from "./cities";
import { allZones } from "./tz";

export function ZonePicker({ label, value, onChange, testId }: { label: string; value: string; onChange: (zone: string) => void; testId?: string }) {
  const locale = useLocale();
  const zones = useMemo(() => allZones(), []);
  const cities = useMemo(() => [...CITIES].sort((a, b) => cityName(a, locale).localeCompare(cityName(b, locale), locale)), [locale]);
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="tool-input" data-testid={testId}>
        <optgroup label="★">
          {cities.map((c) => (
            <option key={c.id} value={c.zone + "#" + c.id}>
              {cityName(c, locale)}
            </option>
          ))}
        </optgroup>
        <optgroup label="IANA">
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, " ")}
            </option>
          ))}
        </optgroup>
      </select>
    </Field>
  );
}

/** Values from ZonePicker carry the city ("Asia/Beirut#saida"); the zone is the part before "#". */
export const zoneOf = (v: string) => v.split("#")[0];
