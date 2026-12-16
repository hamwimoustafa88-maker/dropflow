// SPDX-License-Identifier: GPL-3.0-or-later
// gen.duplicates on the website: files with the same size are hashed (SHA-256) and grouped; the report text and CSV are a port of the
// Windows DuplicatesReport (same words, same order). Nothing is ever deleted or moved.

import { grouped, rs, sizeText, type ReportLanguage } from "./report-text";

export interface DuplicateGroup {
  size: number;
  sha256: string;
  paths: string[];
}

export interface DuplicateScan {
  files: number;
  bytes: number;
  folders: number;
  chosenFiles: number;
  groups: DuplicateGroup[];
  unreadable: string[];
  emptySkipped: number;
}

const wasted = (g: DuplicateGroup) => g.size * (g.paths.length - 1);
const ordinal = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function orderGroups(groups: readonly DuplicateGroup[]): DuplicateGroup[] {
  return groups
    .map((g) => ({ ...g, paths: [...g.paths].sort(ordinal) }))
    .sort((x, y) => wasted(y) - wasted(x) || ordinal(x.paths[0], y.paths[0]));
}

export function duplicatesText(scan: DuplicateScan, language: ReportLanguage): string {
  const S = (k: string, ...a: (string | number)[]) => rs(language, `dup.${k}`, ...a);
  let s = S("title") + "\n" + "=".repeat(40) + "\n";
  s += S("searched", grouped(scan.files), sizeText(scan.bytes, language), scan.folders, scan.chosenFiles) + "\n";
  const duplicates = scan.groups.reduce((n, g) => n + g.paths.length, 0);
  const lost = scan.groups.reduce((n, g) => n + wasted(g), 0);
  s += (scan.groups.length === 0 ? S("none") : S("found", scan.groups.length, duplicates, sizeText(lost, language))) + "\n";
  if (scan.emptySkipped > 0) s += S("emptySkipped", scan.emptySkipped) + "\n";
  s += S("safe") + "\n";
  scan.groups.forEach((g, i) => {
    s += "\n" + S("group", i + 1, g.paths.length, sizeText(g.size, language)) + "\n";
    s += "SHA-256: " + g.sha256 + "\n";
    for (const p of g.paths) s += "  " + p + "\n";
  });
  if (scan.unreadable.length > 0) {
    s += "\n" + S("unreadable", scan.unreadable.length) + "\n";
    for (const p of scan.unreadable) s += "  " + p + "\n";
  }
  return s + "\n" + S("privacy") + "\n";
}

export function csvField(value: string): string {
  let v = value;
  if (v.length > 0 && "=+-@\t\r".includes(v[0])) v = "'" + v;
  return /[,"\r\n]/.test(v) || v.startsWith(" ") || v.endsWith(" ") ? '"' + v.replace(/"/g, '""') + '"' : v;
}

export function duplicatesCsv(scan: DuplicateScan): string {
  let s = "group,sha256,size_bytes,copies,path\r\n";
  scan.groups.forEach((g, i) => {
    for (const p of g.paths) s += `${i + 1},${g.sha256},${g.size},${g.paths.length},${csvField(p)}\r\n`;
  });
  return s;
}
