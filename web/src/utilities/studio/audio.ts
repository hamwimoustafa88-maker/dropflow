// SPDX-License-Identifier: GPL-3.0-or-later
// Sound made in the page: tones, noise and DTMF as samples, and a WAV (RIFF, PCM 16-bit) encoder written from the format.
// The same samples are played with Web Audio and saved as .wav, so what you hear is what you download.

export type Wave = "sine" | "square" | "triangle" | "sawtooth";

/** One period of a wave at phase p (0..1), amplitude -1..1. */
export function waveAt(kind: Wave, p: number): number {
  p -= Math.floor(p);
  switch (kind) {
    case "sine":
      return Math.sin(2 * Math.PI * p);
    case "square":
      return p < 0.5 ? 1 : -1;
    case "triangle":
      return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
    case "sawtooth":
      return p < 0.5 ? 2 * p : 2 * p - 2;
  }
}

/** Short fade in and out (in seconds) so a tone starts and stops without a click. */
function envelope(i: number, n: number, rate: number, fade = 0.01): number {
  const f = Math.max(1, Math.round(fade * rate));
  return Math.min(1, i / f, (n - 1 - i) / f);
}

export function tone(kind: Wave, frequency: number, seconds: number, rate = 44100, volume = 0.5): Float32Array {
  const n = Math.max(1, Math.round(seconds * rate));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = volume * waveAt(kind, (frequency * i) / rate) * envelope(i, n, rate);
  return out;
}

export type Noise = "white" | "pink" | "brown";

/** Seeded random (mulberry32), so tests are repeatable; the page passes Math.random. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** White (flat), pink (-3 dB/octave, Paul Kellet's filter) or brown (-6 dB/octave, leaky integrator) noise. */
export function noise(kind: Noise, seconds: number, rate = 44100, volume = 0.5, random: () => number = Math.random): Float32Array {
  const n = Math.max(1, Math.round(seconds * rate));
  const out = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < n; i++) {
    const w = random() * 2 - 1;
    let v: number;
    if (kind === "white") v = w;
    else if (kind === "pink") {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      v = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    } else {
      last = (last + 0.02 * w) / 1.02;
      v = last * 3.5;
    }
    out[i] = Math.max(-1, Math.min(1, v)) * volume * envelope(i, n, rate);
  }
  return out;
}

// DTMF (ITU-T Q.23): each key is the sum of one low and one high frequency.
const LOW = [697, 770, 852, 941];
const HIGH = [1209, 1336, 1477, 1633];
const KEYS = ["123A", "456B", "789C", "*0#D"];

export function dtmfFrequencies(key: string): [number, number] | null {
  const k = key.toUpperCase();
  for (let row = 0; row < 4; row++) {
    const col = KEYS[row].indexOf(k);
    if (col >= 0) return [LOW[row], HIGH[col]];
  }
  return null;
}

/** A dialling sequence: each key `toneMs` long, then `gapMs` of silence. Unknown characters (spaces, dashes) are skipped; "," is a 500 ms pause. */
export function dtmf(sequence: string, toneMs = 120, gapMs = 80, rate = 44100, volume = 0.5): Float32Array {
  const parts: Float32Array[] = [];
  for (const ch of sequence) {
    if (ch === ",") {
      parts.push(new Float32Array(Math.round(0.5 * rate)));
      continue;
    }
    const f = dtmfFrequencies(ch);
    if (!f) continue;
    const n = Math.round((toneMs / 1000) * rate);
    const t = new Float32Array(n);
    for (let i = 0; i < n; i++) t[i] = (volume / 2) * (Math.sin((2 * Math.PI * f[0] * i) / rate) + Math.sin((2 * Math.PI * f[1] * i) / rate)) * envelope(i, n, rate, 0.004);
    parts.push(t, new Float32Array(Math.round((gapMs / 1000) * rate)));
  }
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Float32Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Interleaves channels and writes a 16-bit PCM WAV file (little-endian RIFF/WAVE, "fmt " chunk of 16 bytes, "data" chunk). */
export function encodeWav(channels: Float32Array[], rate: number): Uint8Array {
  const ch = channels.length;
  const frames = channels[0]?.length ?? 0;
  const dataBytes = frames * ch * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, ch, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * ch * 2, true); // byte rate
  v.setUint16(32, ch * 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  str(36, "data");
  v.setUint32(40, dataBytes, true);
  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      v.setInt16(o, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
      o += 2;
    }
  }
  return new Uint8Array(buf);
}

/** Reads the header of a PCM WAV made by encodeWav (used by the tests and the e2e check). */
export function readWavHeader(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const s = (o: number, n: number) => String.fromCharCode(...bytes.subarray(o, o + n));
  return {
    riff: s(0, 4),
    wave: s(8, 4),
    fmt: s(12, 4),
    format: v.getUint16(20, true),
    channels: v.getUint16(22, true),
    rate: v.getUint32(24, true),
    bits: v.getUint16(34, true),
    data: s(36, 4),
    dataBytes: v.getUint32(40, true),
  };
}

/** Counts sign changes: a pure tone of f Hz over t seconds crosses zero about 2·f·t times. */
export function zeroCrossings(x: Float32Array): number {
  let n = 0;
  for (let i = 1; i < x.length; i++) if ((x[i - 1] < 0 && x[i] >= 0) || (x[i - 1] >= 0 && x[i] < 0)) n++;
  return n;
}

/** Plays samples once with Web Audio; returns a stop function. */
export function play(ctx: AudioContext, samples: Float32Array, rate: number, onEnd?: () => void): () => void {
  const buffer = ctx.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.onended = () => onEnd?.();
  src.start();
  return () => {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
  };
}

/** Metronome timing: when each beat of a bar falls, from a start time, with the first beat accented. */
export function beatTimes(bpm: number, start: number, from: number, until: number, beatsPerBar: number): { time: number; beat: number; accent: boolean }[] {
  const step = 60 / bpm;
  const out = [];
  let i = Math.max(0, Math.ceil((from - start) / step - 1e-9));
  for (let t = start + i * step; t < until; t = start + ++i * step) out.push({ time: t, beat: i % beatsPerBar, accent: i % beatsPerBar === 0 });
  return out;
}

/** Mixes the recorder's Float32 chunks into one array (for WAV export of a microphone recording). */
export function concatChunks(chunks: Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((s, c) => s + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** "mm:ss" or "h:mm:ss" from seconds. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (x: number) => String(x).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}
