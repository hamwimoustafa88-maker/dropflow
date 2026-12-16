"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// MediaRecorder helpers for the recorders: pick a supported type, record a stream to a Blob, stop every track afterwards.
// Recording starts only from a button press; nothing is sent anywhere.
import { encodeWav } from "./audio";

export function pickType(candidates: string[]): string {
  if (typeof MediaRecorder === "undefined") return "";
  return candidates.find((c) => MediaRecorder.isTypeSupported(c)) ?? "";
}

export const AUDIO_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
export const VIDEO_TYPES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];

export function stopTracks(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => t.stop());
}

export function extensionFor(type: string): string {
  return type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : "webm";
}

export interface Recording {
  stop: () => Promise<Blob>;
  pause: () => void;
  resume: () => void;
  recorder: MediaRecorder;
}

export function record(stream: MediaStream, type: string): Recording {
  const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.start(1000);
  return {
    recorder,
    pause: () => recorder.state === "recording" && recorder.pause(),
    resume: () => recorder.state === "paused" && recorder.resume(),
    stop: () =>
      new Promise((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || type || "application/octet-stream" }));
        if (recorder.state !== "inactive") recorder.stop();
        else resolve(new Blob(chunks, { type: recorder.mimeType || type }));
      }),
  };
}

/** Decodes a recorded audio Blob in the browser and writes it as a 16-bit WAV (all channels). */
export async function blobToWav(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
    return new Blob([encodeWav(channels, audio.sampleRate) as Uint8Array<ArrayBuffer>], { type: "audio/wav" });
  } finally {
    void ctx.close();
  }
}

export function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
