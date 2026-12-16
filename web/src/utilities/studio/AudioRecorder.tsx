"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Microphone recorder: asks for the microphone only when you press Record, keeps the sound in the page, and saves it as
// WebM/Opus (small) or WAV (made here from the same recording). The microphone is released as soon as you stop.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { clock } from "./audio";
import { Button } from "./kit";
import { AUDIO_TYPES, blobToWav, extensionFor, pickType, record, stamp, stopTracks, type Recording } from "./recording";

type State = "idle" | "recording" | "paused";

export default function AudioRecorder() {
  const t = useTranslations("utilities.audio-recorder");
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ blob: Blob; url: string } | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<Recording | null>(null);

  useEffect(() => {
    if (state !== "recording") return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [state]);
  useEffect(() => () => stopTracks(stream.current), []);
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  const start = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setError(t("unsupported"));
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return setError(t("denied"));
    }
    setResult(null);
    setSeconds(0);
    rec.current = record(stream.current, pickType(AUDIO_TYPES));
    setState("recording");
  };
  const stop = async () => {
    const blob = await rec.current!.stop();
    stopTracks(stream.current);
    stream.current = null;
    setState("idle");
    setResult({ blob, url: URL.createObjectURL(blob) });
  };

  return (
    <ToolPanel>
      <p className="text-sm text-muted">{t("privacy")}</p>
      <p className="mt-4 text-center text-5xl font-bold tabular-nums" dir="ltr" data-testid="recorder-time" aria-live="off">
        {clock(seconds)}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        {state === "idle" ? (
          <Button primary onClick={start} testId="recorder-start">
            {t("record")}
          </Button>
        ) : (
          <>
            <Button primary onClick={stop} testId="recorder-stop">
              {t("stop")}
            </Button>
            {state === "recording" ? (
              <Button onClick={() => (rec.current?.pause(), setState("paused"))}>{t("pause")}</Button>
            ) : (
              <Button onClick={() => (rec.current?.resume(), setState("recording"))}>{t("resume")}</Button>
            )}
          </>
        )}
      </div>
      {state !== "idle" ? (
        <p className="mt-3 text-center text-sm font-semibold text-warn" role="status">
          {state === "recording" ? t("live") : t("paused")}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn" data-testid="recorder-error">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="mt-6 grid gap-3">
          <audio controls src={result.url} className="w-full" data-testid="recorder-audio" />
          <div className="flex flex-wrap gap-3">
            <Button primary onClick={() => saveBlob(result.blob, `recording-${stamp()}.${extensionFor(result.blob.type)}`)} testId="recorder-save">
              {t("saveCompressed", { ext: extensionFor(result.blob.type).toUpperCase() })}
            </Button>
            <Button
              disabled={busy}
              testId="recorder-wav"
              onClick={async () => {
                setBusy(true);
                try {
                  saveBlob(await blobToWav(result.blob), `recording-${stamp()}.wav`);
                } catch {
                  setError(t("wavFailed"));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("saveWav")}
            </Button>
          </div>
        </div>
      ) : null}
    </ToolPanel>
  );
}
