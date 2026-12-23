// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from "vitest";
import { redact } from "@/utilities/dev/extract";
import { convertDigits } from "@/utilities/dev/text-tools";
import { ARABIC_WORDS, ENGLISH_WORDS } from "@/utilities/dev/wordlists";
import { docTotals, vat } from "@/utilities/studio/business";
import { age, gregorianToHijri, hijriToGregorian } from "@/utilities/studio/dates";
import { zakat } from "@/utilities/studio/zakat";
import { PAGE_GUIDES } from "../page-guides";

// The numbers in the guide texts (messages/page-guides) are what the tools really answer. Change a tool, and its text must follow.
const says = (slug: string, ...parts: string[]) => {
  for (const l of ["ar", "en"]) for (const p of parts) expect(JSON.stringify(PAGE_GUIDES[l][`/tools/${slug}`]), `${l} ${slug}`).toContain(p);
};

it("zakat, VAT and invoice", () => {
  const z = zakat({ cash: 5000, bank: 3000, goldGrams: 100, goldKarat: 24, silverGrams: 0, investments: 0, tradeGoods: 0, receivables: 0, debts: 1000, goldPrice: 80, silverPrice: 0, basis: "gold" });
  expect([z.nisab, z.total, z.zakat]).toEqual([6800, 15000, 375]);
  says("zakat-calculator", "6,800", "15,000", "375");
  expect(vat(200, 11, "add").gross).toBeCloseTo(222);
  expect(vat(230, 15, "remove").net).toBeCloseTo(200);
  says("vat-calculator", "222", "÷ 1.15 = 200");
  const d = docTotals({ lines: [{ description: "", qty: 3, price: 40, discount: 0 }], discount: 10, taxes: [{ label: "", rate: 11 }], shipping: 0, paid: 0, currency: "USD" });
  expect([d.subtotal, d.taxable, d.taxAmounts[0], d.total]).toEqual([120, 108, 11.88, 119.88]);
  says("invoice-generator", "11.88", "119.88");
});

it("age and Hijri dates", () => {
  expect(age({ y: 1995, m: 5, d: 10 }, { y: 2027, m: 1, d: 1 })).toMatchObject({ years: 31, months: 7, days: 22 });
  expect(gregorianToHijri({ y: 1995, m: 5, d: 10 })).toMatchObject({ y: 1415, m: 12, d: 10 });
  expect(gregorianToHijri({ y: 2027, m: 1, d: 1 })).toMatchObject({ y: 1448, m: 7, d: 23 });
  expect(hijriToGregorian({ y: 1448, m: 9, d: 1 })).toMatchObject({ y: 2027, m: 2, d: 8 });
  says("age-calculator", "31", "22", "1415");
  says("hijri-converter", "23", "1448", "1415");
});

it("digits, word lists and hidden data", () => {
  expect(convertDigits("1,250.75", "arabic", true)).toBe("١٬٢٥٠٫٧٥");
  expect(convertDigits("٠٣ ١٢٣ ٤٥٦", "western")).toBe("03 123 456");
  says("arabic-numerals", "١٬٢٥٠٫٧٥", "03 123 456");
  says("passphrase-generator", String(ENGLISH_WORDS.length), String(ARABIC_WORDS.length));
  expect(redact("sara@example.com", ["email"], "partial", {} as never).text).toBe("s•••@example.com");
  says("pii-redactor", "s•••@example.com");
});
