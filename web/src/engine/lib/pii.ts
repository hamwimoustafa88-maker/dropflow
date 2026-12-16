// SPDX-License-Identifier: GPL-3.0-or-later
// Personal data in text (txt.redact-pii): e-mails, phone numbers (international, Lebanese and Gulf forms, Arabic-Indic digits), IBANs
// (mod-97 checked), card numbers (Luhn checked), IPv4/IPv6 and the secret parts of links. Line-by-line port of the Windows PiiScanner
// (src/DropFlow.Engines.Archive/General/Text/PiiScanner.cs); __tests__/fixtures/file-tools/pii-cases.json holds both to the same output.

export type PiiKind = "email" | "phone" | "iban" | "card" | "ip" | "url";
export const ALL_KINDS: readonly PiiKind[] = ["email", "phone", "iban", "card", "ip", "url"];
export type MaskStyle = "label" | "stars" | "partial";

export interface PiiSpan {
  kind: PiiKind;
  start: number;
  end: number;
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
const URL_RE = /[Hh][Tt][Tt][Pp][Ss]?:\/\/[^\s<>"'`]+/g;
const IBAN = /[A-Z]{2}[0-9]{2}(?: ?[A-Z0-9]){11,30}/g;
const CARD = /[0-9](?:[ -]?[0-9]){12,18}/g;
const IPV4 = /[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}/g;
const IPV6 = /[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?:\.[0-9]{1,3}){0,3}/g;
const PHONE = /[+(]?[0-9][0-9 ().-]{4,24}[0-9]/g;
const DATE_LIKE = /^(?:[0-9]{4}[-./][0-9]{1,2}[-./][0-9]{1,2}|[0-9]{1,2}[-./][0-9]{1,2}[-./][0-9]{4})$/;

const SECRET_PARAMETERS = new Set([
  "token", "access_token", "refresh_token", "id_token", "auth", "auth_token", "authorization", "key", "apikey", "api_key", "api-key", "secret",
  "client_secret", "password", "passwd", "pwd", "pass", "sig", "signature", "x-amz-signature", "x-amz-credential", "x-amz-security-token",
  "x-goog-signature", "x-goog-credential", "session", "sessionid", "session_id", "sid", "code", "jwt", "access_key", "private_token", "otp",
]);

export function normalizeDigits(text: string): string {
  let s = "";
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x0660 && c <= 0x0669) s += String.fromCharCode(0x30 + c - 0x0660);
    else if (c >= 0x06f0 && c <= 0x06f9) s += String.fromCharCode(0x30 + c - 0x06f0);
    else s += text[i];
  }
  return s;
}

function matches(re: RegExp, t: string): { index: number; value: string }[] {
  const out: { index: number; value: string }[] = [];
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    out.push({ index: m.index, value: m[0] });
  }
  return out;
}

function isAt(t: string, index: number, set: string): boolean {
  if (index < 0 || index >= t.length) return false;
  const c = t[index];
  for (let i = 0; i < set.length; i++) {
    if (i + 2 < set.length && set[i + 1] === "-") {
      if (c >= set[i] && c <= set[i + 2]) return true;
      i += 2;
    } else if (set[i] === c) return true;
  }
  return false;
}

const digitsOf = (v: string) => v.replace(/[^0-9]/g, "");

export function find(text: string, kinds: ReadonlySet<PiiKind>): PiiSpan[] {
  const t = normalizeDigits(text);
  const found: PiiSpan[] = [];
  const free = (start: number, end: number) => found.every((s) => end <= s.start || start >= s.end);
  const add = (kind: PiiKind, start: number, end: number) => {
    if (end > start && free(start, end)) found.push({ kind, start, end });
  };

  if (kinds.has("url"))
    for (const m of matches(URL_RE, t)) for (const [s, e] of urlSecrets(t, m.index, m.index + trimUrlEnd(m.value))) add("url", s, e);

  if (kinds.has("email")) for (const m of matches(EMAIL, t)) if (!isAt(t, m.index - 1, "A-Za-z0-9._%+-")) add("email", m.index, m.index + m.value.length);

  if (kinds.has("iban"))
    for (const m of matches(IBAN, t)) {
      if (isAt(t, m.index - 1, "A-Za-z0-9")) continue;
      let end = m.index + m.value.length;
      for (;;) {
        const candidate = t.slice(m.index, end);
        if (!isAt(t, end, "A-Za-z0-9") && ibanValid(candidate.replace(/ /g, ""))) {
          add("iban", m.index, end);
          break;
        }
        const space = candidate.lastIndexOf(" ");
        if (space <= 4) break;
        end = m.index + space;
      }
    }

  if (kinds.has("card"))
    for (const m of matches(CARD, t)) {
      if (isAt(t, m.index - 1, "0-9") || isAt(t, m.index + m.value.length, "0-9")) continue;
      const d = digitsOf(m.value);
      if (d[0] >= "2" && d[0] <= "6" && luhn(d)) add("card", m.index, m.index + m.value.length);
    }

  if (kinds.has("ip")) {
    for (const m of matches(IPV6, t)) {
      if (isAt(t, m.index - 1, "0-9A-Za-z:.") || isAt(t, m.index + m.value.length, "0-9A-Za-z:")) continue;
      if (ipv6Valid(m.value)) add("ip", m.index, m.index + m.value.length);
    }
    for (const m of matches(IPV4, t)) {
      if (isAt(t, m.index - 1, "0-9A-Za-z.") || isAt(t, m.index + m.value.length, "0-9")) continue;
      if (isAt(t, m.index + m.value.length, ".") && isAt(t, m.index + m.value.length + 1, "0-9")) continue;
      if (m.value.split(".").every((o) => parseInt(o, 10) <= 255)) add("ip", m.index, m.index + m.value.length);
    }
  }

  if (kinds.has("phone"))
    for (const m of matches(PHONE, t)) {
      let start = m.index;
      let value = m.value;
      if (value[0] === "(" && !value.includes(")")) {
        start++;
        value = value.slice(1);
      }
      if (isAt(t, start - 1, "0-9A-Za-z+") || isAt(t, start + value.length, "0-9A-Za-z")) continue;
      if (phoneValid(value)) add("phone", start, start + value.length);
    }

  found.sort((x, y) => x.start - y.start);
  return found;
}

function trimUrlEnd(url: string): number {
  let end = url.length;
  while (end > 0 && ".,;:!?)]}،؛".includes(url[end - 1])) end--;
  return end;
}

function urlSecrets(t: string, start: number, end: number): [number, number][] {
  const spans: [number, number][] = [];
  const scheme = t.indexOf("://", start);
  const hostStart = scheme + 3;
  let pathStart = hostStart;
  while (pathStart < end && t[pathStart] !== "/" && t[pathStart] !== "?" && t[pathStart] !== "#") pathStart++;
  const at = pathStart > hostStart ? t.lastIndexOf("@", pathStart - 1) : -1;
  if (pathStart > hostStart && at >= hostStart) spans.push([hostStart, at]);
  let p = pathStart;
  while (p < end) {
    if ("?&#;".includes(t[p])) {
      const nameStart = p + 1;
      let eq = nameStart;
      while (eq < end && !"=&#;".includes(t[eq])) eq++;
      if (eq < end && t[eq] === "=") {
        const name = t.slice(nameStart, eq).toLowerCase();
        let valueEnd = eq + 1;
        while (valueEnd < end && !"&#;".includes(t[valueEnd])) valueEnd++;
        if (valueEnd > eq + 1 && (SECRET_PARAMETERS.has(name) || name.endsWith("token") || name.endsWith("secret"))) spans.push([eq + 1, valueEnd]);
        p = valueEnd;
        continue;
      }
      p = eq;
      continue;
    }
    p++;
  }
  return spans;
}

export function ibanValid(iban: string): boolean {
  if (iban.length < 15 || iban.length > 34) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let mod = 0;
  for (const c of rearranged) {
    if (c >= "0" && c <= "9") mod = (mod * 10 + (c.charCodeAt(0) - 48)) % 97;
    else if (c >= "A" && c <= "Z") mod = (mod * 100 + (c.charCodeAt(0) - 65 + 10)) % 97;
    else return false;
  }
  return mod === 1;
}

export function luhn(digits: string): boolean {
  let sum = 0;
  let doubled = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (doubled) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    doubled = !doubled;
  }
  return sum % 10 === 0;
}

export function ipv6Valid(value: string): boolean {
  if (value.length < 6) return false;
  let v = value;
  let groupsForV4 = 0;
  const lastColon = v.lastIndexOf(":");
  if (v.includes(".")) {
    const v4 = v.slice(lastColon + 1).split(".");
    if (v4.length !== 4 || v4.some((o) => o.length === 0 || o.length > 3 || !/^[0-9]+$/.test(o) || parseInt(o, 10) > 255)) return false;
    v = v.slice(0, lastColon + 1) + "0:0";
    groupsForV4 = 1;
  }
  const doubleAt = v.indexOf("::");
  if (doubleAt >= 0 && v.indexOf("::", doubleAt + 1) >= 0) return false;
  let filled = 0;
  for (const part of v.split(":")) {
    if (part.length === 0) {
      if (doubleAt < 0) return false;
      continue;
    }
    if (part.length > 4 || !/^[0-9A-Fa-f]+$/.test(part)) return false;
    filled++;
  }
  if (doubleAt < 0 ? filled !== 8 : filled > 7) return false;
  return filled >= 3 || groupsForV4 > 0;
}

export function phoneValid(value: string): boolean {
  if (DATE_LIKE.test(value)) return false;
  if ((value.match(/\(/g) ?? []).length !== (value.match(/\)/g) ?? []).length) return false;
  const d = digitsOf(value);
  const separated = /[ \-.()]/.test(value);
  if (value[0] === "+") return d.length >= 8 && d.length <= 15;
  if (d.startsWith("00")) return d.length >= 10 && d.length <= 15 && d[2] !== "0";
  if (/^(?:03[0-9]{6}|7[01689][0-9]{6}|81[0-9]{6}|0[1-9][0-9]{6})$/.test(d)) return true;
  if (/^05[0-9]{8}$/.test(d)) return true;
  if (/^[3-9][0-9]{3}[ -][0-9]{4}$/.test(value)) return true;
  return separated && /^0[0-9]{8,11}$/.test(d);
}

const LABELS: Record<PiiKind, string> = { email: "[EMAIL]", phone: "[PHONE]", iban: "[IBAN]", card: "[CARD]", ip: "[IP]", url: "[SECRET]" };

function hideable(c: string): boolean {
  const code = c.charCodeAt(0);
  return /[A-Za-z0-9]/.test(c) || (code >= 0x0660 && code <= 0x0669) || (code >= 0x06f0 && code <= 0x06f9);
}

function stars(value: string, keep: number): string {
  const chars = value.split("");
  const total = chars.filter(hideable).length;
  let seen = 0;
  return chars.map((c) => {
    if (!hideable(c)) return c;
    seen++;
    return seen > total - keep ? c : "*";
  }).join("");
}

function partial(kind: PiiKind, value: string): string {
  switch (kind) {
    case "email": return value.slice(0, 1) + "***" + value.slice(value.indexOf("@"));
    case "phone": return stars(value, 2);
    case "card": return stars(value, 4);
    case "iban": return value.slice(0, 2) + stars(value.slice(2), 4);
    case "ip": {
      const dot = value.indexOf(".");
      const colon = value.indexOf(":");
      const cut = dot < 0 ? colon : colon < 0 ? dot : Math.min(dot, colon);
      return value.slice(0, cut + 1) + stars(value.slice(cut + 1), 0);
    }
    default: return "***";
  }
}

export function applyMask(text: string, spans: readonly PiiSpan[], mask: MaskStyle): string {
  let out = "";
  let pos = 0;
  for (const s of spans) {
    out += text.slice(pos, s.start);
    const value = text.slice(s.start, s.end);
    out += mask === "stars" ? stars(value, 0) : mask === "partial" ? partial(s.kind, value) : LABELS[s.kind];
    pos = s.end;
  }
  return out + text.slice(pos);
}

export function counts(spans: readonly PiiSpan[]): number[] {
  return ALL_KINDS.map((k) => spans.filter((s) => s.kind === k).length);
}
