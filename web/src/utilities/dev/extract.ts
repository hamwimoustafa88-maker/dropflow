// SPDX-License-Identifier: GPL-3.0-or-later
// Finds e-mail addresses, links, phone numbers, hashtags and mentions in text, and hides personal data (PII) in place.
// Arabic-Indic digits (٠-٩, ۰-۹) count as digits everywhere: the text is matched on a copy where they are Western digits
// (same length, so positions stay the same) and the original characters are kept in the output.

const toWesternSameLength = (s: string) =>
  s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

export const PATTERNS = {
  email: /[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}\-]+(?:\.[\p{L}\p{N}\-]+)*\.\p{L}{2,}/gu,
  url: /\b(?:https?:\/\/|www\.)[^\s<>"'\u00AB\u00BB]+[^\s<>"'\u00AB\u00BB.,;:!?)\]}\u060C\u061B]/giu,
  // international (+ or 00 then 7-15 digits with separators), or local forms used in Lebanon and the Gulf
  phone: /(?:(?:\+|00)[1-9]\d{0,3}[\s.\-]?(?:\(\d{1,4}\)[\s.\-]?)?\d{1,4}(?:[\s.\-]?\d{2,4}){1,4}|\b0(?:3|7[0168]|81|[1-9])[\s.\-]?\d{3}[\s.\-]?\d{3,4}\b|\b05\d[\s.\-]?\d{3}[\s.\-]?\d{4}\b)/g,
  hashtag: /(?<![\p{L}\p{N}_&])#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*/gu,
  mention: /(?<![\p{L}\p{N}_.@])@[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?\b/gu,
  number: /-?\d+(?:[.,]\d+)*/g,
} as const;

export type ExtractKind = keyof typeof PATTERNS;

/** Matches of one kind, in order; `unique` keeps the first of equal ones (case-insensitive for e-mails and links). */
export function extract(text: string, kind: ExtractKind, unique = true): string[] {
  const scan = toWesternSameLength(text);
  const re = new RegExp(PATTERNS[kind].source, PATTERNS[kind].flags);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of scan.matchAll(re)) {
    const original = text.slice(m.index!, m.index! + m[0].length).trim();
    const digits = toWesternSameLength(original).replace(/\D/g, "");
    if (kind === "phone" && (digits.length < 7 || digits.length > 15)) continue;
    const key = kind === "email" || kind === "url" || kind === "hashtag" ? original.toLowerCase() : kind === "phone" ? toWesternSameLength(original).replace(/\D/g, "") : original;
    if (unique && seen.has(key)) continue;
    seen.add(key);
    out.push(original);
  }
  return out;
}

// ---- checks used by the redactor ---------------------------------------------------------------------------------------------

/** Luhn check (payment card numbers, many national IDs). */
export function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return digits.length > 0 && sum % 10 === 0;
}

/** IBAN check (ISO 13616): country letters, two check digits, mod 97 = 1. */
export function ibanValid(iban: string): boolean {
  const s = iban.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const c of moved) {
    const v = c >= "A" ? String(c.charCodeAt(0) - 55) : c;
    for (const d of v) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

// ---- PII redaction ----------------------------------------------------------------------------------------------------------

export type PiiKind = "email" | "phone" | "card" | "iban" | "emiratesId" | "saudiId" | "ip" | "url";
export const PII_KINDS: readonly PiiKind[] = ["email", "phone", "card", "iban", "emiratesId", "saudiId", "ip", "url"];

/**
 * What each kind looks for (documented on the page):
 * - card: 13-19 digits (spaces or dashes between groups) that pass the Luhn check;
 * - iban: an IBAN that passes the mod-97 check (LB, AE, SA, KW, QA, BH, OM, JO, EG and every other country);
 * - emiratesId: 784-YYYY-NNNNNNN-C (15 digits starting with 784, the UAE country code), Luhn-checked;
 * - saudiId: 10 digits starting with 1 (citizen) or 2 (resident), as a separate number. Shape only: other 10-digit
 *   numbers that start with 1 or 2 are hidden too;
 * - Lebanese identity numbers have no published fixed format, so they are not looked for.
 */
const PII: Record<PiiKind, { re: RegExp; ok?: (m: string) => boolean }> = {
  email: { re: PATTERNS.email },
  url: { re: PATTERNS.url },
  iban: { re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g, ok: ibanValid },
  emiratesId: { re: /\b784[\s-]?\d{4}[\s-]?\d{7}[\s-]?\d\b/g, ok: (m) => luhn(m.replace(/\D/g, "")) },
  card: { re: /\b(?:\d[ -]?){12,18}\d\b/g, ok: (m) => luhn(m.replace(/\D/g, "")) },
  saudiId: { re: /\b[12]\d{9}\b/g },
  phone: { re: PATTERNS.phone, ok: (m) => m.replace(/\D/g, "").length >= 7 }, // m comes from the Western-digit copy
  ip: { re: /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g },
};

// Checked in this order; a later kind never overlaps text already taken (an IBAN is not also a card number).
const ORDER: readonly PiiKind[] = ["email", "url", "iban", "emiratesId", "card", "saudiId", "phone", "ip"];

export type RedactStyle = "label" | "mask" | "partial";

export function redact(text: string, kinds: readonly PiiKind[], style: RedactStyle, labels: Record<PiiKind, string>): { text: string; counts: Record<PiiKind, number> } {
  const scan = toWesternSameLength(text);
  const taken: { start: number; end: number; kind: PiiKind }[] = [];
  const counts = Object.fromEntries(PII_KINDS.map((k) => [k, 0])) as Record<PiiKind, number>;
  for (const kind of ORDER) {
    if (!kinds.includes(kind)) continue;
    const { re, ok } = PII[kind];
    for (const m of scan.matchAll(new RegExp(re.source, re.flags))) {
      const start = m.index!;
      const end = start + m[0].length;
      if (taken.some((t) => start < t.end && end > t.start)) continue;
      if (ok && !ok(m[0])) continue;
      taken.push({ start, end, kind });
      counts[kind]++;
    }
  }
  taken.sort((a, b) => a.start - b.start);
  let out = "";
  let at = 0;
  for (const t of taken) {
    const original = text.slice(t.start, t.end);
    out += text.slice(at, t.start);
    if (style === "label") out += `[${labels[t.kind]}]`;
    else if (style === "mask") out += original.replace(/[\p{L}\p{N}]/gu, "•");
    else {
      // keep the last 4 letters/digits (e-mail: first letter and the domain)
      if (t.kind === "email") {
        const [user, domain] = original.split("@");
        out += `${[...user][0]}•••@${domain}`;
      } else {
        let keep = 4;
        out += [...original].reverse().map((c) => (/[\p{L}\p{N}]/u.test(c) ? (keep-- > 0 ? c : "•") : c)).reverse().join("");
      }
    }
    at = t.end;
  }
  return { text: out + text.slice(at), counts };
}
