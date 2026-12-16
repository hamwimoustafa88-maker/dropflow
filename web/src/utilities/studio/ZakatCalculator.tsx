"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Zakat on money and gold/silver held for a lunar year: 2.5 % above the nisab (85 g gold or 595 g silver).
// Prices are typed by the user and never fetched.
import { useTranslations } from "next-intl";
import { ToolPanel } from "../ui";
import { NumberField, Results, Segmented, useFormat, useStored, Button } from "./kit";
import { GOLD_NISAB_G, SILVER_NISAB_G, zakat, type ZakatInput } from "./zakat";

const START: ZakatInput = { cash: 0, bank: 0, goldGrams: 0, goldKarat: 21, silverGrams: 0, investments: 0, tradeGoods: 0, receivables: 0, debts: 0, goldPrice: 0, silverPrice: 0, basis: "silver" };

export default function ZakatCalculator() {
  const t = useTranslations("utilities.zakat-calculator");
  const fmt = useFormat();
  const [z, setZ, clear] = useStored<ZakatInput>("dropflow.tools.zakat", START);
  const set = (p: Partial<ZakatInput>) => setZ((x) => ({ ...x, ...p }));
  const r = zakat(z);
  const field = (k: keyof ZakatInput, label: string, hint?: string, suffix?: string) => (
    <NumberField label={label} value={z[k] as number} min={0} onChange={(n) => set({ [k]: n } as Partial<ZakatInput>)} hint={hint} suffix={suffix} testId={`zakat-${k}`} />
  );
  return (
    <ToolPanel>
      <p className="text-sm text-muted">{t("about")}</p>
      <h2 className="mt-5 text-sm font-bold">{t("prices")}</h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        {field("goldPrice", t("goldPrice"), t("priceHint"))}
        {field("silverPrice", t("silverPrice"), t("priceHint"))}
      </div>
      <div className="mt-4">
        <Segmented label={t("basis")} value={z.basis} onChange={(b) => set({ basis: b })} options={[["silver", t("silver", { g: SILVER_NISAB_G })], ["gold", t("gold", { g: GOLD_NISAB_G })], ["lower", t("lower")]]} testId="zakat-basis" />
        <p className="mt-1 text-xs text-muted">{t("basisHint")}</p>
      </div>
      <h2 className="mt-6 text-sm font-bold">{t("wealth")}</h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        {field("cash", t("cash"))}
        {field("bank", t("bank"))}
        {field("goldGrams", t("goldGrams"), t("goldHint"), t("grams"))}
        {field("goldKarat", t("karat"), undefined, "K")}
        {field("silverGrams", t("silverGrams"), undefined, t("grams"))}
        {field("investments", t("investments"))}
        {field("tradeGoods", t("tradeGoods"))}
        {field("receivables", t("receivables"))}
        {field("debts", t("debts"), t("debtsHint"))}
      </div>
      <Results
        rows={[
          [t("total"), fmt(r.total), "total"],
          [t("nisab"), Number.isFinite(r.nisab) ? fmt(r.nisab) : t("needPrice"), "nisab"],
          [t("zakat"), r.due ? fmt(r.zakat) : t("notDue"), "zakat"],
        ]}
        testId="zakat-results"
      />
      <p className="mt-4 text-xs text-muted">{t("disclaimer")}</p>
      <div className="mt-3"><Button onClick={clear}>{t("clear")}</Button></div>
    </ToolPanel>
  );
}
