"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// World clock: the time now in several places, with the date, offset and difference from here. The list is kept in this browser.
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { cityById, cityName } from "./cities";
import { Button, useStored } from "./kit";
import { dateText, dayShift, offsetLabel, offsetMinutes, timeText } from "./tz";
import { useNow } from "./useNow";
import { ZonePicker, zoneOf } from "./ZonePicker";

export default function WorldClock() {
  const t = useTranslations("utilities.world-clock");
  const locale = useLocale();
  const now = useNow(1000);
  const [list, setList, reset] = useStored<string[]>("dropflow.tools.world-clock", ["Asia/Beirut#beirut", "Asia/Dubai#dubai", "Asia/Riyadh#riyadh", "Europe/London#london", "America/New_York#new-york"]);
  const [pick, setPick] = useState("Africa/Cairo#cairo");
  const here = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const name = (v: string) => {
    const [zone, id] = v.split("#");
    const c = id ? cityById(id) : undefined;
    return c ? cityName(c, locale) : zone.split("/").pop()!.replace(/_/g, " ");
  };
  return (
    <ToolPanel>
      {now === null ? (
        <div className="h-40 animate-pulse rounded-2xl bg-surface-2" aria-busy="true" />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" data-testid="clock-list">
          <li className="rounded-2xl border-2 border-primary bg-surface p-4">
            <p className="text-sm font-semibold">{t("here")}</p>
            <p className="text-4xl font-bold tabular-nums" dir="ltr">{timeText(now, here, locale, true)}</p>
            <p className="text-xs text-muted">{dateText(now, here, locale)} · <span dir="ltr">{offsetLabel(offsetMinutes(here, now))}</span></p>
          </li>
          {list.map((v, i) => {
            const zone = zoneOf(v);
            const diff = (offsetMinutes(zone, now) - offsetMinutes(here, now)) / 60;
            const shift = dayShift(now, zone, here);
            return (
              <li key={v + i} className="rounded-2xl border border-border bg-surface p-4" data-testid="clock-item">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold">{name(v)}</p>
                  <button type="button" className="text-xs font-semibold text-primary" onClick={() => setList(list.filter((_, j) => j !== i))} aria-label={t("removeOne", { name: name(v) })}>
                    {t("remove")}
                  </button>
                </div>
                <p className="text-4xl font-bold tabular-nums" dir="ltr">{timeText(now, zone, locale, true)}</p>
                <p className="text-xs text-muted">
                  {dateText(now, zone, locale)} · <span dir="ltr">{offsetLabel(offsetMinutes(zone, now))}</span> ·{" "}
                  {diff === 0 ? t("same") : t("diff", { h: (diff > 0 ? "+" : "") + diff })}
                  {shift ? ` · ${shift > 0 ? t("tomorrow") : t("yesterday")}` : ""}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap items-end gap-3">
        <ZonePicker label={t("add")} value={pick} onChange={setPick} testId="clock-pick" />
        <Button primary onClick={() => setList([...list, pick].slice(0, 24))} testId="clock-add">
          {t("addButton")}
        </Button>
        <Button onClick={reset}>{t("reset")}</Button>
      </div>
    </ToolPanel>
  );
}
