// SPDX-License-Identifier: GPL-3.0-or-later
// Random numbers, picks from a list and dice, all from crypto.getRandomValues with rejection sampling (no modulo bias).

/** Uniform integer in [min, max] (both included), up to 2^53 wide. */
export function randomInt(min: number, max: number, bytes: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): number {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min) throw new Error("range");
  const span = max - min + 1;
  if (span === 1) return min;
  const bits = Math.ceil(Math.log2(span));
  const nbytes = Math.ceil(bits / 8);
  for (;;) {
    const b = bytes(nbytes);
    let v = 0;
    for (const x of b) v = v * 256 + x;
    v = v % 2 ** bits; // keep exactly `bits` random bits, then reject values outside the span
    if (v < span) return min + v;
  }
}

export function randomInts(min: number, max: number, count: number, unique: boolean): number[] {
  if (unique && count > max - min + 1) throw new Error("tooMany");
  const out: number[] = [];
  const seen = new Set<number>();
  while (out.length < count) {
    const v = randomInt(min, max);
    if (unique && seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

/** `count` items, without repeats unless `repeat` (Fisher-Yates on a copy). */
export function pickFrom<T>(items: readonly T[], count: number, repeat: boolean): T[] {
  if (!items.length) return [];
  if (repeat) return Array.from({ length: count }, () => items[randomInt(0, items.length - 1)]);
  const a = [...items];
  const n = Math.min(count, a.length);
  for (let i = 0; i < n; i++) {
    const j = randomInt(i, a.length - 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

export type DiceRoll = { notation: string; rolls: number[]; modifier: number; total: number };

/** "2d6", "d20", "3d8+2", "4d6-1": up to 100 dice of 2 to 1000 sides. */
export function rollDice(notation: string): DiceRoll {
  const m = /^\s*(\d*)\s*[dD\u062F]\s*(\d+)\s*(?:([+-])\s*(\d+))?\s*$/.exec(notation);
  if (!m) throw new Error("notation");
  const count = m[1] ? Number(m[1]) : 1;
  const sides = Number(m[2]);
  if (count < 1 || count > 100 || sides < 2 || sides > 1000) throw new Error("range");
  const modifier = m[3] ? (m[3] === "-" ? -1 : 1) * Number(m[4]) : 0;
  const rolls = Array.from({ length: count }, () => randomInt(1, sides));
  return { notation: `${count}d${sides}${modifier ? (modifier > 0 ? `+${modifier}` : modifier) : ""}`, rolls, modifier, total: rolls.reduce((a, b) => a + b, 0) + modifier };
}
