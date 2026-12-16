// SPDX-License-Identifier: GPL-3.0-or-later
// Myers' O(ND) diff with linear space (middle-snake bisection) on integer ids. Line-by-line port of the Windows SequenceDiff
// (src/DropFlow.Engines.Archive/General/Text/SequenceDiff.cs): same budget, same tie-breaks, same normalised runs.

export type DiffKind = "equal" | "delete" | "insert";

export interface DiffRun {
  kind: DiffKind;
  aStart: number;
  aEnd: number;
  bStart: number;
  bEnd: number;
}

export const DEFAULT_BUDGET = 30_000_000;

export function sequenceDiff(a: readonly number[], b: readonly number[], budget = DEFAULT_BUDGET): DiffRun[] {
  const raw: DiffRun[] = [];
  let left = budget;

  const emit = (kind: DiffKind, a0: number, a1: number, b0: number, b1: number) => {
    if (a0 === a1 && b0 === b1) return;
    raw.push({ kind, aStart: a0, aEnd: a1, bStart: b0, bEnd: b1 });
  };
  const giveUp = (a0: number, a1: number, b0: number, b1: number) => {
    emit("delete", a0, a1, b0, b0);
    emit("insert", a1, a1, b0, b1);
  };

  const run = (a0: number, a1: number, b0: number, b1: number): void => {
    let prefix = 0;
    while (a0 + prefix < a1 && b0 + prefix < b1 && a[a0 + prefix] === b[b0 + prefix]) prefix++;
    if (prefix > 0) emit("equal", a0, a0 + prefix, b0, b0 + prefix);
    a0 += prefix;
    b0 += prefix;
    let suffix = 0;
    while (a0 < a1 - suffix && b0 < b1 - suffix && a[a1 - 1 - suffix] === b[b1 - 1 - suffix]) suffix++;
    middle(a0, a1 - suffix, b0, b1 - suffix);
    if (suffix > 0) emit("equal", a1 - suffix, a1, b1 - suffix, b1);
  };

  const middle = (a0: number, a1: number, b0: number, b1: number): void => {
    if (a0 === a1 && b0 === b1) return;
    if (a0 === a1) {
      emit("insert", a0, a0, b0, b1);
      return;
    }
    if (b0 === b1) {
      emit("delete", a0, a1, b0, b0);
      return;
    }
    bisect(a0, a1, b0, b1);
  };

  const split = (a0: number, a1: number, b0: number, b1: number, x: number, y: number) => {
    run(a0, a0 + x, b0, b0 + y);
    run(a0 + x, a1, b0 + y, b1);
  };

  const bisect = (a0: number, a1: number, b0: number, b1: number): void => {
    const n = a1 - a0;
    const m = b1 - b0;
    const maxD = Math.trunc((n + m + 1) / 2);
    const offset = maxD;
    const length = 2 * maxD + 2;
    const v1 = new Int32Array(length).fill(-1);
    const v2 = new Int32Array(length).fill(-1);
    v1[offset + 1] = 0;
    v2[offset + 1] = 0;
    const delta = n - m;
    const front = delta % 2 !== 0;
    let k1Start = 0;
    let k1End = 0;
    let k2Start = 0;
    let k2End = 0;
    for (let d = 0; d < maxD; d++) {
      for (let k1 = -d + k1Start; k1 <= d - k1End; k1 += 2) {
        if (--left < 0) {
          giveUp(a0, a1, b0, b1);
          return;
        }
        const k1Offset = offset + k1;
        let x1 = k1 === -d || (k1 !== d && v1[k1Offset - 1] < v1[k1Offset + 1]) ? v1[k1Offset + 1] : v1[k1Offset - 1] + 1;
        let y1 = x1 - k1;
        while (x1 < n && y1 < m && a[a0 + x1] === b[b0 + y1]) {
          x1++;
          y1++;
        }
        v1[k1Offset] = x1;
        if (x1 > n) k1End += 2;
        else if (y1 > m) k1Start += 2;
        else if (front) {
          const k2Offset = offset + delta - k1;
          if (k2Offset >= 0 && k2Offset < length && v2[k2Offset] !== -1 && x1 >= n - v2[k2Offset]) {
            split(a0, a1, b0, b1, x1, y1);
            return;
          }
        }
      }
      for (let k2 = -d + k2Start; k2 <= d - k2End; k2 += 2) {
        if (--left < 0) {
          giveUp(a0, a1, b0, b1);
          return;
        }
        const k2Offset = offset + k2;
        let x2 = k2 === -d || (k2 !== d && v2[k2Offset - 1] < v2[k2Offset + 1]) ? v2[k2Offset + 1] : v2[k2Offset - 1] + 1;
        let y2 = x2 - k2;
        while (x2 < n && y2 < m && a[a1 - 1 - x2] === b[b1 - 1 - y2]) {
          x2++;
          y2++;
        }
        v2[k2Offset] = x2;
        if (x2 > n) k2End += 2;
        else if (y2 > m) k2Start += 2;
        else if (!front) {
          const k1Offset = offset + delta - k2;
          if (k1Offset >= 0 && k1Offset < length && v1[k1Offset] !== -1) {
            const x1 = v1[k1Offset];
            const y1 = offset + x1 - k1Offset;
            if (x1 >= n - x2) {
              split(a0, a1, b0, b1, x1, y1);
              return;
            }
          }
        }
      }
    }
    giveUp(a0, a1, b0, b1);
  };

  run(0, a.length, 0, b.length);
  return normalize(raw);
}

function normalize(raw: DiffRun[]): DiffRun[] {
  const result: DiffRun[] = [];
  let i = 0;
  while (i < raw.length) {
    if (raw[i].kind === "equal") {
      const r = { ...raw[i] };
      let end = i + 1;
      while (end < raw.length && raw[end].kind === "equal") {
        r.aEnd = raw[end].aEnd;
        r.bEnd = raw[end].bEnd;
        end++;
      }
      result.push(r);
      i = end;
      continue;
    }
    let aStart = raw[i].aStart;
    let aEnd = raw[i].aStart;
    let bStart = raw[i].bStart;
    let bEnd = raw[i].bStart;
    let j = i;
    while (j < raw.length && raw[j].kind !== "equal") {
      aEnd = Math.max(aEnd, raw[j].aEnd);
      bEnd = Math.max(bEnd, raw[j].bEnd);
      aStart = Math.min(aStart, raw[j].aStart);
      bStart = Math.min(bStart, raw[j].bStart);
      j++;
    }
    if (aEnd > aStart) result.push({ kind: "delete", aStart, aEnd, bStart, bEnd: bStart });
    if (bEnd > bStart) result.push({ kind: "insert", aStart: aEnd, aEnd, bStart, bEnd });
    i = j;
  }
  return result;
}
