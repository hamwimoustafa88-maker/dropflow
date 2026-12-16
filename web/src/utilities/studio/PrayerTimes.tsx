"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Prayer times computed in this page (see prayer.ts) for a built-in city or your own coordinates, with the convention of
// your choice. Your location is read only if you press the button, and it never leaves the page.
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { CITIES, cityById, cityName } from "./cities";
import { formatYmd, gregorianToHijri, longDate, parseYmd, today } from "./dates";
import { Button, NumberField, SelectField, TextField, useFormat } from "./kit";
import { hhmm, METHODS, methodById, PRAYER_NAMES, prayerHours, qibla, type HighLatRule } from "./prayer";
import { offsetMinutes, wallClock, zonedToInstant } from "./tz";
import { useNow } from "./useNow";
import { ZonePicker, zoneOf } from "./ZonePicker";

export default function PrayerTimes() {
  const t = useTranslations("utilities.prayer-times");
  const locale = useLocale();
  const fmt = useFormat();
  const [cityId, setCityId] = useState("beirut");
  const [lat, setLat] = useState(33.8938);
  const [lon, setLon] = useState(35.5018);
  const [zone, setZone] = useState("Asia/Beirut");
  const [method, setMethod] = useState("mwl");
  const [asr, setAsr] = useState<"1" | "2">("1");
  const [highLat, setHighLat] = useState<HighLatRule>("angle");
  const [date, setDate] = useState(() => formatYmd(today()));
  const [geoMsg, setGeoMsg] = useState("");
  const now = useNow(30_000);

  const chooseCity = (id: string) => {
    setCityId(id);
    const c = cityById(id);
    if (c) {
      setLat(c.lat);
      setLon(c.lon);
      setZone(c.zone);
      if (c.method) setMethod(c.method);
    }
  };
  const locate = () => {
    if (!navigator.geolocation) return setGeoMsg(t("geoUnsupported"));
    setGeoMsg(t("geoWaiting"));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setCityId("custom");
        setLat(Math.round(p.coords.latitude * 10000) / 10000);
        setLon(Math.round(p.coords.longitude * 10000) / 10000);
        setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
        setGeoMsg(t("geoDone"));
      },
      () => setGeoMsg(t("geoDenied")),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  };

  const d = parseYmd(date);
  const valid = d && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const tz = valid ? offsetMinutes(zone, zonedToInstant(zone, d.y, d.m, d.d, 12, 0)) / 60 : 0;
  const ramadan = valid ? gregorianToHijri(d).m === 9 : false;
  const times = valid ? prayerHours({ y: d.y, m: d.m, d: d.d, lat, lon, tz, method: methodById(method), asr: Number(asr) as 1 | 2, highLat, ramadan }) : null;
  // next prayer when the date shown is today in that place
  let next: { name: string; minutes: number } | null = null;
  if (times && now !== null) {
    const w = wallClock(zone, now);
    if (formatYmd({ y: w.y, m: w.m, d: w.d }) === date) {
      const cur = w.h * 60 + w.min;
      for (const k of ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] as const) {
        const [hh, mm] = hhmm(times[k]).split(":").map(Number);
        if (hh * 60 + mm > cur) {
          next = { name: k, minutes: hh * 60 + mm - cur };
          break;
        }
      }
    }
  }
  const cities = [...CITIES].sort((a, b) => cityName(a, locale).localeCompare(cityName(b, locale), locale));

  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label={t("city")} value={cityId} onChange={chooseCity} options={[...cities.map((c) => [c.id, cityName(c, locale)] as const), ["custom", t("custom")] as const]} testId="prayer-city" />
        <TextField label={t("date")} type="date" value={date} onChange={setDate} testId="prayer-date" />
        <div className="flex items-end">
          <Button onClick={locate} testId="prayer-locate">{t("locate")}</Button>
        </div>
      </div>
      {geoMsg ? <p className="mt-2 text-xs text-muted" role="status">{geoMsg}</p> : null}
      <p className="mt-1 text-xs text-muted">{t("geoPrivacy")}</p>
      {cityId === "custom" ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <NumberField label={t("lat")} value={lat} min={-90} max={90} onChange={setLat} testId="prayer-lat" />
          <NumberField label={t("lon")} value={lon} min={-180} max={180} onChange={setLon} testId="prayer-lon" />
          <ZonePicker label={t("zone")} value={zone} onChange={(v) => setZone(zoneOf(v))} testId="prayer-zone" />
        </div>
      ) : null}
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <SelectField label={t("method")} value={method} onChange={setMethod} options={METHODS.map((m) => [m.id, t(`methods.${m.id}`)] as const)} testId="prayer-method" />
        <SelectField label={t("asr")} value={asr} onChange={setAsr} options={[["1", t("asrStandard")], ["2", t("asrHanafi")]]} testId="prayer-asr" />
        <SelectField label={t("highLat")} value={highLat} onChange={setHighLat} options={(["angle", "middle", "seventh", "none"] as const).map((h) => [h, t(`highLats.${h}`)] as const)} />
      </div>
      {times && d ? (
        <>
          <p className="mt-6 text-sm text-muted">
            {longDate(d, locale, "gregory")} · {longDate(d, locale, "islamic-umalqura")}
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="prayer-times">
            {PRAYER_NAMES.map((k) => (
              <li key={k} className={`rounded-2xl border bg-surface px-4 py-3 ${next?.name === k ? "border-2 border-primary" : "border-border"}`}>
                <p className="text-xs font-semibold text-muted">{t(`names.${k}`)}</p>
                <p className="text-2xl font-bold tabular-nums" dir="ltr" data-key={k}>{hhmm(times[k])}</p>
              </li>
            ))}
          </ul>
          {next ? <p className="mt-3 text-sm font-semibold" data-testid="prayer-next">{t("next", { name: t(`names.${next.name}`), h: Math.floor(next.minutes / 60), m: next.minutes % 60 })}</p> : null}
          <p className="mt-3 text-sm">{t("qibla", { deg: fmt(qibla(lat, lon), 1) })}</p>
          {ramadan && method === "umm-al-qura" ? <p className="mt-1 text-xs text-muted">{t("ramadanNote")}</p> : null}
        </>
      ) : (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn">{t("invalid")}</p>
      )}
      <p className="mt-4 text-xs text-muted">{t("disclaimer")}</p>
    </ToolPanel>
  );
}
