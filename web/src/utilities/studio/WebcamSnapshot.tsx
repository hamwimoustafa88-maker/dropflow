"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Webcam photo: the camera turns on only when you press the button and off when you stop or leave; photos stay in the page.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { canvasBlob } from "./canvas";
import { Button } from "./kit";
import { stamp, stopTracks } from "./recording";

export default function WebcamSnapshot() {
  const t = useTranslations("utilities.webcam-snapshot");
  const [on, setOn] = useState(false);
  const [mirror, setMirror] = useState(true);
  const [error, setError] = useState("");
  const [shots, setShots] = useState<{ url: string; blob: Blob }[]>([]);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  const stop = () => {
    stopTracks(stream.current);
    stream.current = null;
    setOn(false);
  };
  useEffect(() => () => stopTracks(stream.current), []);
  const shotsRef = useRef(shots);
  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);
  useEffect(() => () => shotsRef.current.forEach((s) => URL.revokeObjectURL(s.url)), []);

  const start = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) return setError(t("unsupported"));
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    } catch {
      return setError(t("denied"));
    }
    setOn(true);
    requestAnimationFrame(() => {
      if (video.current && stream.current) {
        video.current.srcObject = stream.current;
        void video.current.play();
      }
    });
  };

  const snap = async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext("2d")!;
    if (mirror) {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, 0, 0);
    const blob = await canvasBlob(c);
    setShots((s) => [{ blob, url: URL.createObjectURL(blob) }, ...s].slice(0, 12));
  };

  return (
    <ToolPanel>
      <p className="text-sm text-muted">{t("privacy")}</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {on ? (
          <>
            <Button primary onClick={snap} testId="webcam-snap">
              {t("snap")}
            </Button>
            <Button onClick={stop} testId="webcam-stop">
              {t("stop")}
            </Button>
          </>
        ) : (
          <Button primary onClick={start} testId="webcam-start">
            {t("start")}
          </Button>
        )}
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} />
          {t("mirror")}
        </label>
      </div>
      {error ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn">
          {error}
        </p>
      ) : null}
      {on ? <video ref={video} muted playsInline className="mt-4 w-full rounded-2xl border border-border" style={mirror ? { transform: "scaleX(-1)" } : undefined} data-testid="webcam-video" /> : null}
      {shots.length ? (
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shots.map((s, i) => (
            <li key={s.url} className="overflow-hidden rounded-2xl border border-border bg-surface">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local blob: picture, not an optimisable asset */}
              <img src={s.url} alt={t("shot", { n: shots.length - i })} className="w-full" />
              <div className="p-2">
                <Button onClick={() => saveBlob(s.blob, `photo-${stamp()}.png`)}>{t("save")}</Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </ToolPanel>
  );
}
