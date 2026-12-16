"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Modular type scale: a base size times a ratio, step by step; preview in Arabic or English, CSS variables to copy.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { SCALE_RATIOS, typeScale, typeScaleCss } from "./css";
import { CodeOut, NumberField, SelectField, TextField } from "./kit";

export default function TypeScale() {
  const t = useTranslations("utilities.type-scale-generator");
  const [base, setBase] = useState(16);
  const [ratio, setRatio] = useState("1.25");
  const [sample, setSample] = useState(t("sample"));
  const r = Number(ratio);
  const steps = base > 0 && r > 1 ? typeScale(base, r) : [];
  const css = steps.length ? typeScaleCss(base, r) : "";

  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-3">
        <NumberField label={t("base")} value={base} min={8} max={40} onChange={setBase} suffix="px" testId="scale-base" />
        <SelectField label={t("ratio")} value={ratio} onChange={setRatio} options={SCALE_RATIOS.map(([k, v]) => [String(v), `${v} — ${t(`ratios.${k}`)}`] as const)} testId="scale-ratio" />
        <TextField label={t("sampleLabel")} value={sample} onChange={setSample} dir="auto" />
      </div>
      <ol className="mt-6 grid gap-3" data-testid="scale-list">
        {[...steps].reverse().map((s) => (
          <li key={s.name} className="flex items-baseline gap-4 overflow-hidden border-b border-border pb-2">
            <span className="w-28 shrink-0 text-xs text-muted" dir="ltr">
              {s.name} · {s.px}px · {s.rem}rem
            </span>
            <span className="truncate font-semibold" style={{ fontSize: `${s.px}px`, lineHeight: 1.2 }} dir="auto">
              {sample}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-5">
        <CodeOut code={css} rows={11} testId="scale-css" />
        <div className="mt-2">
          <CopyButton text={css} />
        </div>
      </div>
    </ToolPanel>
  );
}
