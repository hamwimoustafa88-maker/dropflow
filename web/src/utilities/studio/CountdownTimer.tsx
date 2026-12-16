"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Countdown timer that rings at the end (Web Audio beep), with quick presets. Keeps time from the clock, not from ticks.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ToolPanel } from "../ui";
import { clock } from "./audio";
import { Button, NumberField } from "./kit";
import { beep } from "./useNow";
import { useAudio } from "./useAudio";

export default function CountdownTimer() {
  const t = useTranslations("utilities.countdown-timer");
  const [h, setH] = useState(0), [m, setM] = useState(5), [s, setS] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const end = useRef(0);
  const { context } = useAudio();
  const total = Math.max(0, (h || 0) * 3600 + (m || 0) * 60 + (s || 0)) * 1000;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const rest = end.current - Date.now();
      if (rest <= 0) {
        setLeft(0);
        setRunning(false);
        setDone(true);
        beep(context(), 4);
      } else setLeft(rest);
    }, 200);
    return () => clearInterval(id);
  }, [running, context]);
  const start = () => {
    const ms = left && left > 0 ? left : total;
    if (!ms) return;
    context(); // unlock sound on this click
    end.current = Date.now() + ms;
    setLeft(ms);
    setDone(false);
    setRunning(true);
  };
  const shown = left ?? total;
  return (
    <ToolPanel>
      <div className="grid max-w-md grid-cols-3 gap-3">
        <NumberField label={t("hours")} value={h} min={0} max={99} onChange={setH} testId="countdown-h" />
        <NumberField label={t("minutes")} value={m} min={0} max={59} onChange={setM} testId="countdown-m" />
        <NumberField label={t("seconds")} value={s} min={0} max={59} onChange={setS} testId="countdown-s" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[1, 3, 5, 10, 15, 25, 30, 60].map((x) => (
          <button key={x} type="button" className="min-h-11 rounded-full border border-border px-3 text-sm hover:border-primary" onClick={() => (setH(Math.floor(x / 60)), setM(x % 60), setS(0), setLeft(null), setRunning(false))}>
            {t("min", { n: x })}
          </button>
        ))}
      </div>
      <p className={`mt-6 text-center text-6xl font-bold tabular-nums ${done ? "text-warn" : ""}`} dir="ltr" data-testid="countdown-time" role="timer">
        {clock(Math.ceil(shown / 1000))}
      </p>
      {done ? <p className="mt-2 text-center font-semibold text-warn" role="alert">{t("done")}</p> : null}
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        {running ? (
          <Button primary onClick={() => setRunning(false)} testId="countdown-pause">{t("pause")}</Button>
        ) : (
          <Button primary onClick={start} disabled={!total && !left} testId="countdown-start">{left && left > 0 ? t("resume") : t("start")}</Button>
        )}
        <Button onClick={() => (setRunning(false), setLeft(null), setDone(false))} testId="countdown-reset">{t("reset")}</Button>
      </div>
    </ToolPanel>
  );
}
