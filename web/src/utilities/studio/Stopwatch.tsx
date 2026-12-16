"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Stopwatch with laps (split and lap times), keyboard friendly; laps can be copied.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { Button } from "./kit";

export function stopwatchText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 10));
  const cs = total % 100, s = Math.floor(total / 100) % 60, m = Math.floor(total / 6000) % 60, h = Math.floor(total / 360000);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${h ? h + ":" : ""}${p(m)}:${p(s)}.${p(cs)}`;
}

export default function Stopwatch() {
  const t = useTranslations("utilities.stopwatch");
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const base = useRef(0);
  useEffect(() => {
    if (!running) return;
    base.current = performance.now() - elapsed;
    let raf = 0;
    const loop = () => {
      setElapsed(performance.now() - base.current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when running changes
  }, [running]);
  const lapText = laps.map((l, i) => `${i + 1}\t${stopwatchText(l - (laps[i - 1] ?? 0))}\t${stopwatchText(l)}`).join("\n");
  return (
    <ToolPanel>
      <p className="text-center text-6xl font-bold tabular-nums" dir="ltr" data-testid="stopwatch-time">{stopwatchText(elapsed)}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Button primary onClick={() => setRunning((r) => !r)} testId="stopwatch-toggle">{running ? t("stop") : elapsed ? t("resume") : t("start")}</Button>
        <Button onClick={() => setLaps((l) => [...l, elapsed])} disabled={!running} testId="stopwatch-lap">{t("lap")}</Button>
        <Button onClick={() => (setRunning(false), setElapsed(0), setLaps([]))} disabled={running || !elapsed} testId="stopwatch-reset">{t("reset")}</Button>
      </div>
      {laps.length ? (
        <>
          <table className="mx-auto mt-6 w-full max-w-md text-sm tabular-nums" data-testid="stopwatch-laps">
            <thead><tr className="text-muted"><th className="text-start">{t("lapN")}</th><th className="text-end">{t("lapTime")}</th><th className="text-end">{t("total")}</th></tr></thead>
            <tbody>
              {laps.map((l, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="py-1">{i + 1}</td>
                  <td className="text-end" dir="ltr">{stopwatchText(l - (laps[i - 1] ?? 0))}</td>
                  <td className="text-end" dir="ltr">{stopwatchText(l)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 text-center"><CopyButton text={lapText} /></div>
        </>
      ) : null}
    </ToolPanel>
  );
}
