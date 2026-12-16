"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Metronome scheduled on the Web Audio clock (a short look-ahead loop), so beats stay steady even when the page is busy.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ToolPanel } from "../ui";
import { beatTimes } from "./audio";
import { Button, NumberField, SelectField } from "./kit";
import { useAudio } from "./useAudio";

export default function Metronome() {
  const t = useTranslations("utilities.metronome");
  const [bpm, setBpm] = useState(100);
  const [beats, setBeats] = useState("4");
  const [running, setRunning] = useState(false);
  const [current, setCurrent] = useState(-1);
  const { context } = useAudio();
  const taps = useRef<number[]>([]);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!running) return;
    const ctx = context();
    const start = ctx.currentTime + 0.1;
    let scheduledUntil = start;
    const per = Number(beats);
    const tempo = Math.min(300, Math.max(20, bpm || 20));
    const tick = () => {
      const until = ctx.currentTime + 0.25;
      for (const b of beatTimes(tempo, start, scheduledUntil, until, per)) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = b.accent ? 1600 : 1000;
        gain.gain.setValueAtTime(0.0001, b.time);
        gain.gain.exponentialRampToValueAtTime(0.6, b.time + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, b.time + 0.06);
        osc.connect(gain).connect(ctx.destination);
        osc.start(b.time);
        osc.stop(b.time + 0.07);
        const delay = Math.max(0, (b.time - ctx.currentTime) * 1000);
        setTimeout(() => setCurrent(b.beat), delay);
      }
      scheduledUntil = until;
    };
    tick();
    timer.current = window.setInterval(tick, 50);
    return () => {
      if (timer.current) clearInterval(timer.current);
      setCurrent(-1);
    };
  }, [running, bpm, beats, context]);

  const tap = () => {
    const now = performance.now();
    taps.current = [...taps.current.filter((x) => now - x < 3000), now].slice(-6);
    if (taps.current.length >= 2) {
      const gaps = taps.current.slice(1).map((x, i) => x - taps.current[i]);
      setBpm(Math.round(60000 / (gaps.reduce((a, b) => a + b) / gaps.length)));
    }
  };

  return (
    <ToolPanel>
      <div className="flex flex-wrap items-end gap-4">
        <NumberField label={t("bpm")} value={bpm} min={20} max={300} onChange={setBpm} className="w-28" testId="metronome-bpm" />
        <SelectField label={t("beats")} value={beats} onChange={setBeats} options={["2", "3", "4", "6", "7"].map((b) => [b, b] as const)} />
        <label className="flex min-w-56 flex-1 flex-col gap-1.5 text-sm">
          <span className="font-semibold">{t("tempo")}</span>
          <input type="range" min={20} max={300} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} className="accent-primary" />
        </label>
      </div>
      <div className="mt-6 flex justify-center gap-3" dir="ltr" aria-hidden="true">
        {Array.from({ length: Number(beats) }, (_, i) => (
          <span key={i} className={`h-6 w-6 rounded-full border-2 border-primary ${current === i ? "bg-primary" : ""}`} />
        ))}
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button primary onClick={() => setRunning((r) => !r)} testId="metronome-toggle">
          {running ? t("stop") : t("start")}
        </Button>
        <Button onClick={tap} testId="metronome-tap">
          {t("tap")}
        </Button>
      </div>
    </ToolPanel>
  );
}
