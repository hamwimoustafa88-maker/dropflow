"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Frosted-glass card (backdrop-filter): tint, transparency, blur, saturation, border, corners; previewed over a colourful backdrop.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { parseColor } from "./color";
import { ColorInput } from "./ColorInput";
import { glassCss } from "./css";
import { CodeOut } from "./kit";

function Range({ label, value, min, max, onChange, unit, testId }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; unit: string; testId?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-semibold">
        {label}: <span dir="ltr">{value}{unit}</span>
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="accent-primary" data-testid={testId} />
    </label>
  );
}

export default function GlassBuilder() {
  const t = useTranslations("utilities.glassmorphism-builder");
  const [tint, setTint] = useState("#ffffff");
  const [opacity, setOpacity] = useState(18);
  const [blur, setBlur] = useState(14);
  const [saturate, setSaturate] = useState(160);
  const [border, setBorder] = useState(30);
  const [radius, setRadius] = useState(24);
  const c = parseColor(tint) ?? { r: 255, g: 255, b: 255, a: 1 };
  const css = glassCss({ tint: [c.r, c.g, c.b], opacity: opacity / 100, blur, saturate, borderOpacity: border / 100, radius });
  const style = Object.fromEntries(
    css
      .split("\n")
      .map((l) => l.replace(/;$/, "").split(": "))
      .map(([k, v]) => [k.replace(/^-webkit-/, "Webkit-").replace(/-([a-z])/g, (_, x: string) => x.toUpperCase()), v]),
  );

  return (
    <ToolPanel>
      <div className="relative grid h-64 place-items-center overflow-hidden rounded-3xl border border-border" style={{ background: "linear-gradient(135deg, var(--violet), var(--mint))" }}>
        <div className="absolute start-8 top-8 h-24 w-24 rounded-full bg-primary-strong" aria-hidden="true" />
        <div className="absolute bottom-6 end-10 h-28 w-28 rounded-full bg-accent" aria-hidden="true" />
        <div className="relative w-64 p-6 text-on-primary" style={style} data-testid="glass-preview">
          <p className="text-lg font-bold">{t("sampleTitle")}</p>
          <p className="mt-1 text-sm">{t("sampleText")}</p>
        </div>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <ColorInput label={t("tint")} value={tint} onChange={setTint} testId="glass-tint" />
        <Range label={t("opacity")} value={opacity} min={0} max={100} unit="%" onChange={setOpacity} testId="glass-opacity" />
        <Range label={t("blur")} value={blur} min={0} max={40} unit="px" onChange={setBlur} testId="glass-blur" />
        <Range label={t("saturate")} value={saturate} min={100} max={250} unit="%" onChange={setSaturate} />
        <Range label={t("border")} value={border} min={0} max={100} unit="%" onChange={setBorder} />
        <Range label={t("radius")} value={radius} min={0} max={60} unit="px" onChange={setRadius} />
      </div>
      <div className="mt-5">
        <CodeOut code={css} rows={5} testId="glass-css" />
        <div className="mt-2">
          <CopyButton text={css} />
        </div>
        <p className="mt-2 text-xs text-muted">{t("note")}</p>
      </div>
    </ToolPanel>
  );
}
