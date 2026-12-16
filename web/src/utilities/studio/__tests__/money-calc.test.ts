import { describe, expect, it } from "vitest";
import { adReturns, breakEven, convertPay, CURRENCIES, discount, docTotals, formatMoney, margin, markup, priceForMargin, roundMoney, vat } from "../business";
import { amortCsv, amortize, bmi, compound, fuelCost, fuelLitres, loanPayment, monthsToGoal, percent, savingsNeeded, tipSplit } from "../calc";
import { convertUnit, tidyNumber, unitsOf, UNIT_CATEGORIES } from "../units";
import { zakat } from "../zakat";

describe("money", () => {
  it("has the requested currencies with their decimals", () => {
    const codes = CURRENCIES.map((c) => c.code);
    for (const c of ["LBP", "USD", "AED", "SAR", "EGP", "JOD", "KWD", "QAR", "OMR", "BHD", "EUR", "GBP", "TRY", "MAD", "TND", "DZD", "IQD"]) expect(codes).toContain(c);
    expect(codes.length).toBeGreaterThanOrEqual(16);
    expect(CURRENCIES.find((c) => c.code === "KWD")!.decimals).toBe(3);
    expect(CURRENCIES.find((c) => c.code === "LBP")!.decimals).toBe(0);
  });
  it("rounds half away from zero on the decimal value", () => {
    expect(roundMoney(1.005, 2)).toBe(1.01);
    expect(roundMoney(-1.005, 2)).toBe(-1.01);
    expect(roundMoney(2.0005, 3)).toBe(2.001);
    expect(roundMoney(89_500.4, 0)).toBe(89_500);
  });
  it("formats with Western digits in Arabic", () => {
    expect(formatMoney(1234.5, "USD", "en")).toBe("$1,234.50");
    expect(formatMoney(1234.5, "KWD", "ar")).toMatch(/1,234\.500|1٬234٫500|1,234.500/);
    expect(formatMoney(1500000, "LBP", "ar")).toMatch(/1,500,000|1٬500٬000/);
  });
  it("document totals: line discounts, document discount, two taxes, shipping, paid", () => {
    const t = docTotals({
      lines: [
        { description: "a", qty: 2, price: 50, discount: 10 },
        { description: "b", qty: 1, price: 19.99, discount: 0 },
      ],
      discount: 5,
      taxes: [
        { label: "VAT", rate: 11 },
        { label: "stamp", rate: 0.3 },
      ],
      shipping: 5,
      paid: 50,
      currency: "USD",
    });
    expect(t.lineTotals).toEqual([90, 19.99]);
    expect(t.subtotal).toBe(109.99);
    expect(t.discountAmount).toBe(5.5);
    expect(t.taxable).toBe(104.49);
    expect(t.taxAmounts).toEqual([11.49, 0.31]);
    expect(t.total).toBe(121.29);
    expect(t.balance).toBe(71.29);
  });
  it("calculators", () => {
    expect(vat(100, 15, "add").gross).toBeCloseTo(115, 9);
    const r = vat(115, 15, "remove");
    expect(r.net).toBeCloseTo(100, 9);
    expect(r.tax).toBeCloseTo(15, 9);
    expect(discount(80, 25)).toEqual({ saved: 20, final: 60 });
    expect(markup(80, 25).price).toBe(100);
    expect(markup(80, 25).margin).toBe(20);
    expect(margin(60, 100)).toEqual({ profit: 40, margin: 40, markup: (40 / 60) * 100 });
    expect(priceForMargin(60, 40)).toBeCloseTo(100, 9);
    const be = breakEven(10_000, 50, 30);
    expect(be.units).toBe(500);
    expect(be.revenue).toBe(25_000);
    expect(Number.isNaN(breakEven(1, 10, 10).units)).toBe(true);
    const ad = adReturns(1000, 4000, 500, 40);
    expect(ad.roas).toBe(4);
    expect(ad.roi).toBe(((4000 - 1500) / 1500) * 100);
    expect(ad.breakEvenRoas).toBe(2.5);
    const pay = convertPay(20, "hour", 8, 5, 52);
    expect(pay.year).toBe(41_600);
    expect(pay.month).toBeCloseTo(3466.67, 2);
    expect(pay.day).toBe(160);
    expect(convertPay(pay.month, "month", 8, 5, 52).hour).toBeCloseTo(20, 9);
  });
});

describe("calculators", () => {
  it("percentages", () => {
    expect(percent.of(15, 200)).toBe(30);
    expect(percent.ratio(30, 200)).toBe(15);
    expect(percent.change(80, 100)).toBe(25);
    expect(percent.change(100, 80)).toBe(-20);
    expect(percent.reverse(115, 15)).toBeCloseTo(100, 9);
  });
  it("loan: payment formula and schedule that ends at zero", () => {
    // 200,000 at 6 % over 30 years: 1,199.10 a month (standard example)
    expect(loanPayment(200_000, 6, 360)).toBeCloseTo(1199.1, 2);
    expect(loanPayment(1200, 0, 12)).toBe(100);
    const a = amortize(10_000, 5, 12);
    expect(a.rows).toHaveLength(12);
    expect(a.rows.at(-1)!.balance).toBeCloseTo(0, 6);
    expect(a.totalInterest).toBeCloseTo(a.payment * 12 - 10_000, 6);
    const fast = amortize(10_000, 5, 12, 500);
    expect(fast.rows.length).toBeLessThan(12);
    expect(fast.totalInterest).toBeLessThan(a.totalInterest);
    const csv = amortCsv(a.rows.slice(0, 2), ["Month", "Payment", "Principal", "Interest", "Balance"]);
    expect(csv.split("\r\n")[0]).toBe("Month,Payment,Principal,Interest,Balance");
    expect(csv.split("\r\n")[1]).toMatch(/^1,856\.07,814\.41,41\.67,9185\.59$/);
  });
  it("compound interest", () => {
    // 1000 at 5 % compounded yearly for 10 years = 1628.89
    expect(compound(1000, 5, 10, 1, 0).balance).toBeCloseTo(1628.89, 2);
    // monthly compounding: 1000 * (1 + .05/12)^120 = 1647.01
    expect(compound(1000, 5, 10, 12, 0).balance).toBeCloseTo(1647.01, 2);
    const c = compound(0, 0, 2, 12, 100);
    expect(c.balance).toBe(2400);
    expect(c.rows).toHaveLength(2);
  });
  it("savings goal", () => {
    expect(savingsNeeded(1200, 0, 0, 12)).toBe(100);
    expect(savingsNeeded(100, 200, 0, 12)).toBe(0);
    const m = savingsNeeded(10_000, 1000, 6, 24);
    expect(monthsToGoal(10_000, 1000, 6, m + 0.01)).toBe(24);
    expect(monthsToGoal(10_000, 0, 0, 0)).toBe(Infinity);
  });
  it("BMI (WHO classes)", () => {
    const r = bmi(70, 175);
    expect(r.bmi).toBeCloseTo(22.86, 2);
    expect(r.cls).toBe("normal");
    expect(bmi(50, 175).cls).toBe("under");
    expect(bmi(95, 175).cls).toBe("obese1");
    expect(r.healthyMin).toBeCloseTo(56.66, 1);
  });
  it("tip, split and fuel", () => {
    expect(tipSplit(100, 15, 4, false)).toEqual({ tip: 15, total: 115, each: 28.75, collected: 115 });
    expect(tipSplit(100, 15, 4, true).each).toBe(29);
    expect(fuelLitres(100, 8, "l100")).toBe(8);
    expect(fuelLitres(100, 12.5, "kml")).toBe(8);
    expect(fuelLitres(160.9344, 25, "mpg-us")).toBeCloseTo(4 * 3.785411784, 9);
    expect(fuelCost(50, 8, "l100", 1.5, 2, true)).toMatchObject({ distance: 100, litres: 8, cost: 12, each: 6 });
  });
});

describe("units", () => {
  it("length, area (incl. dunam and feddan), volume, mass", () => {
    expect(convertUnit("length", 1, "mi", "km")).toBeCloseTo(1.609344, 12);
    expect(convertUnit("length", 1, "ft", "in")).toBeCloseTo(12, 12);
    expect(convertUnit("area", 1, "dunam", "m2")).toBe(1000);
    expect(convertUnit("area", 1, "dunam-iq", "dunam")).toBe(2.5);
    expect(convertUnit("area", 1, "ha", "dunam")).toBe(10);
    expect(convertUnit("area", 1, "feddan", "qirat")).toBeCloseTo(24, 12);
    expect(convertUnit("area", 1, "acre", "m2")).toBeCloseTo(4046.8564224, 6);
    expect(convertUnit("volume", 1, "gal-us", "l")).toBeCloseTo(3.785411784, 9);
    expect(convertUnit("volume", 1, "cup-us", "ml")).toBeCloseTo(236.5882365, 6);
    expect(convertUnit("mass", 1, "lb", "kg")).toBe(0.45359237);
    expect(convertUnit("mass", 1, "tola", "g")).toBeCloseTo(11.6638038, 9);
  });
  it("temperature, speed, data, time, pressure, energy", () => {
    expect(convertUnit("temperature", 100, "C", "F")).toBeCloseTo(212, 9);
    expect(convertUnit("temperature", -40, "F", "C")).toBeCloseTo(-40, 9);
    expect(convertUnit("temperature", 0, "C", "K")).toBeCloseTo(273.15, 9);
    expect(convertUnit("speed", 100, "km/h", "m/s")).toBeCloseTo(27.7777778, 6);
    expect(convertUnit("speed", 1, "kn", "km/h")).toBeCloseTo(1.852, 12);
    expect(convertUnit("data", 1, "GiB", "MB")).toBeCloseTo(1073.741824, 9);
    expect(convertUnit("data", 8, "b", "B")).toBe(1);
    expect(convertUnit("time", 1, "d", "h")).toBe(24);
    expect(convertUnit("pressure", 1, "atm", "kPa")).toBeCloseTo(101.325, 9);
    expect(convertUnit("pressure", 1, "psi", "kPa")).toBeCloseTo(6.894757, 5);
    expect(convertUnit("energy", 1, "kWh", "kJ")).toBe(3600);
    expect(convertUnit("energy", 1, "kcal", "kJ")).toBeCloseTo(4.184, 12);
    expect(Number.isNaN(convertUnit("length", 1, "kg", "m"))).toBe(true);
  });
  it("every category lists units and numbers are tidy", () => {
    for (const c of UNIT_CATEGORIES) expect(unitsOf(c).length).toBeGreaterThanOrEqual(3);
    expect(tidyNumber(0.1 + 0.2)).toBe("0.3");
    expect(tidyNumber(1.602176634e-19)).toBe("1.602177e-19");
  });
});

describe("zakat", () => {
  const base = { cash: 0, bank: 0, goldGrams: 0, goldKarat: 24, silverGrams: 0, investments: 0, tradeGoods: 0, receivables: 0, debts: 0, goldPrice: 100, silverPrice: 1, basis: "gold" as const };
  it("2.5 % when wealth reaches the gold nisab (85 g)", () => {
    expect(zakat({ ...base, cash: 8499 }).due).toBe(false);
    const r = zakat({ ...base, cash: 10_000 });
    expect(r.nisab).toBe(8500);
    expect(r.due).toBe(true);
    expect(r.zakat).toBe(250);
  });
  it("karat, silver nisab (595 g), the lower nisab, debts", () => {
    const r = zakat({ ...base, goldGrams: 100, goldKarat: 18, basis: "silver" });
    expect(r.goldValue).toBe(7500);
    expect(r.nisab).toBe(595);
    expect(r.zakat).toBe(187.5);
    expect(zakat({ ...base, cash: 1000, basis: "lower" }).nisab).toBe(595);
    expect(zakat({ ...base, cash: 10_000, debts: 2000 }).due).toBe(false);
  });
  it("no prices typed: no nisab, nothing due", () => {
    const r = zakat({ ...base, cash: 1e6, goldPrice: 0, silverPrice: 0 });
    expect(Number.isNaN(r.nisab)).toBe(true);
    expect(r.due).toBe(false);
  });
});
