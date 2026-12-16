// SPDX-License-Identifier: GPL-3.0-or-later
// Text utilities that know Arabic: counting with Intl.Segmenter, case styles, cleaning (tatweel, tashkeel, invisible
// characters), line tools with Intl.Collator, digit sets and reversal by grapheme (a letter with its marks stays whole).

// ---- counting ---------------------------------------------------------------------------------------------------------------

export type TextStats = {
  characters: number; // user-perceived characters (graphemes)
  charactersNoSpaces: number;
  words: number;
  sentences: number;
  paragraphs: number;
  lines: number;
  arabicWords: number;
  readingMinutes: number;
  speakingMinutes: number;
};

/** Reading speed (words per minute) used for the estimate: 200 for English, 150 for Arabic text (published averages vary). */
export const READING_WPM = { latin: 200, arabic: 150 } as const;
export const SPEAKING_WPM = 130;

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function graphemes(s: string, locale = "en"): string[] {
  return [...new Intl.Segmenter(locale, { granularity: "grapheme" }).segment(s)].map((x) => x.segment);
}

export function wordList(s: string, locale = "en"): string[] {
  return [...new Intl.Segmenter(locale, { granularity: "word" }).segment(s)].filter((x) => x.isWordLike).map((x) => x.segment);
}

export function textStats(s: string, locale = "en"): TextStats {
  const g = graphemes(s, locale);
  const words = wordList(s, locale);
  const arabicWords = words.filter((w) => ARABIC.test(w)).length;
  const sentences = s.trim() ? [...new Intl.Segmenter(locale, { granularity: "sentence" }).segment(s)].filter((x) => /[\p{L}\p{N}]/u.test(x.segment)).length : 0;
  const wpm = arabicWords > words.length / 2 ? READING_WPM.arabic : READING_WPM.latin;
  return {
    characters: g.length,
    charactersNoSpaces: g.filter((c) => !/^\s+$/u.test(c)).length,
    words: words.length,
    sentences,
    paragraphs: s.split(/\n\s*\n/).filter((p) => p.trim()).length,
    lines: s ? s.split(/\r?\n/).length : 0,
    arabicWords,
    readingMinutes: words.length / wpm,
    speakingMinutes: words.length / SPEAKING_WPM,
  };
}

/** The most frequent words (case-folded, Arabic diacritics ignored), skipping words shorter than `minLength`. */
export function topWords(s: string, n = 10, minLength = 3, locale = "en"): [string, number][] {
  const counts = new Map<string, number>();
  for (const w of wordList(s, locale)) {
    const k = stripDiacritics(w).toLocaleLowerCase(locale);
    if ([...k].length < minLength) continue;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n);
}

// ---- case -------------------------------------------------------------------------------------------------------------------

export type CaseStyle = "upper" | "lower" | "title" | "sentence" | "camel" | "pascal" | "snake" | "kebab" | "constant" | "dot" | "alternating";

const SMALL = new Set("a an and as at but by for in nor of on or per the to vs via".split(" "));

/** Words of an identifier or phrase: splits on spaces/punctuation and on camelCase / ABCWord boundaries. */
export function identifierWords(s: string): string[] {
  return s
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

export function convertCase(s: string, style: CaseStyle, locale = "en"): string {
  const lower = (x: string) => x.toLocaleLowerCase(locale);
  const upper = (x: string) => x.toLocaleUpperCase(locale);
  const cap = (w: string) => (w ? upper(w[0]) + lower(w.slice(1)) : w);
  switch (style) {
    case "upper":
      return upper(s);
    case "lower":
      return lower(s);
    case "title": {
      let first = true;
      return s.replace(/[\p{L}\p{N}'\u2019]+/gu, (w) => {
        const out = !first && SMALL.has(lower(w)) ? lower(w) : cap(w);
        first = false;
        return out;
      });
    }
    case "sentence":
      return lower(s).replace(/(^\s*|[.!?\u061F]\s+|\n\s*)(\p{L})/gu, (_, p: string, c: string) => p + upper(c));
    case "alternating": {
      let k = 0;
      return [...s].map((c) => (/\p{L}/u.test(c) ? (k++ % 2 ? upper(c) : lower(c)) : c)).join("");
    }
  }
  // identifier styles work line by line so a list of names stays a list
  return s
    .split("\n")
    .map((line) => {
      const w = identifierWords(line);
      if (!w.length) return line;
      switch (style) {
        case "camel":
          return lower(w[0]) + w.slice(1).map(cap).join("");
        case "pascal":
          return w.map(cap).join("");
        case "snake":
          return w.map(lower).join("_");
        case "kebab":
          return w.map(lower).join("-");
        case "constant":
          return w.map(upper).join("_");
        case "dot":
          return w.map(lower).join(".");
      }
      return line;
    })
    .join("\n");
}

// ---- cleaning ---------------------------------------------------------------------------------------------------------------

export type CleanOptions = {
  trimLines: boolean;
  collapseSpaces: boolean;
  removeEmptyLines: boolean;
  collapseEmptyLines: boolean;
  smartQuotes: boolean;
  invisible: boolean; // zero-width space, BOM, soft hyphen, word joiner, bidi controls
  keepZwnj: boolean; // U+200C is part of Persian/Urdu spelling
  nbsp: boolean;
  tabs: boolean;
  tatweel: boolean;
  diacritics: boolean;
  lineBreaks: boolean; // join all lines into one paragraph
};

export const ARABIC_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u08D3-\u08FF]/g;
export const stripDiacritics = (s: string) => s.replace(ARABIC_DIACRITICS, "");
const INVISIBLE = /[\u200B\u200D\u2060\uFEFF\u00AD\u200E\u200F\u202A-\u202E\u2066-\u2069\u180E]/g;

export function cleanText(s: string, o: CleanOptions): { text: string; removed: number } {
  let t = s.replace(/\r\n?/g, "\n");
  const before = [...t].length;
  if (o.invisible) {
    t = t.replace(INVISIBLE, "");
    if (!o.keepZwnj) t = t.replace(/\u200C/g, "");
  }
  if (o.tatweel) t = t.replace(/ـ/g, "");
  if (o.diacritics) t = stripDiacritics(t);
  if (o.nbsp) t = t.replace(/[\u00A0\u2007\u202F\u2000-\u200A\u3000]/g, " ");
  if (o.tabs) t = t.replace(/\t/g, " ");
  if (o.smartQuotes) t = t.replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'").replace(/[\u201C\u201D\u201E\u201F\u2033\u00AB\u00BB]/g, '"');
  if (o.collapseSpaces) t = t.replace(/[ \t]{2,}/g, " ");
  if (o.trimLines) t = t.split("\n").map((l) => l.trim()).join("\n");
  if (o.removeEmptyLines) t = t.split("\n").filter((l) => l.trim()).join("\n");
  else if (o.collapseEmptyLines) t = t.replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, "\n\n");
  if (o.lineBreaks) t = t.replace(/\s*\n\s*/g, " ");
  return { text: t, removed: before - [...t].length };
}

// ---- lines ------------------------------------------------------------------------------------------------------------------

export function dedupeLines(s: string, o: { ignoreCase: boolean; trim: boolean; keepEmpty: boolean }, locale = "en"): { text: string; removed: number } {
  const seen = new Set<string>();
  const out: string[] = [];
  let removed = 0;
  for (const line of s.split(/\r?\n/)) {
    if (!line.trim() && o.keepEmpty) {
      out.push(line);
      continue;
    }
    let key = o.trim ? line.trim() : line;
    if (o.ignoreCase) key = key.toLocaleLowerCase(locale);
    if (seen.has(key)) {
      removed++;
      continue;
    }
    seen.add(key);
    out.push(o.trim ? line.trim() : line);
  }
  return { text: out.join("\n"), removed };
}

export type SortMode = "az" | "za" | "length" | "lengthDesc" | "shuffle" | "reverse";

export function sortLines(
  s: string,
  mode: SortMode,
  o: { locale: string; numeric: boolean; ignoreCase: boolean; removeEmpty: boolean },
  random: (n: number) => number = cryptoIndex,
): string {
  let lines = s.split(/\r?\n/);
  if (o.removeEmpty) lines = lines.filter((l) => l.trim());
  const coll = new Intl.Collator(o.locale, { numeric: o.numeric, sensitivity: o.ignoreCase ? "base" : "variant" });
  switch (mode) {
    case "az":
      return [...lines].sort(coll.compare).join("\n");
    case "za":
      return [...lines].sort((a, b) => coll.compare(b, a)).join("\n");
    case "length":
      return [...lines].sort((a, b) => [...a].length - [...b].length || coll.compare(a, b)).join("\n");
    case "lengthDesc":
      return [...lines].sort((a, b) => [...b].length - [...a].length || coll.compare(a, b)).join("\n");
    case "reverse":
      return [...lines].reverse().join("\n");
    case "shuffle": {
      const a = [...lines];
      for (let i = a.length - 1; i > 0; i--) {
        const j = random(i + 1);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a.join("\n");
    }
  }
}

/** Uniform integer in [0, n) from the browser's cryptographic random source (rejection sampling, no modulo bias). */
export function cryptoIndex(n: number): number {
  if (n <= 1) return 0;
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

export type ReverseMode = "characters" | "words" | "lines" | "eachLine";

export function reverseText(s: string, mode: ReverseMode, locale = "en"): string {
  switch (mode) {
    case "characters":
      return graphemes(s, locale).reverse().join("");
    case "eachLine":
      return s
        .split("\n")
        .map((l) => graphemes(l, locale).reverse().join(""))
        .join("\n");
    case "lines":
      return s.split("\n").reverse().join("\n");
    case "words":
      return s
        .split("\n")
        .map((l) => l.split(/(\s+)/).reverse().join(""))
        .join("\n");
  }
}

// ---- digits -----------------------------------------------------------------------------------------------------------------

export type DigitSet = "western" | "arabic" | "persian";
const ZERO: Record<DigitSet, number> = { western: 0x30, arabic: 0x660, persian: 0x6f0 };

/**
 * Converts every digit (0-9, ٠-٩, ۰-۹) to one set. With `separators`, Arabic decimal/thousands signs (٫ ٬) and Western
 * ones (. ,) are switched too, but only between two digits, so normal punctuation is untouched.
 */
export function convertDigits(s: string, to: DigitSet, separators = false): string {
  let t = s.replace(/[0-9\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
    const c = d.charCodeAt(0);
    const v = c <= 0x39 ? c - 0x30 : c <= 0x669 ? c - 0x660 : c - 0x6f0;
    return String.fromCharCode(ZERO[to] + v);
  });
  if (separators) {
    const D = "[0-9\u0660-\u0669\u06F0-\u06F9]";
    if (to === "western") t = t.replace(new RegExp(`(${D})٫(?=${D})`, "g"), "$1.").replace(new RegExp(`(${D})٬(?=${D})`, "g"), "$1,");
    else t = t.replace(new RegExp(`(${D})\\.(?=${D})`, "g"), "$1٫").replace(new RegExp(`(${D}),(?=${D})`, "g"), "$1٬");
  }
  return t;
}

// ---- slugs ------------------------------------------------------------------------------------------------------------------

/** A simple, readable Arabic -> Latin transliteration for URLs (not a scholarly system: ع and ء are dropped). */
const AR_LATIN: Record<string, string> = {
  ا: "a", أ: "a", إ: "i", آ: "aa", ٱ: "a", ب: "b", ت: "t", ث: "th", ج: "j", ح: "h", خ: "kh", د: "d", ذ: "dh", ر: "r", ز: "z",
  س: "s", ش: "sh", ص: "s", ض: "d", ط: "t", ظ: "z", ع: "", غ: "gh", ف: "f", ق: "q", ك: "k", ل: "l", م: "m", ن: "n", ه: "h",
  ة: "a", و: "w", ؤ: "u", ي: "y", ى: "a", ئ: "i", ء: "", پ: "p", چ: "ch", ژ: "zh", گ: "g", ک: "k", ی: "y",
};

export function transliterateArabic(s: string): string {
  return stripDiacritics(s)
    .replace(/ـ/g, "")
    .replace(/[\u0600-\u06FF]/g, (c) => AR_LATIN[c] ?? c);
}

export function slugify(s: string, o: { separator: "-" | "_"; transliterate: boolean; keepUnicode: boolean; maxLength: number; lower: boolean }): string {
  let t = convertDigits(s, "western");
  if (o.transliterate) t = transliterateArabic(t);
  else t = stripDiacritics(t).replace(/ـ/g, "");
  // Latin letters with accents -> plain letters (é -> e); ß, æ, ø handled by name
  t = t.replace(/ß/g, "ss").replace(/æ/gi, "ae").replace(/ø/gi, "o").replace(/đ/gi, "d").replace(/ł/gi, "l");
  t = t.normalize("NFKD").replace(/[\u0300-\u036F]/g, "");
  if (o.lower) t = t.toLowerCase();
  t = t.replace(/&/g, " and ").replace(/['\u2019]/g, "");
  const keep = o.keepUnicode ? /[^\p{L}\p{N}]+/gu : /[^A-Za-z0-9]+/g;
  t = t.replace(keep, o.separator);
  const sep = o.separator === "-" ? "-" : "_";
  t = t.replace(new RegExp(`\\${sep}+`, "g"), sep).replace(new RegExp(`^\\${sep}|\\${sep}$`, "g"), "");
  if (o.maxLength > 0 && t.length > o.maxLength) {
    t = t.slice(0, o.maxLength);
    const cut = t.lastIndexOf(sep);
    if (cut > o.maxLength / 2) t = t.slice(0, cut);
    t = t.replace(new RegExp(`\\${sep}$`), "");
  }
  return t;
}

// ---- "fancy" letters --------------------------------------------------------------------------------------------------------

export type FancyStyle =
  | "bold" | "italic" | "boldItalic" | "sans" | "sansBold" | "sansItalic" | "monospace" | "doubleStruck" | "script" | "fraktur" | "circled" | "fullwidth";

/** First code point of A, a and 0 in each style (Unicode Mathematical Alphanumeric Symbols, U+1D400 block). */
const FANCY: Record<FancyStyle, { A: number; a: number; d?: number }> = {
  bold: { A: 0x1d400, a: 0x1d41a, d: 0x1d7ce },
  italic: { A: 0x1d434, a: 0x1d44e },
  boldItalic: { A: 0x1d468, a: 0x1d482 },
  script: { A: 0x1d49c, a: 0x1d4b6 },
  fraktur: { A: 0x1d504, a: 0x1d51e },
  doubleStruck: { A: 0x1d538, a: 0x1d552, d: 0x1d7d8 },
  sans: { A: 0x1d5a0, a: 0x1d5ba, d: 0x1d7e2 },
  sansBold: { A: 0x1d5d4, a: 0x1d5ee, d: 0x1d7ec },
  sansItalic: { A: 0x1d608, a: 0x1d622 },
  monospace: { A: 0x1d670, a: 0x1d68a, d: 0x1d7f6 },
  circled: { A: 0x24b6, a: 0x24d0 },
  fullwidth: { A: 0xff21, a: 0xff41, d: 0xff10 },
};

/** Letters that were encoded earlier and are "holes" in the block (U+1D455 is empty: italic h is U+210E, and so on). */
const HOLES: Partial<Record<FancyStyle, Record<string, number>>> = {
  italic: { h: 0x210e },
  script: { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 },
  fraktur: { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 },
  doubleStruck: { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 },
};

export function fancyText(s: string, style: FancyStyle): string {
  const f = FANCY[style];
  const holes = HOLES[style] ?? {};
  return [...s]
    .map((ch) => {
      if (holes[ch]) return String.fromCodePoint(holes[ch]);
      const c = ch.charCodeAt(0);
      if (c >= 65 && c <= 90) return String.fromCodePoint(f.A + c - 65);
      if (c >= 97 && c <= 122) return String.fromCodePoint(f.a + c - 97);
      if (c >= 48 && c <= 57) {
        if (style === "circled") return c === 48 ? "⓪" : String.fromCodePoint(0x2460 + c - 49);
        if (f.d) return String.fromCodePoint(f.d + c - 48);
      }
      if (style === "fullwidth" && c > 32 && c < 127) return String.fromCodePoint(0xff01 + c - 33);
      if (style === "fullwidth" && c === 32) return "\u3000";
      return ch;
    })
    .join("");
}

export const FANCY_STYLES = Object.keys(FANCY) as FancyStyle[];
