// SPDX-License-Identifier: GPL-3.0-or-later
// Money maths for the business utilities: currencies, invoice/receipt/quote totals and the small calculators.

/** Currencies offered, with the decimals people actually use (LBP and IQD have no coins in use, so no decimals). */
export const CURRENCIES: readonly { code: string; decimals: number }[] = [
  { code: "USD", decimals: 2 },
  { code: "LBP", decimals: 0 },
  { code: "AED", decimals: 2 },
  { code: "SAR", decimals: 2 },
  { code: "QAR", decimals: 2 },
  { code: "KWD", decimals: 3 },
  { code: "BHD", decimals: 3 },
  { code: "OMR", decimals: 3 },
  { code: "JOD", decimals: 3 },
  { code: "EGP", decimals: 2 },
  { code: "IQD", decimals: 0 },
  { code: "SYP", decimals: 0 },
  { code: "TRY", decimals: 2 },
  { code: "MAD", decimals: 2 },
  { code: "TND", decimals: 3 },
  { code: "DZD", decimals: 2 },
  { code: "LYD", decimals: 3 },
  { code: "EUR", decimals: 2 },
  { code: "GBP", decimals: 2 },
];

export function decimalsOf(code: string): number {
  return CURRENCIES.find((c) => c.code === code)?.decimals ?? 2;
}

export function roundMoney(x: number, decimals: number): number {
  const f = 10 ** decimals;
  // Round half away from zero on the decimal value, not the binary one (1.005 -> 1.01).
  const v = Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9) / f;
  return Object.is(v, -0) ? 0 : v;
}

/** "1,234.50 US$" style text in the page language, Western digits; the code itself when the browser has no symbol. */
export function formatMoney(x: number, code: string, locale: string): string {
  const d = decimalsOf(code);
  try {
    return new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : "en", { style: "currency", currency: code, minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
  } catch {
    return `${x.toFixed(d)} ${code}`;
  }
}

// ---------- Invoice, receipt, quote ----------

export interface DocLine {
  description: string;
  qty: number;
  price: number;
  /** % off this line */
  discount: number;
}

export interface DocTax {
  label: string;
  /** % */
  rate: number;
}

export interface DocTotalsInput {
  lines: DocLine[];
  /** % off the whole document, before tax */
  discount: number;
  taxes: DocTax[];
  shipping: number;
  /** amount already paid (receipts, deposits) */
  paid: number;
  currency: string;
}

export interface DocTotals {
  lineTotals: number[];
  subtotal: number;
  discountAmount: number;
  taxable: number;
  taxAmounts: number[];
  shipping: number;
  total: number;
  paid: number;
  balance: number;
}

export function docTotals(d: DocTotalsInput): DocTotals {
  const dec = decimalsOf(d.currency);
  const n = (x: number) => (Number.isFinite(x) ? x : 0);
  const lineTotals = d.lines.map((l) => roundMoney(n(l.qty) * n(l.price) * (1 - n(l.discount) / 100), dec));
  const subtotal = roundMoney(lineTotals.reduce((s, x) => s + x, 0), dec);
  const discountAmount = roundMoney((subtotal * n(d.discount)) / 100, dec);
  const taxable = roundMoney(subtotal - discountAmount, dec);
  const taxAmounts = d.taxes.map((t) => roundMoney((taxable * n(t.rate)) / 100, dec));
  const shipping = roundMoney(n(d.shipping), dec);
  const total = roundMoney(taxable + taxAmounts.reduce((s, x) => s + x, 0) + shipping, dec);
  const paid = roundMoney(n(d.paid), dec);
  return { lineTotals, subtotal, discountAmount, taxable, taxAmounts, shipping, total, paid, balance: roundMoney(total - paid, dec) };
}

// ---------- Calculators ----------

/** VAT: add to a net price, or take out of a gross (VAT-inclusive) price. */
export function vat(amount: number, ratePct: number, mode: "add" | "remove") {
  const r = ratePct / 100;
  const net = mode === "add" ? amount : amount / (1 + r);
  const gross = mode === "add" ? amount * (1 + r) : amount;
  return { net, tax: gross - net, gross };
}

export function discount(price: number, pct: number) {
  const saved = (price * pct) / 100;
  return { saved, final: price - saved };
}

export function markup(cost: number, pct: number) {
  const profit = (cost * pct) / 100;
  const price = cost + profit;
  return { profit, price, margin: price ? (profit / price) * 100 : NaN };
}

/** From cost and price: profit, margin (share of the price) and markup (share of the cost). */
export function margin(cost: number, price: number) {
  const profit = price - cost;
  return { profit, margin: price ? (profit / price) * 100 : NaN, markup: cost ? (profit / cost) * 100 : NaN };
}

/** The price that gives a target margin %: cost / (1 - m). */
export function priceForMargin(cost: number, marginPct: number): number {
  return marginPct >= 100 ? NaN : cost / (1 - marginPct / 100);
}

export function breakEven(fixed: number, price: number, variable: number) {
  const contribution = price - variable;
  if (contribution <= 0) return { units: NaN, revenue: NaN, contribution, contributionRatio: NaN };
  const units = fixed / contribution;
  return { units, unitsRounded: Math.ceil(units - 1e-9), revenue: units * price, contribution, contributionRatio: (contribution / price) * 100 };
}

/** ROAS = revenue / ad spend; ROI = profit / total cost; break-even ROAS = 1 / gross margin. */
export function adReturns(spend: number, revenue: number, otherCosts: number, grossMarginPct: number) {
  const cost = spend + otherCosts;
  const grossProfit = (revenue * grossMarginPct) / 100;
  return {
    roas: spend ? revenue / spend : NaN,
    roi: cost ? ((revenue - cost) / cost) * 100 : NaN,
    profitRoi: cost ? ((grossProfit - cost) / cost) * 100 : NaN,
    breakEvenRoas: grossMarginPct > 0 ? 100 / grossMarginPct : NaN,
  };
}

export type PayPeriod = "hour" | "day" | "week" | "month" | "year";

/** Converts pay between periods from the hours and days actually worked; a month is a twelfth of the year. */
export function convertPay(amount: number, from: PayPeriod, hoursPerDay: number, daysPerWeek: number, weeksPerYear: number): Record<PayPeriod, number> {
  const perYear: Record<PayPeriod, number> = {
    hour: hoursPerDay * daysPerWeek * weeksPerYear,
    day: daysPerWeek * weeksPerYear,
    week: weeksPerYear,
    month: 12,
    year: 1,
  };
  const yearly = amount * perYear[from];
  return { hour: yearly / perYear.hour, day: yearly / perYear.day, week: yearly / perYear.week, month: yearly / 12, year: yearly };
}
