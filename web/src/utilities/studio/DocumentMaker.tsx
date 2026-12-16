"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Invoices, receipts and quotes in Arabic (right-to-left) or English: items, discounts, several tax lines, logo, 19
// currencies. The page shows a print-ready sheet; "Save as PDF" opens the browser's own print dialog. The draft is kept
// in this browser (localStorage) until you clear it; nothing is uploaded.
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { CURRENCIES, docTotals, formatMoney, type DocLine, type DocTax } from "./business";
import { Button, NumberField, SelectField, TextField, useStored } from "./kit";

export type DocKind = "invoice" | "receipt" | "quote";

interface Draft {
  currency: string;
  number: string;
  date: string;
  due: string;
  seller: string;
  sellerDetails: string;
  client: string;
  clientDetails: string;
  lines: DocLine[];
  discount: number;
  taxes: DocTax[];
  shipping: number;
  paid: number;
  method: string;
  notes: string;
  logo: string;
}

const today = () => new Date().toISOString().slice(0, 10);

// Prints only the sheet, on white paper with black text, whatever the screen theme.
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden !important; }
  [data-print-root], [data-print-root] * { visibility: visible !important; }
  [data-print-root] { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; margin: 0 !important;
    border: 0 !important; box-shadow: none !important; background: white !important; color: black !important; }
  [data-print-root] * { color: black !important; border-color: gray !important; background: transparent !important; }
  [data-print-root] img { max-height: 70px !important; }
}`;

export default function DocumentMaker({ kind }: { kind: DocKind }) {
  const slug = `${kind}-generator`;
  const t = useTranslations(`utilities.${slug}`);
  const locale = useLocale();
  const rtl = locale === "ar";
  const blank = (): Draft => ({
    currency: "USD",
    number: kind === "invoice" ? "INV-0001" : kind === "receipt" ? "RC-0001" : "Q-0001",
    date: today(),
    due: "",
    seller: "",
    sellerDetails: "",
    client: "",
    clientDetails: "",
    lines: [{ description: "", qty: 1, price: 0, discount: 0 }],
    discount: 0,
    taxes: [{ label: t("vat"), rate: 0 }],
    shipping: 0,
    paid: 0,
    method: "",
    notes: "",
    logo: "",
  });
  const [d, setD, clear] = useStored<Draft>(`dropflow.tools.${kind}`, blank());
  const [logoError, setLogoError] = useState(false);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const setLine = (i: number, p: Partial<DocLine>) => set({ lines: d.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const setTax = (i: number, p: Partial<DocTax>) => set({ taxes: d.taxes.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const paidNow = kind === "receipt" ? d.paid : kind === "invoice" ? d.paid : 0;
  const totals = docTotals({ ...d, paid: paidNow });
  const money = (x: number) => formatMoney(x, d.currency, locale);
  const dateText = (s: string) => {
    if (!s) return "";
    const dt = new Date(`${s}T12:00:00Z`);
    return Number.isNaN(dt.getTime()) ? s : new Intl.DateTimeFormat(rtl ? "ar-u-nu-latn" : "en", { dateStyle: "long", timeZone: "UTC" }).format(dt);
  };

  return (
    <ToolPanel>
      <style>{PRINT_CSS}</style>
      <p className="text-sm text-muted">{t("draftNote")}</p>
      {/* ---------- editor ---------- */}
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <SelectField label={t("currency")} value={d.currency} onChange={(v) => set({ currency: v })} options={CURRENCIES.map((c) => [c.code, `${c.code} — ${t(`currencies.${c.code}`)}`] as const)} testId="doc-currency" />
        <TextField label={t("number")} value={d.number} onChange={(v) => set({ number: v })} dir="ltr" testId="doc-number" />
        <TextField label={t("date")} type="date" value={d.date} onChange={(v) => set({ date: v })} testId="doc-date" />
        {kind !== "receipt" ? <TextField label={kind === "quote" ? t("validUntil") : t("due")} type="date" value={d.due} onChange={(v) => set({ due: v })} /> : null}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <TextField label={t("from")} value={d.seller} onChange={(v) => set({ seller: v })} dir="auto" testId="doc-seller" />
          <textarea dir="auto" rows={3} value={d.sellerDetails} onChange={(e) => set({ sellerDetails: e.target.value })} placeholder={t("detailsHint")} aria-label={t("fromDetails")} className="tool-input" />
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">{t("logo")}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="text-sm"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                // kept as a data URL in the draft, so it is limited to a small logo
                if (f.size > 300_000) return setLogoError(true);
                setLogoError(false);
                const r = new FileReader();
                r.onload = () => set({ logo: String(r.result) });
                r.readAsDataURL(f);
              }}
            />
            {logoError ? <span className="text-xs font-semibold text-warn">{t("logoTooBig")}</span> : null}
            {d.logo ? (
              <button type="button" className="self-start text-xs font-semibold text-primary" onClick={() => set({ logo: "" })}>
                {t("removeLogo")}
              </button>
            ) : null}
          </label>
        </div>
        <div className="grid content-start gap-2">
          <TextField label={kind === "receipt" ? t("receivedFrom") : t("to")} value={d.client} onChange={(v) => set({ client: v })} dir="auto" testId="doc-client" />
          <textarea dir="auto" rows={3} value={d.clientDetails} onChange={(e) => set({ clientDetails: e.target.value })} placeholder={t("detailsHint")} aria-label={t("toDetails")} className="tool-input" />
        </div>
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-bold">{t("items")}</legend>
        <ol className="mt-2 grid gap-3">
          {d.lines.map((l, i) => (
            <li key={i} className="grid items-end gap-2 rounded-2xl border border-border p-3 sm:grid-cols-[1fr_5rem_7rem_5rem_auto]">
              <TextField label={t("itemDescription")} value={l.description} onChange={(v) => setLine(i, { description: v })} dir="auto" testId={`doc-desc-${i}`} />
              <NumberField label={t("qty")} value={l.qty} min={0} onChange={(n) => setLine(i, { qty: n })} testId={`doc-qty-${i}`} />
              <NumberField label={t("price")} value={l.price} min={0} onChange={(n) => setLine(i, { price: n })} testId={`doc-price-${i}`} />
              <NumberField label={t("lineDiscount")} value={l.discount} min={0} max={100} onChange={(n) => setLine(i, { discount: n })} suffix="%" />
              <Button onClick={() => set({ lines: d.lines.filter((_, j) => j !== i) })} disabled={d.lines.length <= 1}>
                {t("remove")}
              </Button>
            </li>
          ))}
        </ol>
        <div className="mt-2">
          <Button onClick={() => set({ lines: [...d.lines, { description: "", qty: 1, price: 0, discount: 0 }] })} disabled={d.lines.length >= 60} testId="doc-add-line">
            {t("addItem")}
          </Button>
        </div>
      </fieldset>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <NumberField label={t("docDiscount")} value={d.discount} min={0} max={100} onChange={(n) => set({ discount: n })} suffix="%" />
        <NumberField label={t("shipping")} value={d.shipping} min={0} onChange={(n) => set({ shipping: n })} />
        {kind !== "quote" ? <NumberField label={kind === "receipt" ? t("amountPaid") : t("paid")} value={d.paid} min={0} onChange={(n) => set({ paid: n })} testId="doc-paid" /> : null}
        {kind === "receipt" ? <TextField label={t("method")} value={d.method} onChange={(v) => set({ method: v })} dir="auto" placeholder={t("methodHint")} /> : null}
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm font-bold">{t("taxes")}</legend>
        <ul className="mt-2 grid gap-2">
          {d.taxes.map((x, i) => (
            <li key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_8rem_auto]">
              <TextField label={t("taxName")} value={x.label} onChange={(v) => setTax(i, { label: v })} dir="auto" />
              <NumberField label={t("taxRate")} value={x.rate} min={0} max={100} onChange={(n) => setTax(i, { rate: n })} suffix="%" testId={`doc-tax-${i}`} />
              <Button onClick={() => set({ taxes: d.taxes.filter((_, j) => j !== i) })}>{t("remove")}</Button>
            </li>
          ))}
        </ul>
        <div className="mt-2">
          <Button onClick={() => set({ taxes: [...d.taxes, { label: t("tax"), rate: 0 }] })} disabled={d.taxes.length >= 4}>
            {t("addTax")}
          </Button>
        </div>
      </fieldset>
      <label className="mt-4 flex flex-col gap-1.5 text-sm">
        <span className="font-semibold">{t("notes")}</span>
        <textarea dir="auto" rows={3} value={d.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={t("notesHint")} className="tool-input" />
      </label>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button primary onClick={() => window.print()} testId="doc-print">
          {t("print")}
        </Button>
        <Button
          onClick={() => {
            if (window.confirm(t("clearConfirm"))) clear();
          }}
          testId="doc-clear"
        >
          {t("clearDraft")}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">{t("printHint")}</p>

      {/* ---------- the sheet ---------- */}
      <article dir={rtl ? "rtl" : "ltr"} data-print-root className="mt-8 rounded-3xl border border-border bg-surface p-6 text-fg shadow-soft sm:p-10" data-testid="doc-sheet">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element -- the user's own logo, a local data: URL */}
            {d.logo ? <img src={d.logo} alt={t("logo")} className="mb-3 max-h-16 max-w-48 object-contain" /> : null}
            <p className="text-lg font-bold" dir="auto">
              {d.seller || t("yourBusiness")}
            </p>
            <p className="whitespace-pre-line text-sm text-muted" dir="auto">
              {d.sellerDetails}
            </p>
          </div>
          <div className="text-end">
            <h2 className="text-3xl font-bold tracking-tight" data-testid="doc-title">
              {t("docTitle")}
            </h2>
            <p className="mt-1 text-sm">
              {t("numberShort")}: <span dir="ltr">{d.number}</span>
            </p>
            <p className="text-sm">
              {t("date")}: {dateText(d.date)}
            </p>
            {kind !== "receipt" && d.due ? (
              <p className="text-sm">
                {kind === "quote" ? t("validUntil") : t("due")}: {dateText(d.due)}
              </p>
            ) : null}
          </div>
        </header>
        <section className="mt-8">
          <p className="text-xs font-bold uppercase text-muted">{kind === "receipt" ? t("receivedFrom") : t("to")}</p>
          <p className="font-semibold" dir="auto">
            {d.client || "—"}
          </p>
          <p className="whitespace-pre-line text-sm text-muted" dir="auto">
            {d.clientDetails}
          </p>
        </section>
        <table className="mt-8 w-full text-sm" data-testid="doc-table">
          <thead>
            <tr className="border-b-2 border-border">
              <th className="py-2 text-start">{t("itemDescription")}</th>
              <th className="py-2 text-end">{t("qty")}</th>
              <th className="py-2 text-end">{t("price")}</th>
              <th className="py-2 text-end">{t("amount")}</th>
            </tr>
          </thead>
          <tbody>
            {d.lines.map((l, i) => (
              <tr key={i} className="border-b border-border">
                <td className="py-2" dir="auto">
                  {l.description || "—"}
                  {l.discount ? <span className="text-xs text-muted"> ({t("discountShort", { n: l.discount })})</span> : null}
                </td>
                <td className="py-2 text-end tabular-nums">{l.qty}</td>
                <td className="py-2 text-end tabular-nums">{money(l.price)}</td>
                <td className="py-2 text-end tabular-nums">{money(totals.lineTotals[i])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="ms-auto mt-6 grid max-w-xs gap-1 text-sm" data-testid="doc-totals">
          <div className="flex justify-between gap-6">
            <dt>{t("subtotal")}</dt>
            <dd className="tabular-nums">{money(totals.subtotal)}</dd>
          </div>
          {totals.discountAmount ? (
            <div className="flex justify-between gap-6">
              <dt>{t("discountShort", { n: d.discount })}</dt>
              <dd className="tabular-nums">−{money(totals.discountAmount)}</dd>
            </div>
          ) : null}
          {d.taxes.map((x, i) =>
            x.rate ? (
              <div key={i} className="flex justify-between gap-6">
                <dt dir="auto">
                  {x.label} ({x.rate}%)
                </dt>
                <dd className="tabular-nums">{money(totals.taxAmounts[i])}</dd>
              </div>
            ) : null,
          )}
          {totals.shipping ? (
            <div className="flex justify-between gap-6">
              <dt>{t("shipping")}</dt>
              <dd className="tabular-nums">{money(totals.shipping)}</dd>
            </div>
          ) : null}
          <div className="mt-1 flex justify-between gap-6 border-t-2 border-border pt-2 text-base font-bold">
            <dt>{t("total")}</dt>
            <dd className="tabular-nums" data-testid="doc-total">
              {money(totals.total)}
            </dd>
          </div>
          {kind !== "quote" && totals.paid ? (
            <>
              <div className="flex justify-between gap-6">
                <dt>{kind === "receipt" ? t("amountPaid") : t("paid")}</dt>
                <dd className="tabular-nums">{money(totals.paid)}</dd>
              </div>
              <div className="flex justify-between gap-6 font-bold">
                <dt>{t("balance")}</dt>
                <dd className="tabular-nums" data-testid="doc-balance">
                  {money(totals.balance)}
                </dd>
              </div>
            </>
          ) : null}
          {kind === "receipt" && d.method ? (
            <div className="flex justify-between gap-6">
              <dt>{t("method")}</dt>
              <dd dir="auto">{d.method}</dd>
            </div>
          ) : null}
        </dl>
        {d.notes ? (
          <p className="mt-8 whitespace-pre-line border-t border-border pt-4 text-sm" dir="auto">
            {d.notes}
          </p>
        ) : null}
      </article>
    </ToolPanel>
  );
}
