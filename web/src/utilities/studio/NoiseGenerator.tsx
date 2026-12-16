"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// White, pink and brown noise (for focus, sleep or testing speakers): play it in a loop, or save a WAV.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { encodeWav, noise, type Noise } from "./audio";
import { Button, NumberField, Segmented } from "./kit";
import { useAudio } from "./useAudio";

const RATE = 44100;

export default function NoiseGenerator() {
  const t = useTranslations("utilities.noise-generator");
  const [kind, setKind] = useState<Noise>("pink");
  const [volume, setVolume] = useState(40);
  const [seconds, setSeconds] = useState(30);
  const { context } = useAudio();
  const loop = useRef<{ src: AudioBufferSourceNode; gain: GainNode } | null>(null);
  const [playing, setPlaying] = useState(false);

  const stop = () => {
    try {
      loop.current?.src.stop();
    } catch {
      /* already stopped */
    }
    loop.current = null;
    setPlaying(false);
  };
  const start = () => {
    stop();
    const ctx = context();
    // 10 s of noise played in a loop with a gain node (the volume slider changes it live)
    const n = noise(kind, 10, RATE, 1);
    const buf = ctx.createBuffer(1, n.length, RATE);
    buf.copyToChannel(n as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = volume / 100;
    src.connect(gain).connect(ctx.destination);
    src.start();
    loop.current = { src, gain };
    setPlaying(true);
  };
  useEffect(() => {
    if (loop.current) loop.current.gain.gain.value = volume / 100;
  }, [volume]);
  useEffect(() => () => stop(), []);

  return (
    <ToolPanel>
      <Segmented
        label={t("kind")}
        value={kind}
        onChange={(k) => {
          setKind(k);
          if (playing) stop();
        }}
        options={(["white", "pink", "brown"] as const).map((k) => [k, t(`kinds.${k}`)] as const)}
        testId="noise-kind"
      />
      <p className="mt-2 text-sm text-muted">{t(`about.${kind}`)}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-semibold">
            {t("volume")}: <span dir="ltr">{volume}%</span>
          </span>
          <input type="range" min={1} max={100} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="accent-primary" />
        </label>
        <NumberField label={t("duration")} value={seconds} min={1} max={600} onChange={setSeconds} suffix={t("seconds")} testId="noise-duration" />
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        {playing ? (
          <Button primary onClick={stop} testId="noise-stop">
            {t("stop")}
          </Button>
        ) : (
          <Button primary onClick={start} testId="noise-play">
            {t("play")}
          </Button>
        )}
        <Button
          onClick={() => {
            const s = Math.min(600, Math.max(1, seconds || 1));
            saveBlob(new Blob([encodeWav([noise(kind, s, RATE, volume / 100)], RATE) as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), `${kind}-noise-${s}s.wav`);
          }}
          testId="noise-wav"
        >
          {t("wav")}
        </Button>
      </div>
    </ToolPanel>
  );
}
