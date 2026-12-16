"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Screen recorder: the browser asks which screen, window or tab to share; optional microphone mixed with the shared sound.
// The video is kept in the page and saved as WebM. Every track is stopped when you stop (or end the share).
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { clock } from "./audio";
import { Button } from "./kit";
import { extensionFor, pickType, record, stamp, stopTracks, VIDEO_TYPES, type Recording } from "./recording";

export default function ScreenRecorder() {
  const t = useTranslations("utilities.screen-recorder");
  const [mic, setMic] = useState(false);
  const [systemAudio, setSystemAudio] = useState(true);
  const [running, setRunning] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ blob: Blob; url: string } | null>(null);
  const streams = useRef<MediaStream[]>([]);
  const mixer = useRef<AudioContext | null>(null);
  const rec = useRef<Recording | null>(null);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [running]);
  const release = () => {
    streams.current.forEach(stopTracks);
    streams.current = [];
    void mixer.current?.close();
    mixer.current = null;
  };
  useEffect(() => () => release(), []);
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  const stop = async () => {
    if (!rec.current) return;
    const r = rec.current;
    rec.current = null;
    const blob = await r.stop();
    release();
    setRunning(false);
    setResult({ blob, url: URL.createObjectURL(blob) });
  };

  const start = async () => {
    setError("");
    if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === "undefined") return setError(t("unsupported"));
    let display: MediaStream;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: systemAudio });
    } catch {
      return setError(t("cancelled"));
    }
    streams.current = [display];
    const tracks: MediaStreamTrack[] = [...display.getVideoTracks()];
    let micStream: MediaStream | null = null;
    if (mic) {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streams.current.push(micStream);
      } catch {
        setError(t("micDenied"));
      }
    }
    const sources = [display, micStream].filter((s): s is MediaStream => !!s && s.getAudioTracks().length > 0);
    if (sources.length === 1) tracks.push(sources[0].getAudioTracks()[0]);
    else if (sources.length > 1) {
      // mix the shared sound and the microphone into one track
      const ctx = new AudioContext();
      mixer.current = ctx;
      const dest = ctx.createMediaStreamDestination();
      for (const s of sources) ctx.createMediaStreamSource(s).connect(dest);
      tracks.push(dest.stream.getAudioTracks()[0]);
    }
    setResult(null);
    setSeconds(0);
    rec.current = record(new MediaStream(tracks), pickType(VIDEO_TYPES));
    display.getVideoTracks()[0].addEventListener("ended", () => void stop());
    setRunning(true);
  };

  return (
    <ToolPanel>
      <p className="text-sm text-muted">{t("privacy")}</p>
      <div className="mt-4 flex flex-wrap gap-x-5">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={systemAudio} disabled={running} onChange={(e) => setSystemAudio(e.target.checked)} />
          {t("systemAudio")}
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={mic} disabled={running} onChange={(e) => setMic(e.target.checked)} data-testid="screen-mic" />
          {t("mic")}
        </label>
      </div>
      <p className="mt-4 text-center text-5xl font-bold tabular-nums" dir="ltr">
        {clock(seconds)}
      </p>
      <div className="mt-4 flex justify-center gap-3">
        {running ? (
          <Button primary onClick={stop} testId="screen-stop">
            {t("stop")}
          </Button>
        ) : (
          <Button primary onClick={start} testId="screen-start">
            {t("start")}
          </Button>
        )}
      </div>
      {running ? (
        <p className="mt-3 text-center text-sm font-semibold text-warn" role="status">
          {t("live")}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="mt-6 grid gap-3">
          <video controls src={result.url} className="w-full rounded-2xl border border-border" data-testid="screen-video" />
          <div>
            <Button primary onClick={() => saveBlob(result.blob, `screen-${stamp()}.${extensionFor(result.blob.type)}`)} testId="screen-save">
              {t("save", { ext: extensionFor(result.blob.type).toUpperCase() })}
            </Button>
          </div>
          <p className="text-xs text-muted">{t("tip")}</p>
        </div>
      ) : null}
    </ToolPanel>
  );
}
