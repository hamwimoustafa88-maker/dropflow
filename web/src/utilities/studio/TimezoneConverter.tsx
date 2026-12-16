"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Time-zone converter and meeting planner: a time in one place shown everywhere, and the hours when everyone is at work.
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { cityById, cityName } from "./cities";
import { formatYmd, parseYmd, today } from "./dates";
import { Button, NumberField, TextField } from "./kit";
import { dateText, offsetLabel, offsetMinutes, overlapHours, timeText, zonedToInstant } from "./tz";
import { ZonePicker, zoneOf } from "./ZonePicker";

export default function TimezoneConverter() {
  const t = useTranslations("utilities.timezone-converter");
  const locale = useLocale();
  const [from, setFrom] = useState("Asia/Beirut#beirut");
  const [date, setDate] = useState(() => formatYmd(today()));
  const [time, setTime] = useState("10:00");
  const [others, setOthers] = useState(["Asia/Dubai#dubai", "Europe/London#london", "America/New_York#new-york"]);
  const [pick, setPick] = useState("Asia/Riyadh#riyadh");
  const [start, setStart] = useState(9);
  const [end, setEnd] = useState(17);
  const d = parseYmd(date);
  const [hh, mm] = time.split(":").map(Number);
  const ok = d && Number.isFinite(hh) && Number.isFinite(mm);
  const instant = ok ? zonedToInstant(zoneOf(from), d.y, d.m, d.d, hh, mm) : NaN;
  const name = (v: string) => {
    const [zone, id] = v.split("#");
    const c = id ? cityById(id) : undefined;
    return c ? cityName(c, locale) : zone.split("/").pop()!.replace(/_/g, " ");
  };
  const all = [from, ...others];
  const plan = ok ? overlapHours(all.map(zoneOf), zoneOf(from), d.y, d.m, d.d, start, end) : null;
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-3">
        <ZonePicker label={t("from")} value={from} onChange={setFrom} testId="tz-from" />
        <TextField label={t("date")} type="date" value={date} onChange={setDate} testId="tz-date" />
        <TextField label={t("time")} type="time" value={time} onChange={setTime} testId="tz-time" />
      </div>
      {ok ? (
        <ul className="mt-5 grid gap-2" data-testid="tz-results">
          {others.map((v, i) => (
            <li key={v + i} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3" data-testid="tz-row">
              <span className="font-semibold">{name(v)}</span>
              <span className="text-2xl font-bold tabular-nums" dir="ltr" data-key={zoneOf(v)}>{timeText(instant, zoneOf(v), locale)}</span>
              <span className="text-xs text-muted">
                {dateText(instant, zoneOf(v), locale)} · <span dir="ltr">{offsetLabel(offsetMinutes(zoneOf(v), instant))}</span>
              </span>
              <button type="button" className="text-xs font-semibold text-primary" onClick={() => setOthers(others.filter((_, j) => j !== i))}>{t("remove")}</button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <ZonePicker label={t("add")} value={pick} onChange={setPick} />
        <Button onClick={() => setOthers([...others, pick].slice(0, 12))} testId="tz-add">{t("addButton")}</Button>
      </div>
      <h2 className="mt-8 text-sm font-bold">{t("planner")}</h2>
      <div className="mt-2 grid max-w-md grid-cols-2 gap-3">
        <NumberField label={t("workStart")} value={start} min={0} max={23} onChange={setStart} suffix={t("h")} />
        <NumberField label={t("workEnd")} value={end} min={1} max={24} onChange={setEnd} suffix={t("h")} />
      </div>
      {plan ? (
        <>
          <p className="mt-3 text-sm font-semibold" data-testid="tz-common">
            {plan.common.length ? t("common", { hours: plan.common.map((h) => `${String(h).padStart(2, "0")}:00`).join(locale === "ar" ? "، " : ", ") }) : t("noCommon")}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="text-xs tabular-nums">
              <thead>
                <tr>{all.map((v, i) => <th key={v + i} className="px-2 py-1 text-start font-semibold">{name(v)}</th>)}</tr>
              </thead>
              <tbody>
                {plan.rows.map((r) => (
                  <tr key={r.refHour} className={r.allWorking ? "bg-primary-soft font-bold" : ""}>
                    {r.local.map((h, i) => (
                      <td key={i} className="px-2 py-0.5" dir="ltr">{String(h).padStart(2, "0")}:00</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </ToolPanel>
  );
}
