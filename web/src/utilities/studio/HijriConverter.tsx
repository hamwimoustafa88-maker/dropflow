"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Hijri <-> Gregorian with the Umm al-Qura calendar (Saudi Arabia's official calendar) as built into the browser (Intl).
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { formatYmd, gregorianToHijri, hijriMonthLength, hijriMonthNames, hijriToGregorian, longDate, parseYmd, today, UMM_AL_QURA_RANGE } from "./dates";
import { NumberField, Results, SelectField, TextField } from "./kit";

export default function HijriConverter() {
  const t = useTranslations("utilities.hijri-converter");
  const locale = useLocale();
  const [g, setG] = useState(() => formatYmd(today()));
  const G = parseYmd(g);
  const [h, setH] = useState(() => gregorianToHijri(today()));
  const months = hijriMonthNames(locale);
  const fromH = hijriToGregorian(h);
  const outOfRange = (y: number) => y < UMM_AL_QURA_RANGE.from || y > UMM_AL_QURA_RANGE.to;
  const hText = G ? longDate(G, locale, "islamic-umalqura") : "";
  return (
    <ToolPanel>
      <p className="text-sm text-muted">{t("about")}</p>
      <h2 className="mt-5 text-sm font-bold">{t("toHijri")}</h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-3">
        <TextField label={t("gregorian")} type="date" value={g} onChange={setG} testId="hijri-gregorian" />
      </div>
      {G ? (
        <>
          <Results rows={[[t("hijriDate"), hText, "hijri"], [t("numeric"), (() => { const x = gregorianToHijri(G); return `${x.d}/${x.m}/${x.y}`; })(), "hijri-numeric"]]} testId="hijri-result" />
          <div className="mt-2"><CopyButton text={hText} /></div>
          {outOfRange(gregorianToHijri(G).y) ? <p className="mt-2 text-xs font-semibold text-warn">{t("range")}</p> : null}
        </>
      ) : null}
      <h2 className="mt-8 text-sm font-bold">{t("toGregorian")}</h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-3">
        <NumberField label={t("day")} value={h.d} min={1} max={30} onChange={(d) => setH({ ...h, d: Math.round(d) })} testId="hijri-day" />
        <SelectField label={t("month")} value={String(h.m)} onChange={(m) => setH({ ...h, m: Number(m) })} options={months.map((name, i) => [String(i + 1), `${i + 1} — ${name}`] as const)} testId="hijri-month" />
        <NumberField label={t("year")} value={h.y} min={1} max={2000} onChange={(y) => setH({ ...h, y: Math.round(y) })} testId="hijri-year" />
      </div>
      {fromH ? (
        <Results rows={[[t("gregorianDate"), longDate(fromH, locale, "gregory"), "gregorian"], [t("iso"), formatYmd(fromH), "iso"]]} testId="hijri-back" />
      ) : (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn" data-testid="hijri-invalid">
          {h.m >= 1 && h.m <= 12 && h.y > 0 ? t("noDay", { n: hijriMonthLength(h.y, h.m) }) : t("invalid")}
        </p>
      )}
      {outOfRange(h.y) ? <p className="mt-2 text-xs font-semibold text-warn">{t("range")}</p> : null}
      <p className="mt-4 text-xs text-muted">{t("sighting")}</p>
    </ToolPanel>
  );
}
