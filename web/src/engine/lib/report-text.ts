// SPDX-License-Identifier: GPL-3.0-or-later
// Text of the reports tools write into files (inspection, comparison, duplicates), in English or Arabic. The strings are a copy of the
// Windows app's "report.*" keys (src/DropFlow.Core/Resources/strings.*.json); a .NET test fails when they drift apart.

import strings from "./report-strings.json";

export type ReportLanguage = "en" | "ar";

export function reportLanguage(locale: string | undefined, option?: unknown): ReportLanguage {
  if (option === "ar" || option === "en") return option;
  return locale === "ar" ? "ar" : "en";
}

/** The string for a key ("inspect.title", "kind.image"), with {0}, {1}... filled in. */
export function rs(language: ReportLanguage, key: string, ...args: (string | number)[]): string {
  const table = (strings as Record<string, Record<string, string>>)[language];
  const text = table[key] ?? (strings as Record<string, Record<string, string>>).en[key] ?? key;
  return text.replace(/\{(\d+)\}/g, (m, i: string) => (Number(i) < args.length ? String(args[Number(i)]) : m));
}

/** "1,234,567". */
export function grouped(n: number): string {
  const digits = String(Math.abs(Math.trunc(n)));
  let out = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ",";
    out += digits[i];
  }
  return (n < 0 ? "-" : "") + out;
}

/** "12.1 KB": powers of 1024, one decimal. */
export function human(size: number): string {
  const units = ["KB", "MB", "GB", "TB"];
  let v = size / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return (Math.floor(v * 10 + 0.5) / 10).toFixed(1) + " " + units[u];
}

/** "12,345 bytes (12.1 KB)"; below 1 KB only the bytes. */
export function sizeText(size: number, language: ReportLanguage): string {
  const bytes = rs(language, "inspect.bytes", grouped(size));
  return size < 1024 ? bytes : `${bytes} (${human(size)})`;
}
