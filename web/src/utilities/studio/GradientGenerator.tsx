"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Linear, radial and conic gradients: live preview, CSS to copy, and a PNG drawn on a canvas at the size you choose.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, saveBlob, ToolPanel } from "../ui";
import { canvasBlob } from "./canvas";
import { parseColor, toRgbString } from "./color";
import { ColorInput } from "./ColorInput";
import { gradientCss, linearPoints, type GradientKind, type GradientStop } from "./css";
import { Button, CodeOut, NumberField, Segmented } from "./kit";

/** Draws the same gradient as the CSS on a canvas. */
export function drawGradient(ctx: CanvasRenderingContext2D, w: number, h: number, kind: GradientKind, angle: number, stops: GradientStop[], shape: "circle" | "ellipse") {
  let g: CanvasGradient;
  if (kind === "linear") g = ctx.createLinearGradient(...linearPoints(angle, w, h));
  else if (kind === "conic") g = ctx.createConicGradient(((angle - 90) * Math.PI) / 180, w / 2, h / 2);
  else {
    // CSS default size: farthest-corner. An ellipse keeps the box's proportions: draw a circle and stretch it.
    const r = shape === "circle" ? Math.hypot(w / 2, h / 2) : Math.SQRT2 * (w / 2);
    g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r);
    if (shape === "ellipse") {
      ctx.save();
      ctx.translate(0, h / 2);
      ctx.scale(1, h / w);
      ctx.translate(0, -w / 2);
      for (const s of [...stops].sort((a, b) => a.at - b.at)) g.addColorStop(Math.min(1, Math.max(0, s.at / 100)), toRgbString(parseColor(s.color)!));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
      ctx.restore();
      return;
    }
  }
  for (const s of [...stops].sort((a, b) => a.at - b.at)) g.addColorStop(Math.min(1, Math.max(0, s.at / 100)), toRgbString(parseColor(s.color)!));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export default function GradientGenerator() {
  const t = useTranslations("utilities.gradient-generator");
  const [kind, setKind] = useState<GradientKind>("linear");
  const [angle, setAngle] = useState(135);
  const [shape, setShape] = useState<"circle" | "ellipse">("circle");
  const [stops, setStops] = useState<GradientStop[]>([
    { color: "#7a6ee6", at: 0 },
    { color: "#18b088", at: 100 },
  ]);
  const [w, setW] = useState(1920);
  const [h, setH] = useState(1080);
  const valid = stops.every((s) => parseColor(s.color));
  const css = valid ? gradientCss(kind, angle, stops, shape) : "";
  const set = (i: number, p: Partial<GradientStop>) => setStops((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const exportPng = async () => {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.min(8000, Math.round(w)));
    c.height = Math.max(1, Math.min(8000, Math.round(h)));
    drawGradient(c.getContext("2d")!, c.width, c.height, kind, angle, stops, shape);
    saveBlob(await canvasBlob(c), `gradient-${c.width}x${c.height}.png`);
  };

  return (
    <ToolPanel>
      <div className="h-56 rounded-3xl border border-border" style={{ background: css || undefined }} data-testid="gradient-preview" aria-hidden="true" />
      <div className="mt-5 flex flex-wrap items-end gap-4">
        <Segmented
          label={t("kind")}
          value={kind}
          onChange={setKind}
          options={[
            ["linear", t("linear")],
            ["radial", t("radial")],
            ["conic", t("conic")],
          ]}
          testId="gradient-kind"
        />
        {kind === "radial" ? (
          <Segmented
            label={t("shape")}
            value={shape}
            onChange={setShape}
            options={[
              ["circle", t("circle")],
              ["ellipse", t("ellipse")],
            ]}
          />
        ) : (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">
              {t("angle")}: <span dir="ltr">{angle}°</span>
            </span>
            <input type="range" min={0} max={360} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="w-56 accent-primary" data-testid="gradient-angle" />
          </label>
        )}
      </div>
      <fieldset className="mt-5">
        <legend className="text-sm font-semibold">{t("stops")}</legend>
        <ul className="mt-2 grid gap-2">
          {stops.map((s, i) => (
            <li key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_8rem_auto]">
              <ColorInput label={t("color", { n: i + 1 })} value={s.color} onChange={(v) => set(i, { color: v })} testId={`gradient-stop-${i}`} />
              <NumberField label={t("position")} value={s.at} min={0} max={100} onChange={(n) => set(i, { at: n })} suffix="%" />
              <Button onClick={() => setStops((x) => x.filter((_, j) => j !== i))} disabled={stops.length <= 2}>
                {t("remove")}
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-2">
          <Button onClick={() => setStops((x) => [...x, { color: "#ffffff", at: 50 }])} disabled={stops.length >= 8} testId="gradient-add">
            {t("add")}
          </Button>
        </div>
      </fieldset>
      <div className="mt-5">
        <CodeOut code={css ? `background: ${css};` : ""} rows={3} testId="gradient-css" />
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <CopyButton text={css ? `background: ${css};` : ""} />
          <NumberField label={t("width")} value={w} min={1} max={8000} onChange={setW} className="w-28" />
          <NumberField label={t("height")} value={h} min={1} max={8000} onChange={setH} className="w-28" />
          <Button primary onClick={exportPng} disabled={!valid} testId="gradient-png">
            {t("png")}
          </Button>
        </div>
      </div>
    </ToolPanel>
  );
}
