// SPDX-License-Identifier: GPL-3.0-or-later
// Text encodings used by several utilities: UTF-8 bytes, Base64 / Base64URL / Base32 (RFC 4648), hex, binary, URL
// percent-encoding and HTML entities. Pure functions (no DOM), so they run the same in the browser and in unit tests.

const enc = new TextEncoder();

export const utf8 = (s: string): Uint8Array => enc.encode(s);

/** UTF-8 bytes to text; throws on bytes that are not valid UTF-8 (never silently replaces them). */
export function fromUtf8(b: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(b);
}

// ---- Base64 (RFC 4648 section 4) and Base64URL (section 5) ----------------------------------------------------------------

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function toBase64(bytes: Uint8Array, url = false, pad = !url): string {
  const abc = url ? B64URL : B64;
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const left = bytes.length - i;
    out += abc[(n >> 18) & 63] + abc[(n >> 12) & 63];
    out += left > 1 ? abc[(n >> 6) & 63] : pad ? "=" : "";
    out += left > 2 ? abc[n & 63] : pad ? "=" : "";
  }
  return out;
}

/**
 * Base64 or Base64URL to bytes. Spaces and line breaks are ignored, padding is optional, both alphabets are accepted
 * (a text mixing '+' and '-' is still rejected). Throws on any other character or an impossible length.
 */
export function fromBase64(text: string): Uint8Array {
  const s = text.replace(/[\s]/g, "").replace(/=+$/, "");
  if (/[+/]/.test(s) && /[-_]/.test(s)) throw new Error("mixed");
  if (!/^[A-Za-z0-9+/\-_]*$/.test(s)) throw new Error("char");
  if (s.length % 4 === 1) throw new Error("length");
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let bits = 0;
  let acc = 0;
  let o = 0;
  for (const c of s) {
    const v = c === "-" ? 62 : c === "_" ? 63 : B64.indexOf(c);
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
    acc &= (1 << bits) - 1;
  }
  return out;
}

// ---- Base32 (RFC 4648 section 6), used for TOTP secrets --------------------------------------------------------------------

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function toBase32(bytes: Uint8Array, pad = true): string {
  let out = "";
  let bits = 0;
  let acc = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += B32[(acc >> bits) & 31];
    }
    acc &= (1 << bits) - 1;
  }
  if (bits > 0) out += B32[(acc << (5 - bits)) & 31];
  if (pad) while (out.length % 8) out += "=";
  return out;
}

/** Base32 to bytes: case-insensitive, spaces/dashes and padding ignored. Throws on other characters. */
export function fromBase32(text: string): Uint8Array {
  const s = text.toUpperCase().replace(/[\s-]/g, "").replace(/=+$/, "");
  if (!/^[A-Z2-7]*$/.test(s)) throw new Error("char");
  const out: number[] = [];
  let bits = 0;
  let acc = 0;
  for (const c of s) {
    acc = (acc << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
    acc &= (1 << bits) - 1;
  }
  return Uint8Array.from(out);
}

// ---- hex, binary, decimal bytes ---------------------------------------------------------------------------------------------

export const toHex = (b: Uint8Array, sep = ""): string => [...b].map((x) => x.toString(16).padStart(2, "0")).join(sep);
export const toBinary = (b: Uint8Array, sep = " "): string => [...b].map((x) => x.toString(2).padStart(8, "0")).join(sep);
export const toDecimalBytes = (b: Uint8Array): string => [...b].join(" ");

/** Hex to bytes. Accepts spaces, colons, commas, dashes and "0x" prefixes between bytes; throws on an odd digit count. */
export function fromHex(text: string): Uint8Array {
  const s = text.replace(/0x/gi, "").replace(/[\s:,\-]/g, "");
  if (!/^[0-9a-fA-F]*$/.test(s)) throw new Error("char");
  if (s.length % 2) throw new Error("length");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Binary to bytes: groups of 8 bits (spaces optional). */
export function fromBinary(text: string): Uint8Array {
  const s = text.replace(/[\s,]/g, "");
  if (!/^[01]*$/.test(s)) throw new Error("char");
  if (s.length % 8) throw new Error("length");
  const out = new Uint8Array(s.length / 8);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 8, i * 8 + 8), 2);
  return out;
}

/** Decimal byte values separated by spaces or commas (0-255 each). */
export function fromDecimalBytes(text: string): Uint8Array {
  const parts = text.split(/[\s,]+/).filter(Boolean);
  const out = new Uint8Array(parts.length);
  parts.forEach((p, i) => {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) throw new Error("char");
    out[i] = Number(p);
  });
  return out;
}

// ---- URL percent-encoding ---------------------------------------------------------------------------------------------------

export type UrlMode = "component" | "uri" | "form";

export function urlEncode(s: string, mode: UrlMode): string {
  if (mode === "uri") return encodeURI(s);
  const e = encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return mode === "form" ? e.replace(/%20/g, "+") : e;
}

/** Throws URIError on a broken escape (for example "%E0%A4%A"). */
export function urlDecode(s: string, mode: UrlMode): string {
  const t = mode === "form" ? s.replace(/\+/g, " ") : s;
  return mode === "uri" ? decodeURI(t) : decodeURIComponent(t);
}

// ---- HTML entities ----------------------------------------------------------------------------------------------------------

/** The named entities the decoder knows (the common ones; the full HTML list has over 2,000). Others stay as written. */
export const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00A0", copy: "©", reg: "®", trade: "™", hellip: "…",
  mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", bull: "•", middot: "·",
  deg: "°", plusmn: "±", times: "×", divide: "÷", micro: "µ", para: "¶", sect: "§", cent: "¢", pound: "£", euro: "€",
  yen: "¥", curren: "¤", iexcl: "¡", iquest: "¿", frac12: "½", frac14: "¼", frac34: "¾", sup1: "¹", sup2: "²", sup3: "³",
  larr: "←", rarr: "→", uarr: "↑", darr: "↓", harr: "↔", lArr: "⇐", rArr: "⇒", hArr: "⇔", le: "≤", ge: "≥", ne: "≠",
  asymp: "≈", infin: "∞", sum: "∑", prod: "∏", radic: "√", minus: "−", alpha: "α", beta: "β", gamma: "γ", delta: "δ",
  pi: "π", sigma: "σ", omega: "ω", mu: "μ", lambda: "λ", theta: "θ", Delta: "Δ", Omega: "Ω", hearts: "♥", spades: "♠",
  clubs: "♣", diams: "♦", check: "✓", star: "☆", zwj: "\u200D", zwnj: "\u200C", lrm: "\u200E", rlm: "\u200F",
  shy: "\u00AD", ensp: "\u2002", emsp: "\u2003", thinsp: "\u2009", dagger: "†", Dagger: "‡", permil: "‰", prime: "′",
  Prime: "″", acute: "´", cedil: "¸", uml: "¨", macr: "¯", ordf: "ª", ordm: "º", not: "¬", brvbar: "¦", szlig: "ß",
  eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", aacute: "á", acirc: "â", auml: "ä", ouml: "ö", uuml: "ü", ccedil: "ç",
  ntilde: "ñ", oacute: "ó", iacute: "í", uacute: "ú", Eacute: "É", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", aring: "å", oslash: "ø",
};

export type EntityMode = "minimal" | "nonAscii" | "named";

/**
 * Escapes text for HTML. minimal = & < > " ' only (safe in text and quoted attributes); nonAscii = also every character
 * outside ASCII as &#x…; (for old systems); named = like nonAscii but uses a name when one is known.
 */
export function encodeEntities(s: string, mode: EntityMode): string {
  const byChar = new Map(Object.entries(NAMED_ENTITIES).map(([k, v]) => [v, k]));
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (ch === "&") out += "&amp;";
    else if (ch === "<") out += "&lt;";
    else if (ch === ">") out += "&gt;";
    else if (ch === '"') out += "&quot;";
    else if (ch === "'") out += "&#39;";
    else if (mode !== "minimal" && cp > 0x7e) out += mode === "named" && byChar.has(ch) ? `&${byChar.get(ch)};` : `&#x${cp.toString(16).toUpperCase()};`;
    else out += ch;
  }
  return out;
}

/** Decodes numeric (&#65; &#x41;) and known named entities. Invalid code points become U+FFFD as HTML does. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/g, (whole, body: string) => {
    if (body[0] === "#") {
      const cp = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return "�";
      return String.fromCodePoint(cp);
    }
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, body) ? NAMED_ENTITIES[body] : whole;
  });
}
