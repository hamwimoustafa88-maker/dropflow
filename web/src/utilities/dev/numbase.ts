// SPDX-License-Identifier: GPL-3.0-or-later
// Whole numbers of any size between bases 2 and 36 (BigInt, so 40-digit IDs stay exact).

const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const PREFIX: Record<number, RegExp> = { 2: /^0b/i, 8: /^0o/i, 16: /^0x/i };

/** Parses a whole number written in `base` (spaces, '_' and ',' between digits allowed; 0x/0b/0o prefixes accepted). */
export function parseBig(text: string, base: number): bigint {
  if (base < 2 || base > 36) throw new Error("base");
  let s = text.trim().replace(/[\s_,]/g, "").toLowerCase();
  let negative = false;
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) s = s.slice(1);
  if (PREFIX[base]) s = s.replace(PREFIX[base], "");
  if (!s) throw new Error("empty");
  const b = BigInt(base);
  let n = BigInt(0);
  for (const c of s) {
    const d = DIGITS.indexOf(c);
    if (d < 0 || d >= base) throw new Error(`digit:${c}`);
    n = n * b + BigInt(d);
  }
  return negative ? -n : n;
}

export function formatBig(n: bigint, base: number, upper = false): string {
  if (base < 2 || base > 36) throw new Error("base");
  const out = n.toString(base);
  return upper ? out.toUpperCase() : out;
}

/** Groups digits from the right (4 for binary/hex, 3 otherwise) with a space, for reading. */
export function groupDigits(s: string, size: number): string {
  const neg = s.startsWith("-");
  const d = neg ? s.slice(1) : s;
  const parts: string[] = [];
  for (let i = d.length; i > 0; i -= size) parts.unshift(d.slice(Math.max(0, i - size), i));
  return (neg ? "-" : "") + parts.join(" ");
}

export const COMMON_BASES = [2, 8, 10, 16, 36] as const;
