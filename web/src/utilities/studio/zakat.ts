// SPDX-License-Identifier: GPL-3.0-or-later
// Zakat on wealth held for a lunar year: 2.5 % of zakatable wealth when it reaches the nisab.
// Nisab: 85 g of pure gold or 595 g of pure silver (the common modern equivalents of 20 mithqal and 200 dirhams).
// Prices are typed by the user; nothing is fetched. Scholars differ on details (which nisab, jewellery in use, debts):
// the page says so and the user chooses.

export const GOLD_NISAB_G = 85;
export const SILVER_NISAB_G = 595;
export const ZAKAT_RATE = 0.025;

export interface ZakatInput {
  cash: number;
  bank: number;
  /** grams of gold and their karat (24 = pure) */
  goldGrams: number;
  goldKarat: number;
  silverGrams: number;
  /** shares, trade goods at market value, money owed to you that you expect to receive */
  investments: number;
  tradeGoods: number;
  receivables: number;
  /** debts and bills due now (deducted) */
  debts: number;
  /** price of one gram of pure (24k) gold and of pure silver, in the same currency */
  goldPrice: number;
  silverPrice: number;
  basis: "gold" | "silver" | "lower";
}

export interface ZakatResult {
  goldValue: number;
  silverValue: number;
  total: number;
  nisabGold: number;
  nisabSilver: number;
  nisab: number;
  due: boolean;
  zakat: number;
}

export function zakat(i: ZakatInput): ZakatResult {
  const n = (x: number) => (Number.isFinite(x) && x > 0 ? x : 0);
  const pureGold = n(i.goldGrams) * (Math.min(24, n(i.goldKarat)) / 24);
  const goldValue = pureGold * n(i.goldPrice);
  const silverValue = n(i.silverGrams) * n(i.silverPrice);
  const total = Math.max(0, n(i.cash) + n(i.bank) + goldValue + silverValue + n(i.investments) + n(i.tradeGoods) + n(i.receivables) - n(i.debts));
  const nisabGold = GOLD_NISAB_G * n(i.goldPrice);
  const nisabSilver = SILVER_NISAB_G * n(i.silverPrice);
  const nisab = i.basis === "gold" ? nisabGold : i.basis === "silver" ? nisabSilver : Math.min(nisabGold || Infinity, nisabSilver || Infinity);
  const known = Number.isFinite(nisab) && nisab > 0;
  const due = known && total >= nisab;
  return { goldValue, silverValue, total, nisabGold, nisabSilver, nisab: known ? nisab : NaN, due, zakat: due ? total * ZAKAT_RATE : 0 };
}
