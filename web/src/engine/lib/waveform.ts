// SPDX-License-Identifier: GPL-3.0-or-later
// aud.waveform's picture: bars 3 px wide with a 1 px gap, mirrored or standing, and an optional time axis in DropFlow's own 5x7 pixel
// digits. Line-by-line port of the Windows WaveformPicture (src/DropFlow.Engines.Media/Preview/WaveformPicture.cs); the shared fixture
// __tests__/fixtures/file-tools/waveform-render.json compares the SHA-256 of the pixels.

export const DEFAULT_COLOR = "#6D4AFF";
export const DEFAULT_BACKGROUND = "#FBF9F6";
export const AXIS_COLOR = "#6B6577";
const BAR_WIDTH = 3;
const PITCH = 4;
const AXIS_HEIGHT = 28;
const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400];

export interface WaveformStyle {
  width: number;
  height: number;
  mirrored: boolean;
  color: string;
  background: string;
  axis: boolean;
}

const GLYPHS: Record<string, number[]> = {
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ":": [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00],
};

export const barsFor = (width: number) => Math.max(1, Math.trunc(width / PITCH));

export function parseColor(text: string, allowTransparent: boolean): number[] | null {
  let t = text.trim().toLowerCase();
  if (allowTransparent && (t === "transparent" || t === "none")) return [0, 0, 0, 0];
  if (t.startsWith("#")) t = t.slice(1);
  if (t.length === 3) t = t.split("").map((c) => c + c).join("");
  if (t.length !== 6 || !/^[0-9a-f]{6}$/.test(t)) return null;
  return [parseInt(t.slice(0, 2), 16), parseInt(t.slice(2, 4), 16), parseInt(t.slice(4, 6), 16), 255];
}

const two = (n: number) => String(n).padStart(2, "0");
export function timeLabel(seconds: number, hours: boolean): string {
  const h = Math.trunc(seconds / 3600);
  const m = Math.trunc(seconds / 60) % 60;
  const s = seconds % 60;
  return hours ? `${h}:${two(m)}:${two(s)}` : `${Math.trunc(seconds / 60)}:${two(s)}`;
}

function fill(px: Uint8Array, w: number, x: number, y: number, fw: number, fh: number, color: number[]): void {
  const h = px.length / 4 / w;
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(w, x + fw);
  const y1 = Math.min(h, y + fh);
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) {
      const p = (yy * w + xx) * 4;
      px[p] = color[0];
      px[p + 1] = color[1];
      px[p + 2] = color[2];
      px[p + 3] = color[3];
    }
}

function drawText(px: Uint8Array, w: number, left: number, top: number, text: string, color: number[]): void {
  for (let c = 0; c < text.length; c++) {
    const glyph = GLYPHS[text[c]];
    for (let row = 0; row < 7; row++)
      for (let col = 0; col < 5; col++) if ((glyph[row] & (0x10 >> col)) !== 0) fill(px, w, left + c * 12 + col * 2, top + row * 2, 2, 2, color);
  }
}

function drawAxis(px: Uint8Array, w: number, plotH: number, duration: number, color: number[]): void {
  fill(px, w, 0, plotH, w, 1, color);
  let step = TICK_STEPS[TICK_STEPS.length - 1];
  for (const candidate of TICK_STEPS)
    if ((candidate / duration) * w >= 90) {
      step = candidate;
      break;
    }
  const hours = duration >= 3600;
  let prevRight = Number.MIN_SAFE_INTEGER;
  for (let k = 0; k * step <= duration; k++) {
    const x = Math.floor(((k * step) / duration) * (w - 1) + 0.5);
    fill(px, w, x, plotH + 1, 1, 5, color);
    const label = timeLabel(k * step, hours);
    const textW = label.length * 12 - 2;
    const left = Math.min(Math.max(x - Math.trunc(textW / 2), 0), Math.max(0, w - textW));
    if (left < prevRight + 6) continue;
    drawText(px, w, left, plotH + 9, label, color);
    prevRight = left + textW;
  }
}

/** RGBA pixels, row by row. */
export function renderWaveform(peaks: readonly number[], style: WaveformStyle, durationSeconds: number): Uint8Array {
  const { width: w, height: h } = style;
  const fg = parseColor(style.color, false);
  const bg = parseColor(style.background, true);
  if (!fg || !bg) throw new Error("bad colour");
  const axisColor = parseColor(AXIS_COLOR, false)!;
  const px = new Uint8Array(w * h * 4);
  fill(px, w, 0, 0, w, h, bg);
  const axis = style.axis && durationSeconds > 0 && h > AXIS_HEIGHT + 20;
  const plotH = axis ? h - AXIS_HEIGHT : h;
  const n = barsFor(w);
  const offset = Math.trunc((w - n * PITCH + (PITCH - BAR_WIDTH)) / 2);
  for (let i = 0; i < n; i++) {
    const v = i < peaks.length ? Math.min(Math.max(peaks[i], 0), 1) : 0;
    let barH: number;
    let y0: number;
    if (style.mirrored) {
      barH = Math.max(1, Math.floor(v * (plotH - 2) + 0.5));
      y0 = Math.trunc((plotH - barH) / 2);
    } else {
      barH = Math.max(1, Math.floor(v * (plotH - 1) + 0.5));
      y0 = plotH - barH;
    }
    fill(px, w, offset + i * PITCH, y0, BAR_WIDTH, barH, fg);
  }
  if (axis) drawAxis(px, w, plotH, durationSeconds, axisColor);
  return px;
}

/** Peaks (0..1) of decoded audio channels: the loudest sample of each of `bars` equal shares, across channels. */
export function peaksOf(channels: readonly Float32Array[], bars: number): number[] {
  const length = channels.length === 0 ? 0 : channels[0].length;
  const out = new Array<number>(bars).fill(0);
  if (length === 0) return out;
  for (let b = 0; b < bars; b++) {
    const from = Math.floor((b * length) / bars);
    const to = Math.max(from + 1, Math.floor(((b + 1) * length) / bars));
    let peak = 0;
    for (const ch of channels)
      for (let i = from; i < to && i < length; i++) {
        const v = Math.abs(ch[i]);
        if (v > peak) peak = v;
      }
    out[b] = Math.min(1, peak);
  }
  return out;
}
