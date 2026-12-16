// SPDX-License-Identifier: GPL-3.0-or-later
// Ready-made patterns for the regex tester. They are practical, not exhaustive validators (an e-mail address can be valid
// and still not match; RFC 5322 in full is not a regular expression anyone should use). Each has a sample it matches.

export type LibraryPattern = { id: string; pattern: string; flags: string; sample: string };

export const REGEX_LIBRARY: readonly LibraryPattern[] = [
  { id: "email", pattern: String.raw`[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}.\-]+\.\p{L}{2,}`, flags: "gu", sample: "write to info@example.com or سامي@مثال.شبكة" },
  { id: "url", pattern: String.raw`https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]`, flags: "gi", sample: "See https://dropflow.scouthub.dev/en/tools, then http://example.org/a?b=1." },
  { id: "ipv4", pattern: String.raw`\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b`, flags: "g", sample: "gateway 192.168.1.1, not 256.1.1.1" },
  { id: "ipv6", pattern: String.raw`(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,7}:|(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|::(?:[0-9a-fA-F]{1,4}:){0,5}[0-9a-fA-F]{1,4}|::`, flags: "g", sample: "2001:db8::1 and fe80:0:0:0:0:0:0:1" },
  { id: "arabicLetters", pattern: String.raw`[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FF]+`, flags: "g", sample: "DropFlow محو\u0651ل ملفات محلي" },
  { id: "arabicDigits", pattern: String.raw`[\u0660-\u0669\u06F0-\u06F9]+`, flags: "g", sample: "الطلب رقم ١٢٣ والهاتف ۰۹۱۲" },
  { id: "phoneLebanon", pattern: String.raw`(?:\+961|00961|0)?[\s-]?(?:3|7[0168]|81)[\s-]?\d{3}[\s-]?\d{3}\b`, flags: "g", sample: "Call +961 3 123 456 or 71-123-456" },
  { id: "phoneGulf", pattern: String.raw`(?:\+|00)(?:971|966|965|974|973|968)[\s-]?\d{1,2}[\s-]?\d{3}[\s-]?\d{3,4}\b|\b05\d[\s-]?\d{3}[\s-]?\d{4}\b`, flags: "g", sample: "UAE +971 50 123 4567, KSA 0551234567" },
  { id: "phoneIntl", pattern: String.raw`(?:\+|00)[1-9]\d{0,3}(?:[\s.-]?\d{2,4}){2,5}`, flags: "g", sample: "+44 20 7946 0958 or 0033 1 23 45 67 89" },
  { id: "dateIso", pattern: String.raw`\b\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b`, flags: "g", sample: "From 2026-12-16 to 2027-01-31" },
  { id: "dateDmy", pattern: String.raw`\b(?:0?[1-9]|[12]\d|3[01])[\/.-](?:0?[1-9]|1[0-2])[\/.-]\d{4}\b`, flags: "g", sample: "16/12/2026 and 1.2.2027" },
  { id: "time24", pattern: String.raw`\b(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b`, flags: "g", sample: "Meet at 09:30 or 18:45:10" },
  { id: "hashtag", pattern: String.raw`#[\p{L}\p{N}_]+`, flags: "gu", sample: "#DropFlow #تحويل_ملفات" },
  { id: "hexColor", pattern: String.raw`#(?:[0-9a-fA-F]{3}){1,2}\b`, flags: "g", sample: "color: #7c3aed; background: #fff" },
  { id: "uuid", pattern: String.raw`\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}\b`, flags: "g", sample: "id 0189e0a1-2b3c-7fff-bfff-ffffffffffff" },
  { id: "number", pattern: String.raw`-?\d+(?:[.,]\d+)?`, flags: "g", sample: "Total 12.50, discount -3, 1,5 kg" },
];
