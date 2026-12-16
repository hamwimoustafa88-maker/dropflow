// SPDX-License-Identifier: GPL-3.0-or-later
// Social media helpers: exact picture sizes, splitting long text into numbered posts, and hashtags (Arabic and English).

export interface SocialPreset {
  id: string;
  w: number;
  h: number;
}

/** Sizes published by each platform's own help pages (pixels). */
export const SOCIAL_PRESETS: readonly SocialPreset[] = [
  { id: "og", w: 1200, h: 630 },
  { id: "youtube", w: 1280, h: 720 },
  { id: "instagram-square", w: 1080, h: 1080 },
  { id: "instagram-portrait", w: 1080, h: 1350 },
  { id: "instagram-story", w: 1080, h: 1920 },
  { id: "x-header", w: 1500, h: 500 },
  { id: "linkedin-banner", w: 1584, h: 396 },
  { id: "whatsapp-status", w: 1080, h: 1920 },
];

/** Characters as counted by X and most platforms for these scripts: one per code point (Arabic letters count 1 each). */
export function countChars(s: string): number {
  return [...s].length;
}

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export const toArabicDigits = (s: string) => s.replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)]);

export interface ThreadOptions {
  limit: number;
  /** add "1/5" to each post */
  numbering: boolean;
  /** Arabic-Indic digits for the numbers (١/٥) */
  arabicDigits?: boolean;
  /** numbers at the start ("1/5 text") instead of the end ("text 1/5") */
  numberFirst?: boolean;
}

/**
 * Splits text into posts of at most `limit` characters including the " 1/12" counter. Breaks after a sentence end
 * (. ! ? … ، ؛ ؟ or a line break) when one fits, otherwise between words; a word is only cut when it alone is longer than a post.
 */
export function splitThread(text: string, o: ThreadOptions): string[] {
  const clean = text.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  // The counter's width depends on the number of posts, which depends on the counter: try growing widths until stable.
  let total = 1;
  for (let attempt = 0; attempt < 6; attempt++) {
    const reserve = o.numbering ? ` ${total}/${total}`.length : 0;
    const chunks = chunk(clean, Math.max(10, o.limit - reserve));
    if (!o.numbering || String(chunks.length).length <= String(total).length) {
      if (!o.numbering) return chunks;
      return chunks.map((c, i) => {
        let tag = `${i + 1}/${chunks.length}`;
        if (o.arabicDigits) tag = toArabicDigits(tag);
        return o.numberFirst ? `${tag} ${c}` : `${c} ${tag}`;
      });
    }
    total = chunks.length;
  }
  return chunk(clean, o.limit);
}

const SENTENCE_END = /[.!?…،؛؟\n]/u;

function chunk(text: string, limit: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (countChars(rest) > limit) {
    const cps = [...rest];
    const window = cps.slice(0, limit + 1);
    // best: the last sentence end inside the window, followed by a space or newline (or the window end)
    let cut = -1;
    for (let i = limit - 1; i >= Math.floor(limit * 0.4); i--) {
      if (SENTENCE_END.test(window[i]) && (i + 1 >= window.length || /\s/.test(window[i + 1]))) {
        cut = i + 1;
        break;
      }
    }
    if (cut < 0) {
      for (let i = limit; i > 0; i--) {
        if (/\s/.test(window[i] ?? "")) {
          cut = i;
          break;
        }
      }
    }
    if (cut <= 0) cut = limit; // one word longer than a post
    out.push(cps.slice(0, cut).join("").trim());
    rest = cps.slice(cut).join("").trim();
  }
  if (rest) out.push(rest);
  return out.filter(Boolean);
}

// ---------- Hashtags ----------

const TASHKEEL = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
const TATWEEL = /ـ/g;

export interface HashtagOptions {
  /** "camel" = #SummerSale, "lower" = #summersale, "underscore" = #summer_sale (Arabic phrases always join with "_" in this mode) */
  style: "camel" | "lower" | "underscore";
  removeTashkeel: boolean;
  /** the result: one tag per line, or separated by spaces */
  separator: "space" | "newline";
  max?: number;
}

/** One hashtag from a phrase; empty string when nothing usable is left. Hashtags allow letters, digits, marks and "_". */
export function toHashtag(phrase: string, o: Pick<HashtagOptions, "style" | "removeTashkeel">): string {
  let p = phrase.normalize("NFC").replace(/^#+/, "").replace(TATWEEL, "");
  if (o.removeTashkeel) p = p.replace(TASHKEEL, "");
  const words = p.split(/[^\p{L}\p{M}\p{N}_]+/u).filter(Boolean);
  if (!words.length) return "";
  let body: string;
  if (o.style === "underscore") body = words.join("_").toLowerCase();
  else if (o.style === "lower") body = words.join("").toLowerCase();
  else body = words.map((w) => (/^\p{Ll}/u.test(w) || /^\p{Lu}/u.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join("");
  // Arabic words run together are unreadable: join them with "_" whatever the style (as Arabic users do).
  if (o.style !== "underscore" && words.length > 1 && words.some((w) => /[؀-ۿ]/.test(w))) body = words.join("_");
  // A tag made only of digits does not link on any platform.
  if (/^[\p{N}_]+$/u.test(body)) return "";
  return `#${body}`;
}

/** Phrases (one per line, or separated by commas — Arabic comma too) to unique hashtags, in order. */
export function formatHashtags(input: string, o: HashtagOptions): { tags: string[]; text: string; dropped: number } {
  const phrases = input.split(/[\n,،]+/).map((s) => s.trim()).filter(Boolean);
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const ph of phrases) {
    // A line of existing hashtags ("#a #b") gives each one.
    const pieces = /#/.test(ph) ? ph.split(/\s*#/).filter(Boolean) : [ph];
    for (const piece of pieces) {
      const t = toHashtag(piece, o);
      const key = t.toLowerCase();
      if (t && !seen.has(key)) {
        seen.add(key);
        tags.push(t);
      }
    }
  }
  const kept = o.max ? tags.slice(0, o.max) : tags;
  return { tags: kept, text: kept.join(o.separator === "newline" ? "\n" : " "), dropped: tags.length - kept.length };
}
