// SPDX-License-Identifier: GPL-3.0-or-later
// What is inside a text, character by character: code point, UTF-8 / UTF-16, general category and script (from the
// browser's own Unicode tables through \p{...}), block, a name where it can be known without shipping the 2 MB name list
// (ASCII, Arabic, invisible characters and spaces, CJK and Hangul by rule), and the bidirectional class. The bidi class is
// derived from script and category, which is exact for the common cases (letters, digits, marks, spaces, controls).
import { toHex, utf8 } from "./codec";

const CATEGORIES = ["Lu", "Ll", "Lt", "Lm", "Lo", "Mn", "Mc", "Me", "Nd", "Nl", "No", "Pc", "Pd", "Ps", "Pe", "Pi", "Pf", "Po", "Sm", "Sc", "Sk", "So", "Zs", "Zl", "Zp", "Cc", "Cf", "Co", "Cn"] as const;
export type Category = (typeof CATEGORIES)[number] | "Cs";
const CAT_RE = CATEGORIES.map((c) => [c, new RegExp(`^\\p{${c}}$`, "u")] as const);

const SCRIPTS = ["Latin", "Arabic", "Hebrew", "Greek", "Cyrillic", "Armenian", "Syriac", "Thaana", "Devanagari", "Bengali", "Thai", "Georgian", "Ethiopic", "Hangul", "Hiragana", "Katakana", "Han", "Tamil", "Common", "Inherited"] as const;
const SCRIPT_RE = SCRIPTS.map((s) => [s, new RegExp(`^\\p{Script=${s}}$`, "u")] as const);

const BLOCKS: [number, number, string][] = [
  [0x0000, 0x007f, "Basic Latin"], [0x0080, 0x00ff, "Latin-1 Supplement"], [0x0100, 0x024f, "Latin Extended"],
  [0x0250, 0x02af, "IPA Extensions"], [0x02b0, 0x02ff, "Spacing Modifier Letters"], [0x0300, 0x036f, "Combining Diacritical Marks"],
  [0x0370, 0x03ff, "Greek and Coptic"], [0x0400, 0x052f, "Cyrillic"], [0x0530, 0x058f, "Armenian"], [0x0590, 0x05ff, "Hebrew"],
  [0x0600, 0x06ff, "Arabic"], [0x0700, 0x074f, "Syriac"], [0x0750, 0x077f, "Arabic Supplement"], [0x0780, 0x07bf, "Thaana"],
  [0x0870, 0x089f, "Arabic Extended-B"], [0x08a0, 0x08ff, "Arabic Extended-A"], [0x0900, 0x097f, "Devanagari"],
  [0x0e00, 0x0e7f, "Thai"], [0x10a0, 0x10ff, "Georgian"], [0x1100, 0x11ff, "Hangul Jamo"], [0x1200, 0x139f, "Ethiopic"],
  [0x1e00, 0x1eff, "Latin Extended Additional"], [0x1f00, 0x1fff, "Greek Extended"], [0x2000, 0x206f, "General Punctuation"],
  [0x2070, 0x209f, "Superscripts and Subscripts"], [0x20a0, 0x20cf, "Currency Symbols"], [0x2100, 0x214f, "Letterlike Symbols"],
  [0x2150, 0x218f, "Number Forms"], [0x2190, 0x21ff, "Arrows"], [0x2200, 0x22ff, "Mathematical Operators"],
  [0x2300, 0x23ff, "Miscellaneous Technical"], [0x2460, 0x24ff, "Enclosed Alphanumerics"], [0x2500, 0x257f, "Box Drawing"],
  [0x25a0, 0x25ff, "Geometric Shapes"], [0x2600, 0x26ff, "Miscellaneous Symbols"], [0x2700, 0x27bf, "Dingbats"],
  [0x3000, 0x303f, "CJK Symbols and Punctuation"], [0x3040, 0x309f, "Hiragana"], [0x30a0, 0x30ff, "Katakana"],
  [0x4e00, 0x9fff, "CJK Unified Ideographs"], [0xac00, 0xd7af, "Hangul Syllables"], [0xd800, 0xdfff, "Surrogates"],
  [0xe000, 0xf8ff, "Private Use Area"], [0xfb50, 0xfdff, "Arabic Presentation Forms-A"], [0xfe00, 0xfe0f, "Variation Selectors"],
  [0xfe70, 0xfeff, "Arabic Presentation Forms-B"], [0xff00, 0xffef, "Halfwidth and Fullwidth Forms"], [0xfff0, 0xffff, "Specials"],
  [0x10ec0, 0x10eff, "Arabic Extended-C"], [0x1d400, 0x1d7ff, "Mathematical Alphanumeric Symbols"],
  [0x1ee00, 0x1eeff, "Arabic Mathematical Alphabetic Symbols"], [0x1f300, 0x1f5ff, "Miscellaneous Symbols and Pictographs"],
  [0x1f600, 0x1f64f, "Emoticons"], [0x1f680, 0x1f6ff, "Transport and Map Symbols"], [0x1f900, 0x1f9ff, "Supplemental Symbols and Pictographs"],
  [0x1fa70, 0x1faff, "Symbols and Pictographs Extended-A"], [0x20000, 0x2a6df, "CJK Unified Ideographs Extension B"],
  [0xe0000, 0xe007f, "Tags"], [0xe0100, 0xe01ef, "Variation Selectors Supplement"],
];

const SPECIAL: Record<number, string> = {
  0x09: "CHARACTER TABULATION", 0x0a: "LINE FEED", 0x0d: "CARRIAGE RETURN", 0x20: "SPACE", 0xa0: "NO-BREAK SPACE", 0xad: "SOFT HYPHEN",
  0x200b: "ZERO WIDTH SPACE", 0x200c: "ZERO WIDTH NON-JOINER", 0x200d: "ZERO WIDTH JOINER", 0x200e: "LEFT-TO-RIGHT MARK",
  0x200f: "RIGHT-TO-LEFT MARK", 0x202a: "LEFT-TO-RIGHT EMBEDDING", 0x202b: "RIGHT-TO-LEFT EMBEDDING", 0x202c: "POP DIRECTIONAL FORMATTING",
  0x202d: "LEFT-TO-RIGHT OVERRIDE", 0x202e: "RIGHT-TO-LEFT OVERRIDE", 0x2066: "LEFT-TO-RIGHT ISOLATE", 0x2067: "RIGHT-TO-LEFT ISOLATE",
  0x2068: "FIRST STRONG ISOLATE", 0x2069: "POP DIRECTIONAL ISOLATE", 0x2060: "WORD JOINER", 0xfeff: "ZERO WIDTH NO-BREAK SPACE",
  0x061c: "ARABIC LETTER MARK", 0x2028: "LINE SEPARATOR", 0x2029: "PARAGRAPH SEPARATOR", 0x202f: "NARROW NO-BREAK SPACE",
  0x2009: "THIN SPACE", 0x3000: "IDEOGRAPHIC SPACE", 0xfffd: "REPLACEMENT CHARACTER", 0x2013: "EN DASH", 0x2014: "EM DASH",
  0x2018: "LEFT SINGLE QUOTATION MARK", 0x2019: "RIGHT SINGLE QUOTATION MARK", 0x201c: "LEFT DOUBLE QUOTATION MARK",
  0x201d: "RIGHT DOUBLE QUOTATION MARK", 0x2026: "HORIZONTAL ELLIPSIS", 0x20ac: "EURO SIGN", 0xab: "LEFT-POINTING DOUBLE ANGLE QUOTATION MARK",
  0xbb: "RIGHT-POINTING DOUBLE ANGLE QUOTATION MARK", 0x200a: "HAIR SPACE", 0xfe0f: "VARIATION SELECTOR-16", 0xfe0e: "VARIATION SELECTOR-15",
};

const ASCII_PUNCT: Record<string, string> = {
  "!": "EXCLAMATION MARK", '"': "QUOTATION MARK", "#": "NUMBER SIGN", $: "DOLLAR SIGN", "%": "PERCENT SIGN", "&": "AMPERSAND",
  "'": "APOSTROPHE", "(": "LEFT PARENTHESIS", ")": "RIGHT PARENTHESIS", "*": "ASTERISK", "+": "PLUS SIGN", ",": "COMMA",
  "-": "HYPHEN-MINUS", ".": "FULL STOP", "/": "SOLIDUS", ":": "COLON", ";": "SEMICOLON", "<": "LESS-THAN SIGN", "=": "EQUALS SIGN",
  ">": "GREATER-THAN SIGN", "?": "QUESTION MARK", "@": "COMMERCIAL AT", "[": "LEFT SQUARE BRACKET", "\\": "REVERSE SOLIDUS",
  "]": "RIGHT SQUARE BRACKET", "^": "CIRCUMFLEX ACCENT", _: "LOW LINE", "`": "GRAVE ACCENT", "{": "LEFT CURLY BRACKET",
  "|": "VERTICAL LINE", "}": "RIGHT CURLY BRACKET", "~": "TILDE",
};
const DIGIT_NAMES = ["ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE"];

// Arabic block U+0621..U+064A letters and the common marks, in code point order
const ARABIC_LETTERS = (
  "HAMZA ALEF_WITH_MADDA_ABOVE ALEF_WITH_HAMZA_ABOVE WAW_WITH_HAMZA_ABOVE ALEF_WITH_HAMZA_BELOW YEH_WITH_HAMZA_ABOVE ALEF BEH " +
  "TEH_MARBUTA TEH THEH JEEM HAH KHAH DAL THAL REH ZAIN SEEN SHEEN SAD DAD TAH ZAH AIN GHAIN KEHEH_WITH_TWO_DOTS_ABOVE " +
  "KEHEH_WITH_THREE_DOTS_BELOW FARSI_YEH_WITH_INVERTED_V FARSI_YEH_WITH_TWO_DOTS_ABOVE FARSI_YEH_WITH_THREE_DOTS_ABOVE " +
  "TATWEEL FEH QAF KAF LAM MEEM NOON HEH WAW ALEF_MAKSURA YEH"
).split(" ");
const ARABIC_MARKS = "FATHATAN DAMMATAN KASRATAN FATHA DAMMA KASRA SHADDA SUKUN MADDAH_ABOVE HAMZA_ABOVE HAMZA_BELOW".split(" ");
const ARABIC_OTHER: Record<number, string> = {
  0x060c: "ARABIC COMMA", 0x061b: "ARABIC SEMICOLON", 0x061f: "ARABIC QUESTION MARK", 0x066a: "ARABIC PERCENT SIGN",
  0x066b: "ARABIC DECIMAL SEPARATOR", 0x066c: "ARABIC THOUSANDS SEPARATOR", 0x066d: "ARABIC FIVE POINTED STAR",
  0x0670: "ARABIC LETTER SUPERSCRIPT ALEF", 0x0671: "ARABIC LETTER ALEF WASLA", 0x067e: "ARABIC LETTER PEH", 0x0686: "ARABIC LETTER TCHEH",
  0x0698: "ARABIC LETTER JEH", 0x06a9: "ARABIC LETTER KEHEH", 0x06af: "ARABIC LETTER GAF", 0x06cc: "ARABIC LETTER FARSI YEH",
  0x06d4: "ARABIC FULL STOP", 0xfdf2: "ARABIC LIGATURE ALLAH ISOLATED FORM", 0xfdfa: "ARABIC LIGATURE SALLALLAHOU ALAYHE WASALLAM",
};

export function charName(cp: number): string | undefined {
  if (SPECIAL[cp]) return SPECIAL[cp];
  if (cp < 0x20) return `CONTROL-${cp.toString(16).toUpperCase().padStart(4, "0")}`;
  if (cp === 0x7f) return "DELETE";
  if (cp < 0x7f) {
    const c = String.fromCharCode(cp);
    if (c >= "A" && c <= "Z") return `LATIN CAPITAL LETTER ${c}`;
    if (c >= "a" && c <= "z") return `LATIN SMALL LETTER ${c.toUpperCase()}`;
    if (c >= "0" && c <= "9") return `DIGIT ${DIGIT_NAMES[cp - 48]}`;
    return ASCII_PUNCT[c];
  }
  if (cp >= 0x0621 && cp <= 0x064a) return `ARABIC ${cp === 0x0640 ? "" : "LETTER "}${ARABIC_LETTERS[cp - 0x0621].replace(/_/g, " ")}`;
  if (cp >= 0x064b && cp <= 0x0655) return `ARABIC ${ARABIC_MARKS[cp - 0x064b].replace(/_/g, " ")}`;
  if (cp >= 0x0660 && cp <= 0x0669) return `ARABIC-INDIC DIGIT ${DIGIT_NAMES[cp - 0x660]}`;
  if (cp >= 0x06f0 && cp <= 0x06f9) return `EXTENDED ARABIC-INDIC DIGIT ${DIGIT_NAMES[cp - 0x6f0]}`;
  if (ARABIC_OTHER[cp]) return ARABIC_OTHER[cp];
  if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x2a6df)) return `CJK UNIFIED IDEOGRAPH-${cp.toString(16).toUpperCase()}`;
  if (cp >= 0xac00 && cp <= 0xd7a3) return hangulName(cp);
  if (cp >= 0xfe00 && cp <= 0xfe0f) return `VARIATION SELECTOR-${cp - 0xfe00 + 1}`;
  return undefined;
}

// Hangul syllable names are made by rule (Unicode chapter 3.12)
const L = "G GG N D DD R M B BB S SS  J JJ C K T P H".split(" ");
const V = "A AE YA YAE EO E YEO YE O WA WAE OE YO U WEO WE WI YU EU YI I".split(" ");
const T = " G GG GS N NJ NH D L LG LM LB LS LT LP LH M B BS S SS NG J C K T P H".split(" ");
function hangulName(cp: number): string {
  const s = cp - 0xac00;
  return `HANGUL SYLLABLE ${L[Math.floor(s / 588)]}${V[Math.floor((s % 588) / 28)]}${T[s % 28]}`;
}

export function category(ch: string): Category {
  const cp = ch.codePointAt(0)!;
  if (cp >= 0xd800 && cp <= 0xdfff) return "Cs";
  return CAT_RE.find(([, re]) => re.test(ch))?.[0] ?? "Cn";
}

export function script(ch: string): string {
  return SCRIPT_RE.find(([, re]) => re.test(ch))?.[0] ?? "Other";
}

export function block(cp: number): string {
  return BLOCKS.find(([a, b]) => cp >= a && cp <= b)?.[2] ?? "—";
}

const BIDI_CONTROLS: Record<number, string> = {
  0x200e: "L", 0x200f: "R", 0x061c: "AL", 0x202a: "LRE", 0x202b: "RLE", 0x202c: "PDF", 0x202d: "LRO", 0x202e: "RLO",
  0x2066: "LRI", 0x2067: "RLI", 0x2068: "FSI", 0x2069: "PDI",
};

/** Bidirectional class (UAX #9) by rule; see the note at the top of this file. */
export function bidiClass(ch: string): string {
  const cp = ch.codePointAt(0)!;
  if (BIDI_CONTROLS[cp]) return BIDI_CONTROLS[cp];
  if ((cp >= 0x0660 && cp <= 0x0669) || cp === 0x066b || cp === 0x066c || (cp >= 0x0600 && cp <= 0x0605) || cp === 0x06dd) return "AN";
  if ((cp >= 0x30 && cp <= 0x39) || (cp >= 0x06f0 && cp <= 0x06f9) || cp === 0xb2 || cp === 0xb3 || cp === 0xb9 || (cp >= 0x2070 && cp <= 0x2089)) return "EN";
  if (cp === 0x0a || cp === 0x0d || cp === 0x1c || cp === 0x1d || cp === 0x1e || cp === 0x85 || cp === 0x2029) return "B";
  if (cp === 0x09 || cp === 0x0b || cp === 0x1f) return "S";
  if (cp === 0x0c || cp === 0x20 || cp === 0x2028 || cp === 0x3000 || (cp >= 0x2000 && cp <= 0x200a)) return "WS";
  if (cp === 0x2b || cp === 0x2d || cp === 0x207a || cp === 0x207b || cp === 0x2212 || cp === 0xfe62 || cp === 0xfe63 || cp === 0xff0b || cp === 0xff0d) return "ES";
  if (cp === 0x2c || cp === 0x2e || cp === 0x2f || cp === 0x3a || cp === 0xa0 || cp === 0x060c || cp === 0x202f || cp === 0x2044 || cp === 0xfe50 || cp === 0xfe52 || cp === 0xfe55 || cp === 0xff0c || cp === 0xff0e || cp === 0xff0f || cp === 0xff1a) return "CS";
  const cat = category(ch);
  if (cat === "Sc" || cp === 0x23 || cp === 0x25 || cp === 0xb0 || cp === 0xb1 || cp === 0x2030 || cp === 0x2031 || cp === 0x2032 || cp === 0x2033 || cp === 0x066a || cp === 0x2213) return "ET";
  if (cat === "Mn" || cat === "Me") return "NSM";
  if (cat === "Cc" || cat === "Cf") return "BN";
  const sc = script(ch);
  if (sc === "Arabic" || sc === "Syriac" || sc === "Thaana" || cp === 0x0640) return cat === "Sm" || cat === "So" ? "ON" : "AL";
  if (sc === "Hebrew") return cat.startsWith("L") || cat === "Po" ? "R" : "ON";
  if (cat.startsWith("L") || cat === "Mc" || cat === "Nl" || cat === "Co") return "L";
  return "ON";
}

export type CharInfo = {
  char: string;
  cp: number;
  hex: string; // U+0627
  name?: string;
  category: Category;
  script: string;
  block: string;
  bidi: string;
  utf8: string;
  utf16: string;
  htmlEntity: string;
  jsEscape: string;
  invisible: boolean;
};

const INVISIBLE_CATS = new Set(["Cf", "Cc", "Zs", "Zl", "Zp", "Mn", "Me"]);

export function inspect(text: string, limit = 2000): CharInfo[] {
  const out: CharInfo[] = [];
  for (const ch of text) {
    if (out.length >= limit) break;
    const cp = ch.codePointAt(0)!;
    const units = [...Array(ch.length)].map((_, i) => ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0"));
    const cat = category(ch);
    out.push({
      char: ch,
      cp,
      hex: `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`,
      name: charName(cp),
      category: cat,
      script: script(ch),
      block: block(cp),
      bidi: bidiClass(ch),
      utf8: toHex(utf8(ch), " ").toUpperCase(),
      utf16: units.join(" "),
      htmlEntity: `&#x${cp.toString(16).toUpperCase()};`,
      jsEscape: cp > 0xffff ? `\\u{${cp.toString(16).toUpperCase()}}` : `\\u${units[0]}`,
      invisible: INVISIBLE_CATS.has(cat) || cp === 0x3164 || cp === 0x115f,
    });
  }
  return out;
}
