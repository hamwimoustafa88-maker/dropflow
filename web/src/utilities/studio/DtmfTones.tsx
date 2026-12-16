"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Telephone keypad tones (DTMF, ITU-T Q.23): press keys to hear them, or type a number and play / save it as WAV.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { dtmf, dtmfFrequencies, encodeWav } from "./audio";
import { Button, NumberField } from "./kit";
import { useAudio } from "./useAudio";

const RATE = 44100;
const KEYS = ["1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D"];

export default function DtmfTones() {
  const t = useTranslations("utilities.dtmf-tones");
  const [seq, setSeq] = useState("");
  const [toneMs, setToneMs] = useState(120);
  const [gapMs, setGapMs] = useState(80);
  const audio = useAudio();
  const ms = (x: number, lo: number) => Math.min(2000, Math.max(lo, x || lo));
  const samples = () => dtmf(seq, ms(toneMs, 40), ms(gapMs, 20), RATE);
  const valid = [...seq].some((c) => dtmfFrequencies(c));

  return (
    <ToolPanel>
      <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
        <div className="grid grid-cols-4 gap-2" dir="ltr" role="group" aria-label={t("keypad")}>
          {KEYS.map((k) => {
            const f = dtmfFrequencies(k)!;
            return (
              <button
                key={k}
                type="button"
                className="min-h-14 rounded-2xl border border-border bg-surface text-xl font-bold hover:border-primary"
                title={`${f[0]} + ${f[1]} Hz`}
                data-testid={`dtmf-key-${k}`}
                onClick={() => {
                  setSeq((s) => s + k);
                  audio.playSamples(dtmf(k, 200, 0, RATE), RATE);
                }}
              >
                {k}
              </button>
            );
          })}
        </div>
        <div className="grid content-start gap-4">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">{t("sequence")}</span>
            <input dir="ltr" value={seq} onChange={(e) => setSeq(e.target.value)} className="tool-input font-mono text-lg" data-testid="dtmf-sequence" />
            <span className="text-xs text-muted">{t("hint")}</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <NumberField label={t("toneLength")} value={toneMs} min={40} max={2000} onChange={setToneMs} suffix="ms" />
            <NumberField label={t("gap")} value={gapMs} min={20} max={2000} onChange={setGapMs} suffix="ms" />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button primary disabled={!valid} onClick={() => audio.playSamples(samples(), RATE)} testId="dtmf-play">
              {t("play")}
            </Button>
            <Button disabled={!valid} onClick={() => saveBlob(new Blob([encodeWav([samples()], RATE) as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "dtmf.wav")} testId="dtmf-wav">
              {t("wav")}
            </Button>
            <Button onClick={() => setSeq("")}>{t("clear")}</Button>
          </div>
        </div>
      </div>
    </ToolPanel>
  );
}
