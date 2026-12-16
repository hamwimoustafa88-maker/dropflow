// SPDX-License-Identifier: GPL-3.0-or-later
// Text diff: Myers' O(ND) algorithm on lines, then on words inside changed lines, and a unified .patch writer
// (the format `git apply` / `patch -p1` read).

export type Op = { op: "eq" | "del" | "ins"; text: string; a?: number; b?: number }; // a/b = 0-based line numbers

/** Above this many differences the middle is reported as one replacement (keeps memory bounded on unrelated texts). */
export const MAX_EDIT_DISTANCE = 2000;

export function diffSeq(a: readonly string[], b: readonly string[]): Op[] {
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const head: Op[] = a.slice(0, pre).map((text, i) => ({ op: "eq", text, a: i, b: i }));
  const tail: Op[] = a.slice(a.length - suf).map((text, i) => ({ op: "eq", text, a: a.length - suf + i, b: b.length - suf + i }));
  const A = a.slice(pre, a.length - suf);
  const B = b.slice(pre, b.length - suf);
  return [...head, ...middle(A, B, pre), ...tail];
}

function middle(a: readonly string[], b: readonly string[], off: number): Op[] {
  const n = a.length;
  const m = b.length;
  const replaceAll = (): Op[] => [
    ...a.map((text, i): Op => ({ op: "del", text, a: off + i })),
    ...b.map((text, i): Op => ({ op: "ins", text, b: off + i })),
  ];
  if (!n || !m) return replaceAll();
  const max = Math.min(n + m, MAX_EDIT_DISTANCE);
  const size = 2 * max + 3;
  const v = new Int32Array(size);
  const o = max + 1;
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(o - d - 1, o + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[o + k - 1] < v[o + k + 1]) ? v[o + k + 1] : v[o + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[o + k] = x;
      if (x >= n && y >= m) return backtrack(trace, a, b, off, d);
    }
  }
  return replaceAll();
}

function backtrack(trace: Int32Array[], a: readonly string[], b: readonly string[], off: number, dEnd: number): Op[] {
  const out: Op[] = [];
  let x = a.length;
  let y = b.length;
  for (let d = dEnd; d > 0; d--) {
    const vd = trace[d]; // values of V before step d, indexed k + d + 1
    const at = (k: number) => vd[k + d + 1];
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) out.push({ op: "eq", text: a[--x], a: off + x, b: off + --y });
    if (prevK === k + 1) out.push({ op: "ins", text: b[--y], b: off + y });
    else out.push({ op: "del", text: a[--x], a: off + x });
  }
  while (x > 0 && y > 0) out.push({ op: "eq", text: a[--x], a: off + x, b: off + --y });
  return out.reverse();
}

export function splitLines(text: string): string[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export function diffLines(a: string, b: string, opts: { ignoreSpace?: boolean; ignoreCase?: boolean } = {}): Op[] {
  const A = splitLines(a);
  const B = splitLines(b);
  if (!opts.ignoreSpace && !opts.ignoreCase) return diffSeq(A, B);
  const norm = (s: string) => {
    let t = opts.ignoreSpace ? s.replace(/\s+/g, " ").trim() : s;
    if (opts.ignoreCase) t = t.toLowerCase();
    return t;
  };
  // diff the normalised lines, then show the real text
  return diffSeq(A.map(norm), B.map(norm)).map((op) => ({ ...op, text: op.op === "ins" ? B[op.b!] : A[op.a!] }));
}

/** Words, spaces and punctuation as separate tokens, so a word diff never splits inside a word. */
export const wordTokens = (s: string): string[] => s.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? [];

export type Piece = { text: string; changed: boolean };

/** Word-level view of one removed line against one added line. */
export function wordDiff(oldLine: string, newLine: string): { old: Piece[]; new: Piece[] } {
  const ops = diffSeq(wordTokens(oldLine), wordTokens(newLine));
  return {
    old: ops.filter((o) => o.op !== "ins").map((o) => ({ text: o.text, changed: o.op === "del" })),
    new: ops.filter((o) => o.op !== "del").map((o) => ({ text: o.text, changed: o.op === "ins" })),
  };
}

export function diffSummary(ops: readonly Op[]): { added: number; removed: number; same: number } {
  return {
    added: ops.filter((o) => o.op === "ins").length,
    removed: ops.filter((o) => o.op === "del").length,
    same: ops.filter((o) => o.op === "eq").length,
  };
}

/** Unified diff text with `context` lines around each change; "" when the texts are equal. */
export function unifiedPatch(oldText: string, newText: string, oldName = "a/original.txt", newName = "b/changed.txt", context = 3): string {
  // A last line without a line break differs from the same line with one: mark it so the diff sees the difference.
  const lines = (t: string) => {
    const l = splitLines(t);
    if (l.length && !t.endsWith("\n")) l[l.length - 1] += NO_EOL;
    return l;
  };
  const ops = diffSeq(lines(oldText), lines(newText));
  if (ops.every((o) => o.op === "eq")) return "";
  const changes = ops.map((o, i) => (o.op === "eq" ? -1 : i)).filter((i) => i >= 0);
  const hunks: [number, number][] = [];
  for (const i of changes) {
    const from = Math.max(0, i - context);
    const to = Math.min(ops.length - 1, i + context);
    const last = hunks[hunks.length - 1];
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
    else hunks.push([from, to]);
  }
  const range = (start: number, count: number) => (count === 1 ? `${start}` : `${start},${count}`);
  let out = `--- ${oldName}\n+++ ${newName}\n`;
  for (const [from, to] of hunks) {
    const slice = ops.slice(from, to + 1);
    const countA = slice.filter((o) => o.op !== "ins").length;
    const countB = slice.filter((o) => o.op !== "del").length;
    const startA = countA === 0 ? beforeA(ops, from) : slice.find((o) => o.a !== undefined)!.a! + 1;
    const startB = countB === 0 ? beforeB(ops, from) : slice.find((o) => o.b !== undefined)!.b! + 1;
    out += `@@ -${range(startA, countA)} +${range(startB, countB)} @@\n`;
    for (const o of slice) {
      const bare = o.text.endsWith(NO_EOL);
      out += `${o.op === "eq" ? " " : o.op === "del" ? "-" : "+"}${bare ? o.text.slice(0, -1) : o.text}\n`;
      if (bare) out += "\\ No newline at end of file\n";
    }
  }
  return out;
}

const NO_EOL = "\u0000";

function beforeA(ops: readonly Op[], i: number): number {
  for (let j = i - 1; j >= 0; j--) if (ops[j].a !== undefined) return ops[j].a! + 1;
  return 0;
}
function beforeB(ops: readonly Op[], i: number): number {
  for (let j = i - 1; j >= 0; j--) if (ops[j].b !== undefined) return ops[j].b! + 1;
  return 0;
}
