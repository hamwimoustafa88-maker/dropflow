// SPDX-License-Identifier: GPL-3.0-or-later
// txt.compare's engine: line diff, word highlights, the self-contained side-by-side HTML page and a unified .patch. Line-by-line port of
// the Windows TextComparison (src/DropFlow.Engines.Archive/General/Text/TextComparison.cs); the golden files in
// __tests__/fixtures/file-tools/compare-*.{patch,html} are produced by the Windows code and must match byte for byte.

import { rs, type ReportLanguage } from "./report-text";
import { sequenceDiff, type DiffRun } from "./text-diff";

export interface CompareOptions {
  ignoreWhitespace?: boolean;
  ignoreCase?: boolean;
}

export interface Piece {
  text: string;
  changed: boolean;
}

export type RowKind = "equal" | "changed" | "deleted" | "inserted" | "gap";

export interface CompareRow {
  kind: RowKind;
  leftNumber: number;
  left: Piece[];
  rightNumber: number;
  right: Piece[];
  hidden: number;
}

export interface Comparison {
  a: string[];
  b: string[];
  aFinalNewline: boolean;
  bFinalNewline: boolean;
  runs: DiffRun[];
  rows: CompareRow[];
  changed: number;
  added: number;
  removed: number;
  identical: boolean;
}

export const CONTEXT = 3;

export function splitLines(text: string): { lines: string[]; finalNewline: boolean } {
  const lines: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c !== "\n" && c !== "\r") continue;
    lines.push(text.slice(start, i));
    if (c === "\r" && i + 1 < text.length && text[i + 1] === "\n") i++;
    start = i + 1;
  }
  const finalNewline = start === text.length;
  if (!finalNewline) lines.push(text.slice(start));
  return { lines, finalNewline: finalNewline || text.length === 0 };
}

const SPACES = new Set([" ", "\t", "\u000b", "\u000c", "\u00a0", "\u1680", "\u202f", "\u205f", "\u3000", "\ufeff"]);
export function isSpace(c: string): boolean {
  return SPACES.has(c) || (c >= "\u2000" && c <= "\u200a");
}
const UNICODE_PUNCTUATION = "،؛؟«»“”‘’—–…٪٫٬۔•·¡¿§¶";
export function isPunctuation(c: string): boolean {
  const code = c.charCodeAt(0);
  if (code < 0x80) return !(/[A-Za-z0-9_]/.test(c)) && !isSpace(c);
  return UNICODE_PUNCTUATION.includes(c);
}

export function tokens(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    let j = i + 1;
    if (isSpace(c)) {
      while (j < line.length && isSpace(line[j])) j++;
    } else if (!isPunctuation(c)) {
      while (j < line.length && !isSpace(line[j]) && !isPunctuation(line[j])) j++;
    }
    out.push(line.slice(i, j));
    i = j;
  }
  return out;
}

export function lineKey(line: string, o: CompareOptions): string {
  let key = line;
  if (o.ignoreWhitespace) {
    let s = "";
    let space = false;
    for (const c of key.split("")) {
      if (isSpace(c)) {
        space = s.length > 0;
        continue;
      }
      if (space) s += " ";
      space = false;
      s += c;
    }
    key = s;
  }
  if (o.ignoreCase) key = key.toLowerCase();
  return key;
}

function idOf(ids: Map<string, number>, key: string): number {
  let id = ids.get(key);
  if (id === undefined) {
    id = ids.size;
    ids.set(key, id);
  }
  return id;
}

function append(pieces: Piece[], text: string, changed: boolean): void {
  if (text.length === 0) return;
  const last = pieces[pieces.length - 1];
  if (last && last.changed === changed) last.text += text;
  else pieces.push({ text, changed });
}

export function wordDiff(left: string, right: string, o: CompareOptions): { left: Piece[]; right: Piece[] } {
  const ta = tokens(left);
  const tb = tokens(right);
  const ids = new Map<string, number>();
  const key = (t: string) => (o.ignoreWhitespace && isSpace(t[0]) ? " " : o.ignoreCase ? t.toLowerCase() : t);
  const runs = sequenceDiff(ta.map((t) => idOf(ids, key(t))), tb.map((t) => idOf(ids, key(t))), 2_000_000);
  const l: Piece[] = [];
  const r: Piece[] = [];
  for (const run of runs) {
    if (run.aEnd > run.aStart) append(l, ta.slice(run.aStart, run.aEnd).join(""), run.kind !== "equal");
    if (run.bEnd > run.bStart) append(r, tb.slice(run.bStart, run.bEnd).join(""), run.kind !== "equal");
  }
  return { left: l, right: r };
}

const row = (kind: RowKind, leftNumber: number, left: Piece[], rightNumber: number, right: Piece[], hidden = 0): CompareRow => ({ kind, leftNumber, left, rightNumber, right, hidden });

function addEqual(rows: CompareRow[], a: string[], b: string[], run: DiffRun, first: boolean, last: boolean): void {
  const count = run.aEnd - run.aStart;
  let head = first ? 0 : Math.min(CONTEXT, count);
  let tail = last ? 0 : Math.min(CONTEXT, count - head);
  if (first && last) {
    head = count;
    tail = 0;
  }
  if (count - head - tail <= 1) {
    head = count;
    tail = 0;
  }
  const eq = (i: number, j: number) => row("equal", i + 1, [{ text: a[i], changed: false }], j + 1, [{ text: b[j], changed: false }]);
  for (let k = 0; k < head; k++) rows.push(eq(run.aStart + k, run.bStart + k));
  const hidden = count - head - tail;
  if (hidden > 0) rows.push(row("gap", 0, [], 0, [], hidden));
  for (let k = count - tail; k < count; k++) rows.push(eq(run.aStart + k, run.bStart + k));
}

export function compareTexts(textA: string, textB: string, o: CompareOptions = {}): Comparison {
  const { lines: a, finalNewline: aNl } = splitLines(textA);
  const { lines: b, finalNewline: bNl } = splitLines(textB);
  const ids = new Map<string, number>();
  const runs = sequenceDiff(a.map((l) => idOf(ids, lineKey(l, o))), b.map((l) => idOf(ids, lineKey(l, o))));
  const rows: CompareRow[] = [];
  let changed = 0;
  let added = 0;
  let removed = 0;
  for (let r = 0; r < runs.length; r++) {
    const run = runs[r];
    if (run.kind === "equal") addEqual(rows, a, b, run, r === 0, r === runs.length - 1);
    else if (run.kind === "delete") {
      const insert = r + 1 < runs.length && runs[r + 1].kind === "insert" ? runs[r + 1] : null;
      const deleted = run.aEnd - run.aStart;
      const inserted = insert ? insert.bEnd - insert.bStart : 0;
      for (let k = 0; k < Math.max(deleted, inserted); k++) {
        if (k < deleted && k < inserted) {
          const w = wordDiff(a[run.aStart + k], b[insert!.bStart + k], o);
          rows.push(row("changed", run.aStart + k + 1, w.left, insert!.bStart + k + 1, w.right));
          changed++;
        } else if (k < deleted) {
          rows.push(row("deleted", run.aStart + k + 1, [{ text: a[run.aStart + k], changed: false }], 0, []));
          removed++;
        } else {
          rows.push(row("inserted", 0, [], insert!.bStart + k + 1, [{ text: b[insert!.bStart + k], changed: false }]));
          added++;
        }
      }
      if (insert) r++;
    } else {
      for (let k = run.bStart; k < run.bEnd; k++) {
        rows.push(row("inserted", 0, [], k + 1, [{ text: b[k], changed: false }]));
        added++;
      }
    }
  }
  return { a, b, aFinalNewline: aNl, bFinalNewline: bNl, runs, rows, changed, added, removed, identical: runs.every((x) => x.kind === "equal") };
}

const range = (start: number, count: number) => (count === 1 ? String(start) : `${start},${count}`);

export function unifiedPatch(c: Comparison, nameA: string, nameB: string): string {
  if (c.identical) return "";
  const ops: { op: string; a: number; b: number }[] = [];
  for (const run of c.runs) {
    if (run.kind === "equal") for (let k = 0; k < run.aEnd - run.aStart; k++) ops.push({ op: " ", a: run.aStart + k, b: run.bStart + k });
    else if (run.kind === "delete") for (let k = run.aStart; k < run.aEnd; k++) ops.push({ op: "-", a: k, b: -1 });
    else for (let k = run.bStart; k < run.bEnd; k++) ops.push({ op: "+", a: -1, b: k });
  }
  let s = `--- a/${nameA}\n+++ b/${nameB}\n`;
  let i = 0;
  while (i < ops.length) {
    while (i < ops.length && ops[i].op === " ") i++;
    if (i >= ops.length) break;
    const start = Math.max(0, i - CONTEXT);
    let end = i;
    for (;;) {
      while (end < ops.length && ops[end].op !== " ") end++;
      let gap = end;
      while (gap < ops.length && ops[gap].op === " ") gap++;
      if (gap < ops.length && gap - end <= 2 * CONTEXT) {
        end = gap;
        continue;
      }
      end = Math.min(ops.length, end + CONTEXT);
      break;
    }
    let aStart = -1;
    let bStart = -1;
    let aCount = 0;
    let bCount = 0;
    let aBefore = 0;
    let bBefore = 0;
    for (let k = 0; k < start; k++) {
      if (ops[k].op !== "+") aBefore++;
      if (ops[k].op !== "-") bBefore++;
    }
    for (let k = start; k < end; k++) {
      if (ops[k].op !== "+") {
        if (aStart < 0) aStart = ops[k].a;
        aCount++;
      }
      if (ops[k].op !== "-") {
        if (bStart < 0) bStart = ops[k].b;
        bCount++;
      }
    }
    s += `@@ -${range(aCount === 0 ? aBefore : aStart + 1, aCount)} +${range(bCount === 0 ? bBefore : bStart + 1, bCount)} @@\n`;
    for (let k = start; k < end; k++) {
      const { op, a: ai, b: bi } = ops[k];
      s += op + (op === "+" ? c.b[bi] : c.a[ai]) + "\n";
      const noNewline =
        op === "-" ? ai === c.a.length - 1 && !c.aFinalNewline :
        op === "+" ? bi === c.b.length - 1 && !c.bFinalNewline :
        (ai === c.a.length - 1 && !c.aFinalNewline) || (bi === c.b.length - 1 && !c.bFinalNewline);
      if (noNewline) s += "\\ No newline at end of file\n";
    }
    i = end;
  }
  return s;
}

export function escapeHtml(text: string): string {
  let s = "";
  for (const ch of text.split("")) {
    switch (ch) {
      case "&": s += "&amp;"; break;
      case "<": s += "&lt;"; break;
      case ">": s += "&gt;"; break;
      case '"': s += "&quot;"; break;
      case "'": s += "&#39;"; break;
      default: s += ch;
    }
  }
  return s;
}

const CSS =
  ":root{color-scheme:light dark;--bg:#fbf9f6;--fg:#1d1a24;--muted:#6b6577;--line:#e7e2ec;--a:#fde8ec;--a-strong:#f6b8c4;--b:#dcf7ec;--b-strong:#9fe5c8;--tag:#6d4aff}\n" +
  "@media (prefers-color-scheme:dark){:root{--bg:#16141b;--fg:#ece8f3;--muted:#a39bb2;--line:#2c2833;--a:#3a1f27;--a-strong:#6e2e3e;--b:#143128;--b-strong:#1f6048;--tag:#a993ff}}\n" +
  '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,"Segoe UI",Tahoma,"Noto Sans Arabic",sans-serif}\n' +
  "header,footer{padding:16px 20px}h1{margin:0 0 6px;font-size:22px}.files{margin:0 0 4px}.stats,footer{color:var(--muted);margin:0}\n" +
  ".tag{display:inline-block;min-width:1.6em;text-align:center;border-radius:6px;background:var(--tag);color:#fff;font-weight:700;font-size:13px}\n" +
  'main{overflow-x:auto;padding:0 20px}table{width:100%;border-collapse:collapse;table-layout:fixed;font:13px/1.45 ui-monospace,Consolas,"Cascadia Mono","Courier New",monospace}\n' +
  "col.n{width:4.5em}th{text-align:start;color:var(--muted);font-weight:600;border-bottom:1px solid var(--line);padding:4px 8px}\n" +
  "td{vertical-align:top;padding:1px 8px;white-space:pre-wrap;overflow-wrap:anywhere;border-bottom:1px solid var(--line)}\n" +
  "td.n{color:var(--muted);text-align:end;user-select:none}td.a{background:var(--a)}td.b{background:var(--b)}td.none{background:repeating-linear-gradient(135deg,transparent 0 6px,var(--line) 6px 7px)}\n" +
  "del{background:var(--a-strong);text-decoration:line-through;border-radius:3px}ins{background:var(--b-strong);text-decoration:none;border-radius:3px}\n" +
  "tr.gap td{text-align:center;color:var(--muted);background:var(--line);font-style:italic}\n";

function cell(number: number, pieces: Piece[], mark: string, side: string | null): string {
  let s = '<td class="n">';
  if (number > 0) s += String(number);
  s += '</td><td dir="auto"';
  if (number === 0) s += ' class="none"';
  else if (side !== null) s += ` class="${side}"`;
  s += ">";
  for (const p of pieces) s += p.changed ? `<${mark}>${escapeHtml(p.text)}</${mark}>` : escapeHtml(p.text);
  return s + "</td>";
}

export function comparisonHtml(c: Comparison, nameA: string, nameB: string, language: ReportLanguage, o: CompareOptions = {}): string {
  const S = (k: string, ...a: (string | number)[]) => rs(language, `compare.${k}`, ...a);
  const dir = language === "ar" ? "rtl" : "ltr";
  let s = `<!DOCTYPE html>\n<html lang="${language}" dir="${dir}">\n<head>\n<meta charset="utf-8">\n`;
  s += '<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="generator" content="DropFlow">\n';
  s += `<title>${escapeHtml(S("title"))} — ${escapeHtml(nameA)} ↔ ${escapeHtml(nameB)}</title>\n`;
  s += `<style>\n${CSS}</style>\n</head>\n<body>\n<header>\n`;
  s += `<h1>${escapeHtml(S("title"))}</h1>\n`;
  s += `<p class="files"><span class="tag">A</span> <bdi>${escapeHtml(nameA)}</bdi> <span class="tag">B</span> <bdi>${escapeHtml(nameB)}</bdi></p>\n`;
  s += `<p class="stats">${escapeHtml(c.identical ? S("identical") : S("stats", c.changed, c.added, c.removed))}`;
  if (o.ignoreWhitespace) s += ` · ${escapeHtml(S("ignoredSpace"))}`;
  if (o.ignoreCase) s += ` · ${escapeHtml(S("ignoredCase"))}`;
  s += '</p>\n</header>\n<main>\n<table>\n<colgroup><col class="n"><col><col class="n"><col></colgroup>\n';
  s += '<thead><tr><th class="n">#</th><th>A</th><th class="n">#</th><th>B</th></tr></thead>\n<tbody>\n';
  for (const r of c.rows) {
    if (r.kind === "gap") {
      s += `<tr class="gap"><td colspan="4">${escapeHtml(S("gap", r.hidden))}</td></tr>\n`;
      continue;
    }
    const cls = r.kind === "changed" ? "chg" : r.kind === "deleted" ? "del" : r.kind === "inserted" ? "ins" : "eq";
    s += `<tr class="${cls}">`;
    s += cell(r.leftNumber, r.left, "del", r.kind === "changed" || r.kind === "deleted" ? "a" : null);
    s += cell(r.rightNumber, r.right, "ins", r.kind === "changed" || r.kind === "inserted" ? "b" : null);
    s += "</tr>\n";
  }
  s += `</tbody>\n</table>\n</main>\n<footer>${escapeHtml(S("privacy"))}</footer>\n</body>\n</html>\n`;
  return s;
}
