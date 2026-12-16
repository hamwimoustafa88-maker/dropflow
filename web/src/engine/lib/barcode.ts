// SPDX-License-Identifier: GPL-3.0-or-later
// DropFlow's own barcode encoders for the website: Code 128 (sets B and C) and EAN-13 (check digit added or checked), drawn as SVG or
// PNG with the same layout as the Windows designer (src/DropFlow.Engines.Archive/Images/Barcodes.cs). A .NET test reads the shared
// fixture modules back with ZXing to prove they scan.

import { ConvertError } from "../types";

export type Symbology = "code128" | "ean13";
export const SYMBOLOGIES: readonly Symbology[] = ["code128", "ean13"];

const CODE128 = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];
const START_B = 104;
const START_C = 105;
const CODE_B = 100;
const CODE_C = 99;
const STOP = 106;

const isDigit = (c: string) => c >= "0" && c <= "9";

function digitRun(text: string, from: number): number {
  let n = 0;
  while (from + n < text.length && isDigit(text[from + n])) n++;
  return n;
}

/** Code values (start, data, check, stop) for Code 128: set C for long digit runs, set B for the rest. */
export function code128Values(text: string): number[] {
  if (text.length === 0 || text.length > 80 || [...text].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) > 126)) throw new ConvertError("barcodeInvalid", { kind: "code128" });
  const values: number[] = [];
  let set: "B" | "C";
  if (digitRun(text, 0) === text.length && text.length >= 4 && text.length % 2 === 0) {
    set = "C";
    values.push(START_C);
  } else {
    set = "B";
    values.push(START_B);
  }
  let i = 0;
  while (i < text.length) {
    const run = digitRun(text, i);
    if (set === "B" && run >= 6) {
      if (run % 2 === 1) {
        values.push(text.charCodeAt(i) - 32);
        i++;
      }
      values.push(CODE_C);
      set = "C";
      continue;
    }
    if (set === "C") {
      if (run >= 2) {
        values.push(Number(text.slice(i, i + 2)));
        i += 2;
        continue;
      }
      values.push(CODE_B);
      set = "B";
      continue;
    }
    values.push(text.charCodeAt(i) - 32);
    i++;
  }
  let sum = values[0];
  for (let k = 1; k < values.length; k++) sum += values[k] * k;
  values.push(sum % 103, STOP);
  return values;
}

function widthsToModules(widths: string, out: boolean[]): void {
  let bar = true;
  for (const w of widths) {
    for (let k = 0; k < Number(w); k++) out.push(bar);
    bar = !bar;
  }
}

const EAN_L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN_PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const invert = (bits: string) => bits.split("").map((b) => (b === "1" ? "0" : "1")).join("");
const reverse = (bits: string) => bits.split("").reverse().join("");

export function checkDigit(digits: string): string {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = digits.charCodeAt(digits.length - 1 - i) - 48;
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return String((10 - (sum % 10)) % 10);
}

/** The 13 digits of an EAN-13 (12 given: check digit added; 13 given: checked). */
export function ean13Digits(text: string): string {
  const t = text.trim();
  if (!/^[0-9]{12,13}$/.test(t)) throw new ConvertError("barcodeInvalid", { kind: "ean13" });
  const check = checkDigit(t.slice(0, 12));
  if (t.length === 12) return t + check;
  if (t[12] !== check) throw new ConvertError("barcodeCheckDigit", { digit: check });
  return t;
}

/** Normalised content and the modules (true = bar), without quiet zones. */
export function encodeBarcode(symbology: Symbology, text: string): { content: string; modules: boolean[] } {
  const modules: boolean[] = [];
  if (symbology === "ean13") {
    const d = ean13Digits(text);
    let bits = "101";
    const parity = EAN_PARITY[Number(d[0])];
    for (let i = 1; i <= 6; i++) {
      const l = EAN_L[Number(d[i])];
      bits += parity[i - 1] === "L" ? l : reverse(invert(l));
    }
    bits += "01010";
    for (let i = 7; i <= 12; i++) bits += invert(EAN_L[Number(d[i])]);
    bits += "101";
    for (const b of bits) modules.push(b === "1");
    return { content: d, modules };
  }
  const t = text.trim();
  for (const v of code128Values(t)) widthsToModules(CODE128[v], modules);
  return { content: t, modules };
}

const QUIET = 10;

export function barcodeLayout(moduleCount: number, width: number, showText: boolean) {
  const unit = Math.max(1, Math.trunc(width / (moduleCount + 2 * QUIET)));
  const total = unit * (moduleCount + 2 * QUIET);
  const barHeight = Math.max(40, Math.trunc(total / 3));
  const textHeight = showText ? Math.max(14, unit * 6) : 0;
  return { module: unit, total, barHeight, textHeight, height: barHeight + textHeight + unit * 4 };
}

function runs(modules: readonly boolean[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < modules.length; ) {
    if (!modules[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < modules.length && modules[j]) j++;
    out.push([i, j - i]);
    i = j;
  }
  return out;
}

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export function barcodeSvg(symbology: Symbology, text: string, color: string, background: string, width: number, showText: boolean): string {
  const { content, modules } = encodeBarcode(symbology, text);
  const L = barcodeLayout(modules.length, width, showText);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${L.total}" height="${L.height}" viewBox="0 0 ${L.total} ${L.height}" shape-rendering="crispEdges">\n`;
  if (background.toLowerCase() !== "transparent") s += `<rect width="${L.total}" height="${L.height}" fill="${escapeXml(background)}"/>\n`;
  s += `<g fill="${escapeXml(color)}">`;
  for (const [start, w] of runs(modules)) s += `<rect x="${(QUIET + start) * L.module}" y="${L.module * 2}" width="${w * L.module}" height="${L.barHeight}"/>`;
  s += "</g>\n";
  if (showText)
    s += `<text x="${Math.trunc(L.total / 2)}" y="${L.module * 2 + L.barHeight + L.textHeight - Math.trunc(L.textHeight / 5)}" font-family="ui-monospace,Consolas,monospace" font-size="${Math.trunc((L.textHeight * 4) / 5)}" text-anchor="middle" fill="${escapeXml(color)}">${escapeXml(content)}</text>\n`;
  return s + "</svg>\n";
}

/** PNG through an OffscreenCanvas (bars as filled rectangles, the text with the system's monospace font). */
export async function barcodePng(symbology: Symbology, text: string, color: string, background: string, width: number, showText: boolean): Promise<Blob> {
  const { content, modules } = encodeBarcode(symbology, text);
  const L = barcodeLayout(modules.length, width, showText);
  const canvas = new OffscreenCanvas(L.total, L.height);
  const g = canvas.getContext("2d");
  if (!g) throw new ConvertError("noCanvas");
  if (background.toLowerCase() !== "transparent") {
    g.fillStyle = background;
    g.fillRect(0, 0, L.total, L.height);
  }
  g.fillStyle = color;
  for (const [start, w] of runs(modules)) g.fillRect((QUIET + start) * L.module, L.module * 2, w * L.module, L.barHeight);
  if (showText) {
    g.font = `${Math.trunc((L.textHeight * 4) / 5)}px ui-monospace, Consolas, monospace`;
    g.textAlign = "center";
    g.fillText(content, L.total / 2, L.module * 2 + L.barHeight + L.textHeight - L.textHeight / 5);
  }
  return canvas.convertToBlob({ type: "image/png" });
}
