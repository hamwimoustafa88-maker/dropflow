"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Percentages: X% of Y, X is what % of Y, change from X to Y, Y plus/minus X%, and the value before a change.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ToolPanel } from "../ui";
import { percent } from "./calc";
import { NumberField, useFormat } from "./kit";

function Row({ children, result, testId }: { children: React.ReactNode; result: string; testId: string }) {
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4">
      {children}
      <output className="ms-auto text-2xl font-bold tabular-nums" dir="ltr" data-testid={testId}>
        {result}
      </output>
    </div>
  );
}

export default function PercentageCalculator() {
  const t = useTranslations("utilities.percentage-calculator");
  const fmt = useFormat();
  const [a1, setA1] = useState(15), [b1, setB1] = useState(200);
  const [a2, setA2] = useState(30), [b2, setB2] = useState(200);
  const [a3, setA3] = useState(80), [b3, setB3] = useState(100);
  const [a4, setA4] = useState(200), [b4, setB4] = useState(15);
  const [a5, setA5] = useState(115), [b5, setB5] = useState(15);
  const w = "w-28";
  return (
    <ToolPanel>
      <div className="grid gap-3">
        <Row result={fmt(percent.of(a1, b1), 4)} testId="pct-of">
          <NumberField label={t("what")} value={a1} onChange={setA1} suffix="%" className={w} testId="pct-of-a" />
          <NumberField label={t("of")} value={b1} onChange={setB1} className={w} testId="pct-of-b" />
        </Row>
        <Row result={`${fmt(percent.ratio(a2, b2), 4)}%`} testId="pct-ratio">
          <NumberField label={t("value")} value={a2} onChange={setA2} className={w} />
          <NumberField label={t("isWhatPctOf")} value={b2} onChange={setB2} className={w} />
        </Row>
        <Row result={`${fmt(percent.change(a3, b3), 4)}%`} testId="pct-change">
          <NumberField label={t("changeFrom")} value={a3} onChange={setA3} className={w} />
          <NumberField label={t("changeTo")} value={b3} onChange={setB3} className={w} />
        </Row>
        <Row result={fmt(percent.apply(a4, b4), 4)} testId="pct-apply">
          <NumberField label={t("value")} value={a4} onChange={setA4} className={w} />
          <NumberField label={t("plusMinus")} value={b4} onChange={setB4} suffix="%" className={w} hint={t("minusHint")} />
        </Row>
        <Row result={fmt(percent.reverse(a5, b5), 4)} testId="pct-reverse">
          <NumberField label={t("after")} value={a5} onChange={setA5} className={w} />
          <NumberField label={t("changedBy")} value={b5} onChange={setB5} suffix="%" className={w} hint={t("reverseHint")} />
        </Row>
      </div>
    </ToolPanel>
  );
}
