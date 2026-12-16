"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// border-radius for each corner, with separate horizontal and vertical radii for blob shapes; shortest CSS to copy.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { borderRadiusCss } from "./css";
import { Button, CodeOut, Segmented } from "./kit";

type Four = [number, number, number, number];
const CORNERS = ["tl", "tr", "br", "bl"] as const;

export default function BorderRadiusBuilder() {
  const t = useTranslations("utilities.border-radius-builder");
  const [unit, setUnit] = useState<"%" | "px">("%");
  const [h, setH] = useState<Four>([30, 70, 70, 30]);
  const [v, setV] = useState<Four>([30, 30, 70, 70]);
  const [split, setSplit] = useState(true);
  const max = unit === "%" ? 100 : 200;
  const css = borderRadiusCss(h, split ? v : undefined, unit);
  const setAt = (which: "h" | "v", i: number, n: number) => (which === "h" ? setH : setV)((a) => a.map((x, j) => (j === i ? n : x)) as Four);
  const random = () => {
    const r = () => Math.round(20 + Math.random() * 60);
    setUnit("%");
    setSplit(true);
    setH([r(), r(), r(), r()]);
    setV([r(), r(), r(), r()]);
  };

  return (
    <ToolPanel>
      <div className="grid place-items-center rounded-3xl border border-border bg-surface-2 py-10">
        <div className="h-48 w-48" style={{ borderRadius: css, background: "linear-gradient(135deg, var(--violet), var(--mint))" }} data-testid="radius-preview" aria-hidden="true" />
      </div>
      <div className="mt-5 flex flex-wrap items-end gap-4">
        <Segmented
          label={t("unit")}
          value={unit}
          onChange={(u) => {
            setUnit(u);
            setH((a) => a.map((x) => Math.min(x, u === "%" ? 100 : 200)) as Four);
          }}
          options={[
            ["%", "%"],
            ["px", "px"],
          ]}
        />
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} data-testid="radius-split" />
          {t("split")}
        </label>
        <Button onClick={random} testId="radius-random">
          {t("random")}
        </Button>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {CORNERS.map((c, i) => (
          <fieldset key={c} className="rounded-2xl border border-border p-3">
            <legend className="px-1 text-sm font-semibold">{t(`corners.${c}`)}</legend>
            {(split ? (["h", "v"] as const) : (["h"] as const)).map((which) => (
              <label key={which} className="mt-1 flex items-center gap-3 text-sm">
                <span className="w-24 shrink-0">{split ? t(which === "h" ? "horizontal" : "vertical") : t("radius")}</span>
                <input
                  type="range"
                  min={0}
                  max={max}
                  value={(which === "h" ? h : v)[i]}
                  onChange={(e) => setAt(which, i, Number(e.target.value))}
                  className="flex-1 accent-primary"
                  data-testid={`radius-${c}-${which}`}
                />
                <span dir="ltr" className="w-14 text-end tabular-nums">
                  {(which === "h" ? h : v)[i]}
                  {unit}
                </span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="mt-5">
        <CodeOut code={`border-radius: ${css};`} rows={2} testId="radius-css" />
        <div className="mt-2">
          <CopyButton text={`border-radius: ${css};`} />
        </div>
      </div>
    </ToolPanel>
  );
}
