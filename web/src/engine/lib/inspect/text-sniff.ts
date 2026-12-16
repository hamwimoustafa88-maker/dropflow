// SPDX-License-Identifier: GPL-3.0-or-later
// Is it text, and how is it encoded? Line-by-line port of the Windows TextSniffer
// (src/DropFlow.Engines.Archive/General/Inspect/TextSniffer.cs); fixtures/file-tools/inspect-signatures.json keeps both identical.

export interface TextEncodingInfo {
  name: string;
  bom: boolean;
  guess: boolean;
  script?: "arabic" | "western";
  bomLength: number;
}

const enc = (name: string, bom: boolean, guess: boolean, script?: "arabic" | "western", bomLength = 0): TextEncodingInfo =>
  script ? { name, bom, guess, script, bomLength } : { name, bom, guess, bomLength };

function startsWith(b: Uint8Array, sig: readonly number[]): boolean {
  if (b.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (b[i] !== sig[i]) return false;
  return true;
}

export function detectEncoding(head: Uint8Array, truncated: boolean): TextEncodingInfo | null {
  if (head.length === 0) return null;
  if (startsWith(head, [0xef, 0xbb, 0xbf])) return enc("UTF-8", true, false, undefined, 3);
  if (startsWith(head, [0xff, 0xfe, 0x00, 0x00])) return enc("UTF-32 LE", true, false, undefined, 4);
  if (startsWith(head, [0x00, 0x00, 0xfe, 0xff])) return enc("UTF-32 BE", true, false, undefined, 4);
  if (startsWith(head, [0xff, 0xfe])) return utf16Clean(head.subarray(2), true) ? enc("UTF-16 LE", true, false, undefined, 2) : null;
  if (startsWith(head, [0xfe, 0xff])) return utf16Clean(head.subarray(2), false) ? enc("UTF-16 BE", true, false, undefined, 2) : null;

  const sample = head.subarray(0, Math.min(head.length, 4096));
  if (sample.length >= 8) {
    let zeroEven = 0;
    let zeroOdd = 0;
    const pairs = Math.floor(sample.length / 2);
    for (let i = 0; i + 1 < sample.length; i += 2) {
      if (sample[i] === 0) zeroEven++;
      if (sample[i + 1] === 0) zeroOdd++;
    }
    if (zeroOdd * 10 >= pairs * 7 && zeroEven * 20 <= pairs && utf16Clean(head, true)) return enc("UTF-16 LE", false, true);
    if (zeroEven * 10 >= pairs * 7 && zeroOdd * 20 <= pairs && utf16Clean(head, false)) return enc("UTF-16 BE", false, true);
  }

  let high = 0;
  for (let i = 0; i < head.length; i++) {
    const b = head[i];
    if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0c && b !== 0x0d && b !== 0x1b) return null;
    if (b === 0x7f) return null;
    if (b >= 0x80) high++;
  }
  if (high === 0) return enc("ASCII", false, false);
  if (isValidUtf8(head, truncated)) return enc("UTF-8", false, false);
  return looksArabic(head) ? enc("Windows-1256", false, true, "arabic") : enc("Windows-1252", false, true, "western");
}

function utf16Clean(body: Uint8Array, littleEndian: boolean): boolean {
  const limit = Math.min(body.length - (body.length % 2), 4096);
  for (let i = 0; i + 1 < limit; i += 2) {
    const c = littleEndian ? body[i] | (body[i + 1] << 8) : (body[i] << 8) | body[i + 1];
    if (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0c && c !== 0x0d) return false;
  }
  return true;
}

export function isValidUtf8(b: Uint8Array, truncated: boolean): boolean {
  let i = 0;
  while (i < b.length) {
    const c = b[i];
    if (c < 0x80) {
      i++;
      continue;
    }
    let need: number;
    let min: number;
    if (c >= 0xc2 && c <= 0xdf) {
      need = 1;
      min = 0x80;
    } else if (c >= 0xe0 && c <= 0xef) {
      need = 2;
      min = 0x800;
    } else if (c >= 0xf0 && c <= 0xf4) {
      need = 3;
      min = 0x10000;
    } else return false;
    if (i + need >= b.length) {
      if (!truncated) return false;
      for (let k = i + 1; k < b.length; k++) if ((b[k] & 0xc0) !== 0x80) return false;
      return true;
    }
    let cp = c & (need === 1 ? 0x1f : need === 2 ? 0x0f : 0x07);
    for (let k = 1; k <= need; k++) {
      const n = b[i + k];
      if ((n & 0xc0) !== 0x80) return false;
      cp = (cp << 6) | (n & 0x3f);
    }
    if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return false;
    i += need + 1;
  }
  return true;
}

function isArabicLetter1256(c: number): boolean {
  return (
    (c >= 0xc1 && c <= 0xd6) || (c >= 0xd8 && c <= 0xdf) || c === 0xe1 || (c >= 0xe3 && c <= 0xe6) || c === 0xec || c === 0xed ||
    c === 0x8a || c === 0x8e || c === 0x98 || c === 0xaa || c === 0xc0 || c === 0xa1 || c === 0xba || c === 0xbf ||
    (c >= 0xf0 && c <= 0xf3) || c === 0xf5 || c === 0xf6 || c === 0xf8 || c === 0xfa
  );
}

export function looksArabic(b: Uint8Array): boolean {
  let high = 0;
  let arabic = 0;
  let runs = 0;
  let run = 0;
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (c === 0x81 || c === 0x8d || c === 0x8f || c === 0x90 || c === 0x9d) return true;
    if (c >= 0x80) {
      high++;
      if (isArabicLetter1256(c)) arabic++;
      if (run === 0) runs++;
      run++;
    } else run = 0;
  }
  if (high === 0) return false;
  return arabic * 10 >= high * 7 && high * 2 >= runs * 5;
}

/** The first characters as a plain string for format checks (non-ASCII becomes "?"). */
export function preview(head: Uint8Array, encoding: TextEncodingInfo, maxChars = 4096): string {
  const body = head.subarray(encoding.bomLength);
  let s = "";
  if (encoding.name === "UTF-16 LE" || encoding.name === "UTF-16 BE") {
    const le = encoding.name.endsWith("LE");
    for (let i = 0; i + 1 < body.length && s.length < maxChars; i += 2) s += String.fromCharCode(le ? body[i] | (body[i + 1] << 8) : (body[i] << 8) | body[i + 1]);
  } else if (encoding.name === "UTF-32 LE" || encoding.name === "UTF-32 BE") {
    const le = encoding.name.endsWith("LE");
    for (let i = 0; i + 3 < body.length && s.length < maxChars; i += 4) {
      const cp = le ? body[i] | (body[i + 1] << 8) | (body[i + 2] << 16) | (body[i + 3] << 24) : (body[i] << 24) | (body[i + 1] << 16) | (body[i + 2] << 8) | body[i + 3];
      s += cp >= 0 && cp < 0x80 ? String.fromCharCode(cp) : "?";
    }
  } else {
    for (let i = 0; i < body.length && s.length < maxChars; i++) s += body[i] < 0x80 ? String.fromCharCode(body[i]) : "?";
  }
  return s;
}

/** Decodes a whole text file the way the Windows app does (BOM, UTF-16 guess, UTF-8, Windows-1256/1252). Null when it is not text. */
export function decodeTextFile(bytes: Uint8Array): { text: string; encoding: TextEncodingInfo } | null {
  if (bytes.length === 0) return { text: "", encoding: enc("UTF-8", false, false) };
  const info = detectEncoding(bytes, false);
  if (!info) return null;
  const body = bytes.subarray(info.bomLength);
  const label =
    info.name === "UTF-16 LE" ? "utf-16le" :
    info.name === "UTF-16 BE" ? "utf-16be" :
    info.name === "Windows-1256" ? "windows-1256" :
    info.name === "Windows-1252" ? "windows-1252" : "utf-8";
  if (info.name.startsWith("UTF-32")) {
    const le = info.name.endsWith("LE");
    const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
    let text = "";
    for (let i = 0; i + 3 < body.length; i += 4) text += String.fromCodePoint(view.getUint32(i, le));
    return { text, encoding: info };
  }
  return { text: new TextDecoder(label).decode(body), encoding: info };
}
