"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Pomodoro: work and break periods (long break every few rounds), a beep at each change, rounds counted.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ToolPanel } from "../ui";
import { clock } from "./audio";
import { Button, NumberField } from "./kit";
import { beep } from "./useNow";
import { useAudio } from "./useAudio";

type Phase = "work" | "short" | "long";

/** What comes after a phase: a long break after every `every` work rounds. */
export function nextPhase(phase: Phase, completedWork: number, every: number): Phase {
  if (phase !== "work") return "work";
  return completedWork > 0 && completedWork % every === 0 ? "long" : "short";
}

export default function PomodoroTimer() {
  const t = useTranslations("utilities.pomodoro-timer");
  const [work, setWork] = useState(25), [short, setShort] = useState(5), [long, setLong] = useState(15), [every, setEvery] = useState(4);
  const [phase, setPhase] = useState<Phase>("work");
  const [rounds, setRounds] = useState(0);
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const end = useRef(0);
  const { context } = useAudio();
  const len = (p: Phase) => Math.max(1, p === "work" ? work : p === "short" ? short : long) * 60_000;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const rest = end.current - Date.now();
      if (rest > 0) return setLeft(rest);
      beep(context(), 2);
      const doneWork = phase === "work" ? rounds + 1 : rounds;
      if (phase === "work") setRounds(doneWork);
      const next = nextPhase(phase, doneWork, Math.max(1, every));
      setPhase(next);
      end.current = Date.now() + len(next);
      setLeft(len(next));
    }, 250);
    return () => clearInterval(id);
  });
  const start = () => {
    context();
    const ms = left ?? len(phase);
    end.current = Date.now() + ms;
    setLeft(ms);
    setRunning(true);
  };
  return (
    <ToolPanel>
      <p className="text-center text-sm font-bold uppercase tracking-wide text-primary" data-testid="pomodoro-phase">{t(`phases.${phase}`)}</p>
      <p className="mt-2 text-center text-6xl font-bold tabular-nums" dir="ltr" role="timer" data-testid="pomodoro-time">{clock(Math.ceil((left ?? len(phase)) / 1000))}</p>
      <p className="mt-2 text-center text-sm text-muted">{t("rounds", { n: rounds })}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        {running ? <Button primary onClick={() => setRunning(false)}>{t("pause")}</Button> : <Button primary onClick={start} testId="pomodoro-start">{t("start")}</Button>}
        <Button onClick={() => { const n = nextPhase(phase, phase === "work" ? rounds + 1 : rounds, every); if (phase === "work") setRounds(rounds + 1); setPhase(n); setLeft(len(n)); end.current = Date.now() + len(n); }}>{t("skip")}</Button>
        <Button onClick={() => (setRunning(false), setPhase("work"), setRounds(0), setLeft(null))}>{t("reset")}</Button>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumberField label={t("work")} value={work} min={1} max={180} onChange={setWork} suffix={t("m")} />
        <NumberField label={t("short")} value={short} min={1} max={60} onChange={setShort} suffix={t("m")} />
        <NumberField label={t("long")} value={long} min={1} max={120} onChange={setLong} suffix={t("m")} />
        <NumberField label={t("every")} value={every} min={1} max={12} onChange={setEvery} />
      </div>
    </ToolPanel>
  );
}
