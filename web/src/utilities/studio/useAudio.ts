"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// One AudioContext per tool, made on the first click (browsers only allow sound after a user gesture) and closed on leave.
import { useCallback, useEffect, useRef, useState } from "react";
import { play } from "./audio";

export function useAudio() {
  const ctx = useRef<AudioContext | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const [playing, setPlaying] = useState(false);

  const context = useCallback(() => {
    if (!ctx.current) ctx.current = new AudioContext();
    if (ctx.current.state === "suspended") void ctx.current.resume();
    return ctx.current;
  }, []);

  const stop = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(false);
  }, []);

  const playSamples = useCallback(
    (samples: Float32Array, rate: number) => {
      stop();
      setPlaying(true);
      stopRef.current = play(context(), samples, rate, () => setPlaying(false));
    },
    [context, stop],
  );

  useEffect(
    () => () => {
      stopRef.current?.();
      void ctx.current?.close();
    },
    [],
  );

  return { context, playSamples, stop, playing };
}
