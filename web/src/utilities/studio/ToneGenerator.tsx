"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Test tones: sine, square, triangle or sawtooth at any frequency; play it, or save the same samples as a WAV file.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { encodeWav, tone, type Wave } from "./audio";
import { Button, NumberField, Segmented } from "./kit";
import { useAudio } from "./useAudio";

const RATE = 44100;
const NOTES: [string, number][] = [
  ["A4 440", 440],
  ["C4 261.63", 261.63],
  ["1 kHz", 1000],
  ["50 Hz", 50],
  ["10 kHz", 10000],
];

export default function ToneGenerator() {
  const t = useTranslations("utilities.tone-generator");
  const [wave, setWave] = useState<Wave>("sine");
  const [freq, setFreq] = useState(440);
  const [seconds, setSeconds] = useState(2);
  const [volume, setVolume] = useState(50);
  const audio = useAudio();
  const f = Math.min(22000, Math.max(1, freq || 1));
  const s = Math.min(60, Math.max(0.05, seconds || 0.05));
  const samples = () => tone(wave, f, s, RATE, volume / 100);

  return (
    <ToolPanel>
      <Segmented
        label={t("wave")}
        value={wave}
        onChange={setWave}
        options={(["sine", "square", "triangle", "sawtooth"] as const).map((w) => [w, t(`waves.${w}`)] as const)}
        testId="tone-wave"
      />
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <NumberField label={t("frequency")} value={freq} min={1} max={22000} onChange={setFreq} suffix="Hz" testId="tone-frequency" />
        <NumberField label={t("duration")} value={seconds} min={0.05} max={60} onChange={setSeconds} suffix={t("seconds")} testId="tone-duration" />
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-semibold">
            {t("volume")}: <span dir="ltr">{volume}%</span>
          </span>
          <input type="range" min={1} max={100} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="accent-primary" />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {NOTES.map(([label, hz]) => (
          <button key={label} type="button" onClick={() => setFreq(hz)} className="min-h-11 rounded-full border border-border px-3 text-sm hover:border-primary" dir="ltr">
            {label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">{t("warning")}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {audio.playing ? (
          <Button primary onClick={audio.stop} testId="tone-stop">
            {t("stop")}
          </Button>
        ) : (
          <Button primary onClick={() => audio.playSamples(samples(), RATE)} testId="tone-play">
            {t("play")}
          </Button>
        )}
        <Button onClick={() => saveBlob(new Blob([encodeWav([samples()], RATE) as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), `tone-${wave}-${f}hz-${s}s.wav`)} testId="tone-wav">
          {t("wav")}
        </Button>
      </div>
    </ToolPanel>
  );
}
