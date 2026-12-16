// SPDX-License-Identifier: GPL-3.0-or-later
// Everyday calculators: percentages, loans (amortisation), compound interest, savings goals, BMI, tips, fuel.

export const percent = {
  /** x% of y */
  of: (x: number, y: number) => (x / 100) * y,
  /** x is what % of y */
  ratio: (x: number, y: number) => (y ? (x / y) * 100 : NaN),
  /** % change from x to y */
  change: (x: number, y: number) => (x ? ((y - x) / Math.abs(x)) * 100 : NaN),
  /** y increased / decreased by x% */
  apply: (y: number, x: number) => y * (1 + x / 100),
  /** the original value before an x% change gave y */
  reverse: (y: number, x: number) => (x === -100 ? NaN : y / (1 + x / 100)),
};

// ---------- Loans ----------

export interface AmortRow {
  n: number;
  payment: number;
  principal: number;
  interest: number;
  balance: number;
}

/** Monthly payment of a fixed-rate loan (annual rate in %, term in months). */
export function loanPayment(principal: number, annualRatePct: number, months: number): number {
  const i = annualRatePct / 100 / 12;
  if (months <= 0) return NaN;
  if (i === 0) return principal / months;
  return (principal * i) / (1 - (1 + i) ** -months);
}

/** Month-by-month schedule, with optional extra payment each month; the last payment is trimmed to the balance. */
export function amortize(principal: number, annualRatePct: number, months: number, extra = 0): { rows: AmortRow[]; payment: number; totalInterest: number; totalPaid: number } {
  const i = annualRatePct / 100 / 12;
  const payment = loanPayment(principal, annualRatePct, months);
  const rows: AmortRow[] = [];
  let balance = principal;
  for (let n = 1; n <= months && balance > 1e-9; n++) {
    const interest = balance * i;
    let pay = payment + extra;
    if (pay > balance + interest) pay = balance + interest;
    const p = pay - interest;
    balance = Math.max(0, balance - p);
    rows.push({ n, payment: pay, principal: p, interest, balance });
  }
  const totalInterest = rows.reduce((s, r) => s + r.interest, 0);
  return { rows, payment, totalInterest, totalPaid: principal + totalInterest };
}

/** CSV (comma, CRLF, a header row) of a schedule; numbers with 2 decimals and a dot so every spreadsheet reads them. */
export function amortCsv(rows: AmortRow[], headers: [string, string, string, string, string]): string {
  const q = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [headers.map(q).join(","), ...rows.map((r) => [r.n, r.payment.toFixed(2), r.principal.toFixed(2), r.interest.toFixed(2), r.balance.toFixed(2)].join(","))].join("\r\n") + "\r\n";
}

// ---------- Compound interest ----------

export interface GrowthRow {
  year: number;
  contributions: number;
  interest: number;
  balance: number;
}

/**
 * Balance after `years` with interest compounded `perYear` times a year and a contribution added at the end of each month.
 * Simulated month by month (the effective monthly rate matches the compounding), so the yearly table is exact.
 */
export function compound(principal: number, annualRatePct: number, years: number, perYear: number, monthly: number): { rows: GrowthRow[]; balance: number; contributions: number; interest: number } {
  const monthlyRate = (1 + annualRatePct / 100 / perYear) ** (perYear / 12) - 1;
  let balance = principal;
  let contributions = principal;
  const rows: GrowthRow[] = [];
  const months = Math.round(years * 12);
  for (let m = 1; m <= months; m++) {
    balance = balance * (1 + monthlyRate) + monthly;
    contributions += monthly;
    if (m % 12 === 0 || m === months) rows.push({ year: Math.ceil(m / 12), contributions, interest: balance - contributions, balance });
  }
  return { rows, balance, contributions, interest: balance - contributions };
}

/** Monthly saving needed to reach `goal` in `months`, starting from `current`, with an annual return (compounded monthly). */
export function savingsNeeded(goal: number, current: number, annualRatePct: number, months: number): number {
  if (months <= 0) return NaN;
  const i = annualRatePct / 100 / 12;
  const grown = current * (1 + i) ** months;
  const left = goal - grown;
  if (left <= 0) return 0;
  return i === 0 ? left / months : (left * i) / ((1 + i) ** months - 1);
}

/** Months to reach `goal` saving `monthly`; Infinity when it never gets there. */
export function monthsToGoal(goal: number, current: number, annualRatePct: number, monthly: number): number {
  const i = annualRatePct / 100 / 12;
  let b = current;
  for (let m = 0; m <= 1200; m++) {
    if (b >= goal - 1e-9) return m;
    b = b * (1 + i) + monthly;
  }
  return Infinity;
}

// ---------- BMI ----------

export type BmiClass = "under" | "normal" | "over" | "obese1" | "obese2" | "obese3";

/** WHO adult classes (18 years and over). */
export function bmi(weightKg: number, heightCm: number): { bmi: number; cls: BmiClass; healthyMin: number; healthyMax: number } {
  const m = heightCm / 100;
  const v = weightKg / (m * m);
  const cls: BmiClass = v < 18.5 ? "under" : v < 25 ? "normal" : v < 30 ? "over" : v < 35 ? "obese1" : v < 40 ? "obese2" : "obese3";
  return { bmi: v, cls, healthyMin: 18.5 * m * m, healthyMax: 24.9 * m * m };
}

export const lbToKg = (lb: number) => lb * 0.45359237;
export const inToCm = (inch: number) => inch * 2.54;

// ---------- Tip and split ----------

export function tipSplit(bill: number, tipPct: number, people: number, roundUp: boolean) {
  const tip = (bill * tipPct) / 100;
  const total = bill + tip;
  const n = Math.max(1, Math.floor(people));
  let each = total / n;
  if (roundUp) each = Math.ceil(each - 1e-9);
  return { tip, total, each, collected: each * n };
}

// ---------- Fuel ----------

export type Consumption = "l100" | "kml" | "mpg-us" | "mpg-uk";

/** Litres needed for `km` kilometres; consumption in the chosen unit (US gallon 3.785411784 L, UK gallon 4.54609 L, mile 1.609344 km). */
export function fuelLitres(km: number, value: number, unit: Consumption): number {
  switch (unit) {
    case "l100":
      return (km * value) / 100;
    case "kml":
      return km / value;
    case "mpg-us":
      return (km / 1.609344 / value) * 3.785411784;
    case "mpg-uk":
      return (km / 1.609344 / value) * 4.54609;
  }
}

export function fuelCost(km: number, value: number, unit: Consumption, pricePerLitre: number, people = 1, roundTrip = false) {
  const distance = roundTrip ? km * 2 : km;
  const litres = fuelLitres(distance, value, unit);
  const cost = litres * pricePerLitre;
  return { distance, litres, cost, each: cost / Math.max(1, people) };
}
