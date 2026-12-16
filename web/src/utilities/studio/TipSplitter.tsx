"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Tip and bill splitter: tip amount, total, and each person's share (optionally rounded up).
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { tipSplit } from "./calc";
import { NumberField, Results, useFormat } from "./kit";

export default function TipSplitter() {
  const t = useTranslations("utilities.tip-splitter");
  const fmt = useFormat();
  const [bill, setBill] = useState(100);
  const [tip, setTip] = useState(10);
  const [people, setPeople] = useState(4);
  const [round, setRound] = useState(false);
  const r = tipSplit(Math.max(0, bill), Math.max(0, tip), people, round);
  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-3">
        <NumberField label={t("bill")} value={bill} min={0} onChange={setBill} testId="tip-bill" />
        <NumberField label={t("tip")} value={tip} min={0} onChange={setTip} suffix="%" testId="tip-pct" />
        <NumberField label={t("people")} value={people} min={1} step={1} onChange={setPeople} testId="tip-people" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[0, 5, 10, 15, 20].map((x) => (
          <button key={x} type="button" onClick={() => setTip(x)} className="min-h-11 rounded-full border border-border px-3 text-sm hover:border-primary">{x}%</button>
        ))}
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={round} onChange={(e) => setRound(e.target.checked)} />
          {t("round")}
        </label>
      </div>
      <Results rows={[[t("each"), fmt(r.each), "each"], [t("tipAmount"), fmt(r.tip), "tip"], [t("total"), fmt(r.total), "total"], ...(round ? [[t("collected"), fmt(r.collected), "collected"]] : [])]} />
    </ToolPanel>
  );
}
