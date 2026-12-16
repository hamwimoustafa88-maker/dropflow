// SPDX-License-Identifier: GPL-3.0-or-later
// Passwords and passphrases from the browser's cryptographic random source, and a strength estimate that looks for the
// patterns people actually use (common passwords, words, keyboard rows, sequences, repeats, years). Nothing is sent
// anywhere: there is no "has it been leaked" lookup, because that would need the network.
import { cryptoIndex } from "./text-tools";
import { ARABIC_WORDS, ENGLISH_WORDS } from "./wordlists";

export const SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!#$%&()*+,-./:;<=>?@[]^_{|}~",
} as const;
export type SetName = keyof typeof SETS;
/** Characters people confuse when reading or typing a password from paper. */
export const LOOK_ALIKES = "Il1|O0oB8S5Z2";

export type PasswordOptions = { length: number; sets: SetName[]; excludeLookAlikes: boolean; exclude: string; eachSet: boolean };

export function passwordPool(o: PasswordOptions): string[] {
  const banned = new Set([...(o.excludeLookAlikes ? LOOK_ALIKES : ""), ...o.exclude]);
  return o.sets.map((s) => [...SETS[s]].filter((c) => !banned.has(c)).join("")).filter(Boolean);
}

/** Bits of entropy of a password made with these options (exact when `eachSet` is off; a close upper bound when on). */
export function passwordEntropy(o: PasswordOptions): number {
  const size = passwordPool(o).join("").length;
  return size > 1 ? o.length * Math.log2(size) : 0;
}

export function generatePassword(o: PasswordOptions, rnd: (n: number) => number = cryptoIndex): string {
  const groups = passwordPool(o);
  const all = groups.join("");
  if (!all || o.length < 1) throw new Error("empty");
  for (let attempt = 0; attempt < 1000; attempt++) {
    const chars = Array.from({ length: o.length }, () => all[rnd(all.length)]);
    // rejection keeps the distribution uniform over the passwords that contain every chosen set
    if (!o.eachSet || o.length < groups.length || groups.every((g) => chars.some((c) => g.includes(c)))) return chars.join("");
  }
  throw new Error("empty");
}

// ---- passphrases ------------------------------------------------------------------------------------------------------------

export type PassphraseOptions = { words: number; language: "en" | "ar"; separator: string; capitalize: boolean; addNumber: boolean };

export function wordList(language: "en" | "ar"): readonly string[] {
  return language === "ar" ? ARABIC_WORDS : ENGLISH_WORDS;
}

export function passphraseEntropy(o: PassphraseOptions): number {
  return o.words * Math.log2(wordList(o.language).length) + (o.addNumber ? Math.log2(100) : 0);
}

export function generatePassphrase(o: PassphraseOptions, rnd: (n: number) => number = cryptoIndex): string {
  const list = wordList(o.language);
  const words = Array.from({ length: o.words }, () => {
    const w = list[rnd(list.length)];
    return o.capitalize && o.language === "en" ? w[0].toUpperCase() + w.slice(1) : w;
  });
  if (o.addNumber) words.splice(rnd(words.length + 1), 0, String(rnd(100)));
  return words.join(o.separator);
}

// ---- strength ---------------------------------------------------------------------------------------------------------------

/** Very common passwords (from public breach statistics), lower case. */
const COMMON = new Set(
  (
    "123456 password 123456789 12345678 12345 qwerty 1234567 111111 1234567890 123123 abc123 1234 password1 iloveyou 1q2w3e4r " +
    "000000 qwerty123 zaq12wsx dragon sunshine princess letmein 654321 monkey 27653 1qaz2wsx 123321 qwertyuiop superman asdfghjkl " +
    "football baseball welcome admin admin123 login master hello freedom whatever qazwsx trustno1 passw0rd starwars shadow michael " +
    "jennifer jordan23 hunter hunter2 ashley bailey charlie donald loveme mustang access batman flower 666666 7777777 121212 " +
    "secret computer internet samsung google apple iphone love lovely angel angels summer winter spring autumn soccer killer " +
    "pokemon naruto chocolate cookie cheese pepper ginger orange banana purple yellow silver golden diamond matrix ninja " +
    "biteme fuckyou 112233 159753 987654321 147258369 asdf asdf1234 zxcvbnm 1q2w3e qweasd p@ssw0rd p@ssword pass1234 test test123 " +
    "changeme default guest user root toor administrator welcome1 welcome123 india pakistan lebanon beirut dubai riyadh cairo " +
    "habibi bismillah allah mohamed mohammed muhammad ahmed ali omar fatima mariam yasmin"
  ).split(" "),
);

const WORDS = new Set([...COMMON, ...ENGLISH_WORDS.filter((w) => w.length >= 4)]);
const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "!@#$%^&*()", "qwertzuiop", "azertyuiop", "1qaz2wsx3edc", "abcdefghijklmnopqrstuvwxyz"];
const LEET: Record<string, string> = { "4": "a", "@": "a", "8": "b", "3": "e", "6": "g", "1": "i", "!": "i", "0": "o", "5": "s", $: "s", "7": "t", "+": "t", "2": "z" };

export type StrengthFinding = "common" | "word" | "sequence" | "keyboard" | "repeat" | "year" | "date" | "short" | "oneClass";

export type Strength = {
  bits: number; // estimated
  score: 0 | 1 | 2 | 3 | 4;
  findings: StrengthFinding[];
  offlineSeconds: number; // fast offline attack, 10^10 guesses per second
  onlineSeconds: number; // throttled online attack, 10 guesses per second
};

function poolSize(p: string): number {
  let n = 0;
  if (/[a-z]/.test(p)) n += 26;
  if (/[A-Z]/.test(p)) n += 26;
  if (/[0-9]/.test(p)) n += 10;
  if (/[!-/:-@[-`{-~ ]/.test(p)) n += 33;
  if (/[\u0600-\u06FF]/.test(p)) n += 40;
  if (/[^ -~\u0600-\u06FF]/.test(p)) n += 100;
  return Math.max(n, 1);
}

export function checkStrength(password: string): Strength {
  const chars = [...password];
  const len = chars.length;
  const pool = poolSize(password);
  const findings = new Set<StrengthFinding>();
  if (!len) return { bits: 0, score: 0, findings: [], offlineSeconds: 0, onlineSeconds: 0 };
  const lower = password.toLowerCase();
  const plain = [...lower].map((c) => LEET[c] ?? c).join("");
  if (COMMON.has(lower) || COMMON.has(plain) || COMMON.has(plain.replace(/\d+$/, "")) || COMMON.has(lower.replace(/[\d!@#$%^&*.]+$/, ""))) {
    findings.add("common");
    const bits = Math.log2(1000) + (lower !== plain ? 1 : 0) + Math.log2(Math.max(1, len - plain.replace(/\d+$/, "").length + 1));
    return finish(bits, findings, len);
  }
  // bits per position: a covered position costs little; the pattern's own cost is added once
  const covered = new Array<boolean>(len).fill(false);
  let patternBits = 0;
  const cover = (start: number, end: number, bits: number, f: StrengthFinding) => {
    if (covered.slice(start, end).every(Boolean)) return;
    for (let i = start; i < end; i++) covered[i] = true;
    patternBits += bits;
    findings.add(f);
  };
  // dictionary words (4+ letters), longest first
  const plainChars = [...plain];
  for (let size = Math.min(len, 12); size >= 4; size--)
    for (let i = 0; i + size <= len; i++) {
      const w = plainChars.slice(i, i + size).join("");
      if (WORDS.has(w)) cover(i, i + size, Math.log2(WORDS.size) + (password.slice(i, i + size) !== w ? 1 : 0), "word");
    }
  // keyboard rows and alphabet / digit runs (forwards or backwards), 3+ long
  for (let i = 0; i < len; i++) {
    for (let j = len; j >= i + 3; j--) {
      const s = lower.slice(i, j);
      const rev = [...s].reverse().join("");
      const row = ROWS.find((r) => r.includes(s) || r.includes(rev));
      if (row) {
        cover(i, j, Math.log2(ROWS.length * 20) + 1, row === ROWS[3] || row === ROWS[8] ? "sequence" : "keyboard");
        break;
      }
    }
  }
  // repeats: aaaa, abcabc
  for (const m of lower.matchAll(/(.+?)\1{2,}|(.{2,})\2+/g)) {
    const start = m.index!;
    cover(start, start + m[0].length, Math.log2(pool) * (m[1] ?? m[2]).length + Math.log2(m[0].length), "repeat");
  }
  // years and dates
  for (const m of password.matchAll(/(19|20)\d\d/g)) cover(m.index!, m.index! + 4, Math.log2(150), "year");
  for (const m of password.matchAll(/\b\d{1,2}[./-]?\d{1,2}[./-]?(\d{2}|\d{4})\b/g)) if (m[0].length >= 6) cover(m.index!, m.index! + m[0].length, Math.log2(365 * 100), "date");
  const free = covered.filter((c) => !c).length;
  const bits = free * Math.log2(pool) + patternBits;
  if (len < 8) findings.add("short");
  if (pool <= 26 || /^\d+$/.test(password)) findings.add("oneClass");
  return finish(bits, findings, len);
}

function finish(bits: number, findings: Set<StrengthFinding>, len: number): Strength {
  const b = Math.max(0, Math.min(bits, len * 8));
  const guesses = 2 ** b / 2; // on average half the space
  const score = (b < 28 ? 0 : b < 36 ? 1 : b < 60 ? 2 : b < 80 ? 3 : 4) as Strength["score"];
  return { bits: b, score, findings: [...findings], offlineSeconds: guesses / 1e10, onlineSeconds: guesses / 10 };
}

/** A duration as the largest sensible unit: [value, unit]. */
export function humanDuration(seconds: number): [number, "instant" | "seconds" | "minutes" | "hours" | "days" | "years" | "centuries"] {
  if (seconds < 1) return [0, "instant"];
  if (seconds < 60) return [Math.round(seconds), "seconds"];
  if (seconds < 3600) return [Math.round(seconds / 60), "minutes"];
  if (seconds < 86400) return [Math.round(seconds / 3600), "hours"];
  if (seconds < 31557600) return [Math.round(seconds / 86400), "days"];
  if (seconds < 31557600 * 100) return [Math.round(seconds / 31557600), "years"];
  return [Math.min(1e9, Math.round(seconds / 3155760000)), "centuries"];
}
