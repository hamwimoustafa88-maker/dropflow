// SPDX-License-Identifier: GPL-3.0-or-later
// Canvas helpers for the picture makers (social images, placeholders, avatars, gradients). Arabic is shaped by the browser's
// own text engine: we only set ctx.direction and wrap whole words, so letters keep their joined forms.

/** Has right-to-left letters (Arabic, Hebrew, Syriac, Thaana, N'Ko and their presentation forms)? */
export function isRtl(text: string): boolean {
  const m = /[֐-ࣿיִ-﷿ﹰ-﻿]|[A-Za-z]/.exec(text);
  return !!m && !/[A-Za-z]/.test(m[0]);
}

/**
 * Splits text into lines no wider than maxWidth, breaking only between words (a single word wider than the line is kept whole,
 * except when it has no spaces at all and is longer than the line: then it is cut by characters). Explicit newlines are kept.
 */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= maxWidth || !line) {
        if (!line && measure(word) > maxWidth) {
          // one very long word: cut it by grapheme
          let part = "";
          for (const ch of graphemes(word)) {
            if (part && measure(part + ch) > maxWidth) {
              lines.push(part);
              part = "";
            }
            part += ch;
          }
          line = part;
        } else line = next;
      } else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** User-perceived characters (keeps emoji and Arabic letters with their marks together). */
export function graphemes(s: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)].map((x) => x.segment);
  }
  return [...s];
}

/** Largest font size (<= max) whose wrapped text fits in maxLines lines. */
export function fitFont(text: string, maxWidth: number, maxLines: number, max: number, min: number, measureAt: (s: string, size: number) => number): { size: number; lines: string[] } {
  for (let size = max; size > min; size -= 2) {
    const lines = wrapText(text, maxWidth, (s) => measureAt(s, size));
    if (lines.length <= maxLines) return { size, lines };
  }
  return { size: min, lines: wrapText(text, maxWidth, (s) => measureAt(s, min)) };
}

/** The page's text font (IBM Plex Sans Arabic), so canvas pictures use the same letters as the page. */
export function pageFont(): string {
  if (typeof document === "undefined") return "sans-serif";
  return getComputedStyle(document.body).fontFamily || "sans-serif";
}

/** canvas.toBlob as a promise. */
export function canvasBlob(canvas: HTMLCanvasElement, type = "image/png", quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), type, quality));
}

/** Loads a picture the user chose (a File) into an ImageBitmap; nothing is uploaded. */
export async function loadPicture(file: File): Promise<ImageBitmap> {
  return createImageBitmap(file);
}

/** "Cover" placement of an image in a box: the source rectangle to draw. */
export function coverRect(iw: number, ih: number, bw: number, bh: number): [number, number, number, number] {
  const scale = Math.max(bw / iw, bh / ih);
  const sw = bw / scale, sh = bh / scale;
  return [(iw - sw) / 2, (ih - sh) / 2, sw, sh];
}
