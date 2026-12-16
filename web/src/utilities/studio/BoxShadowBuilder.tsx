"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// CSS box-shadow with several layers: offsets, blur, spread, colour and opacity, inset; live preview and CSS to copy.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { parseColor } from "./color";
import { ColorInput } from "./ColorInput";
import { boxShadowCss, type ShadowLayer } from "./css";
import { Button, CodeOut, NumberField } from "./kit";

interface Layer extends Omit<ShadowLayer, "color"> {
  hex: string;
  opacity: number;
}

const toCss = (l: Layer): ShadowLayer => {
  const c = parseColor(l.hex) ?? { r: 0, g: 0, b: 0, a: 1 };
  return { ...l, color: `rgb(${Math.round(c.r)} ${Math.round(c.g)} ${Math.round(c.b)} / ${l.opacity}%)` };
};

export default function BoxShadowBuilder() {
  const t = useTranslations("utilities.box-shadow-builder");
  const [layers, setLayers] = useState<Layer[]>([
    { x: 0, y: 10, blur: 30, spread: -12, hex: "#15141c", opacity: 25, inset: false },
    { x: 0, y: 2, blur: 6, spread: 0, hex: "#15141c", opacity: 12, inset: false },
  ]);
  const css = boxShadowCss(layers.map(toCss));
  const set = (i: number, p: Partial<Layer>) => setLayers((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));

  return (
    <ToolPanel>
      <div className="grid place-items-center rounded-3xl border border-border bg-surface-2 py-14">
        <div className="h-36 w-56 rounded-3xl bg-surface" style={{ boxShadow: css }} data-testid="shadow-preview" aria-hidden="true" />
      </div>
      <ol className="mt-5 grid gap-4">
        {layers.map((l, i) => (
          <li key={i} className="rounded-3xl border border-border p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">{t("layer", { n: i + 1 })}</h2>
              <Button onClick={() => setLayers((s) => s.filter((_, j) => j !== i))} disabled={layers.length <= 1}>
                {t("remove")}
              </Button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <NumberField label={t("x")} value={l.x} onChange={(n) => set(i, { x: n })} suffix="px" testId={`shadow-x-${i}`} />
              <NumberField label={t("y")} value={l.y} onChange={(n) => set(i, { y: n })} suffix="px" testId={`shadow-y-${i}`} />
              <NumberField label={t("blur")} value={l.blur} min={0} onChange={(n) => set(i, { blur: Math.max(0, n) })} suffix="px" />
              <NumberField label={t("spread")} value={l.spread} onChange={(n) => set(i, { spread: n })} suffix="px" />
            </div>
            <div className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_9rem_auto]">
              <ColorInput label={t("color")} value={l.hex} onChange={(v) => set(i, { hex: v })} />
              <NumberField label={t("opacity")} value={l.opacity} min={0} max={100} onChange={(n) => set(i, { opacity: Math.min(100, Math.max(0, n)) })} suffix="%" />
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={l.inset} onChange={(e) => set(i, { inset: e.target.checked })} />
                {t("inset")}
              </label>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-3">
        <Button onClick={() => setLayers((s) => [...s, { x: 0, y: 4, blur: 12, spread: 0, hex: "#000000", opacity: 15, inset: false }])} disabled={layers.length >= 6} testId="shadow-add">
          {t("add")}
        </Button>
      </div>
      <div className="mt-5">
        <CodeOut code={`box-shadow: ${css};`} rows={Math.min(8, layers.length + 1)} testId="shadow-css" />
        <div className="mt-2">
          <CopyButton text={`box-shadow: ${css};`} />
        </div>
      </div>
    </ToolPanel>
  );
}
