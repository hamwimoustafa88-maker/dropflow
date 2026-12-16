// SPDX-License-Identifier: GPL-3.0-or-later
// "name (inspection).txt": port of the Windows InspectionReport (same lines, same words).

import { rs, sizeText, type ReportLanguage } from "../report-text";
import { extensionOfName, suggestExtension, type DetectedType } from "./signatures";
import type { TextEncodingInfo } from "./text-sniff";

export interface Inspection {
  fileName: string;
  size: number;
  type: DetectedType;
  sha256: string;
  firstBytes: Uint8Array;
  modified?: Date;
}

export const DUMP_BYTES = 512;

export function typeText(type: DetectedType, language: ReportLanguage): string {
  const kind = rs(language, `kind.${type.kind}`);
  return type.format.length === 0 ? kind : `${type.format} (${kind})`;
}

export function encodingText(enc: TextEncodingInfo, language: ReportLanguage): string {
  const notes: string[] = [];
  if (enc.script) notes.push(rs(language, `enc.${enc.script}`));
  if (enc.bom) notes.push(rs(language, "enc.bom"));
  if (enc.guess) notes.push(rs(language, "enc.guess"));
  return notes.length === 0 ? enc.name : `${enc.name} (${notes.join(", ")})`;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** "2026-12-16 10:20:30 +02:00" in local time, like the Windows report. */
export function dateText(d: Date): string {
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

export function hexDump(bytes: Uint8Array): string {
  let s = "";
  for (let row = 0; row < bytes.length; row += 16) {
    s += row.toString(16).padStart(8, "0") + "  ";
    for (let k = 0; k < 16; k++) {
      s += row + k < bytes.length ? bytes[row + k].toString(16).padStart(2, "0") + " " : "   ";
      if (k === 7) s += " ";
    }
    s += " |";
    for (let k = 0; k < 16 && row + k < bytes.length; k++) {
      const c = bytes[row + k];
      s += c >= 0x20 && c < 0x7f ? String.fromCharCode(c) : ".";
    }
    s += "|\n";
  }
  return s;
}

export function buildReport(i: Inspection, language: ReportLanguage, copyName?: string): string {
  const S = (k: string, ...a: (string | number)[]) => rs(language, `inspect.${k}`, ...a);
  let s = "";
  const line = (label: string, value: string) => (s += `${label}: ${value}\n`);
  s += S("title") + "\n" + "=".repeat(40) + "\n";
  line(S("file"), i.fileName);
  line(S("size"), sizeText(i.size, language));
  line(S("type"), typeText(i.type, language));
  line(S("mime"), i.type.mime);
  if (i.type.detail) line(S("details"), i.type.detail);
  const ext = extensionOfName(i.fileName);
  const suggested = suggestExtension(i.type, ext);
  let verdict: string;
  if (suggested !== null) verdict = ext.length === 0 ? S("extMissing", typeText(i.type, language), suggested) : S("extWrong", ext, typeText(i.type, language), suggested);
  else if (i.type.kind === "unknown" || i.type.kind === "empty" || (!i.type.confident && !i.type.textBased)) verdict = (ext.length === 0 ? S("extNone") + " — " : "." + ext + " — ") + S("extUnsure");
  else verdict = (ext.length === 0 ? S("extNone") : "." + ext) + " — " + S("extOk");
  line(S("extension"), verdict);
  if (suggested !== null) s += (copyName === undefined ? S("copyHint") : S("copyMade", copyName)) + "\n";
  if (i.type.encoding) line(S("encoding"), encodingText(i.type.encoding, language));
  line("SHA-256", i.sha256);
  if (i.modified) line(S("modified"), dateText(i.modified));
  const dump = i.firstBytes.subarray(0, Math.min(DUMP_BYTES, i.firstBytes.length));
  s += "\n" + S("hex", dump.length) + "\n" + hexDump(dump);
  s += "\n" + S("neverRenamed") + "\n" + S("privacy") + "\n";
  return s;
}
