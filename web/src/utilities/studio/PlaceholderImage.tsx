"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Placeholder pictures of any size with a colour and a label (Arabic is drawn right-to-left by the browser), as PNG or SVG.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { canvasBlob, fitFont, isRtl, pageFont } from "./canvas";
import { ColorInput } from "./ColorInput";
import { placeholderSvg } from "./css";
import { Button, NumberField, TextField } from "./kit";

export function drawPlaceholder(c: HTMLCanvasElement, w: number, h: number, bg: string, fg: string, text: string, font: string) {
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = isRtl(text) ? "rtl" : "ltr";
  const { size, lines } = fitFont(text, w * 0.86, 3, Math.max(10, Math.round(h / 4)), 8, (s, px) => {
    ctx.font = `600 ${px}px ${font}`;
    return ctx.measureText(s).width;
  });
  ctx.font = `600 ${size}px ${font}`;
  const lh = size * 1.25;
  lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * lh));
}

export default function PlaceholderImage() {
  const t = useTranslations("utilities.placeholder-image");
  const [w, setW] = useState(1200);
  const [h, setH] = useState(630);
  const [bg, setBg] = useState("#e4e1d8");
  const [fg, setFg] = useState("#57555f");
  const [text, setText] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const W = Math.max(1, Math.min(6000, Math.round(w) || 1));
  const H = Math.max(1, Math.min(6000, Math.round(h) || 1));
  const label = text.trim() || `${W} × ${H}`;

  useEffect(() => {
    let live = true;
    document.fonts.ready.then(() => live && canvas.current && drawPlaceholder(canvas.current, W, H, bg, fg, label, pageFont()));
    return () => {
      live = false;
    };
  }, [W, H, bg, fg, label]);

  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label={t("width")} value={w} min={1} max={6000} onChange={setW} suffix="px" testId="ph-width" />
        <NumberField label={t("height")} value={h} min={1} max={6000} onChange={setH} suffix="px" testId="ph-height" />
        <ColorInput label={t("background")} value={bg} onChange={setBg} />
        <ColorInput label={t("textColor")} value={fg} onChange={setFg} />
        <div className="sm:col-span-2">
          <TextField label={t("text")} value={text} onChange={setText} dir="auto" placeholder={`${W} × ${H}`} testId="ph-text" />
        </div>
      </div>
      <canvas ref={canvas} className="mt-5 h-auto max-h-96 w-full rounded-2xl border border-border object-contain" data-testid="ph-canvas" aria-label={label} />
      <div className="mt-4 flex flex-wrap gap-3">
        <Button primary onClick={async () => canvas.current && saveBlob(await canvasBlob(canvas.current), `placeholder-${W}x${H}.png`)} testId="ph-png">
          {t("png")}
        </Button>
        <Button onClick={() => saveBlob(new Blob([placeholderSvg(W, H, bg, fg, label, "IBM Plex Sans Arabic, system-ui, sans-serif")], { type: "image/svg+xml" }), `placeholder-${W}x${H}.svg`)} testId="ph-svg">
          {t("svg")}
        </Button>
      </div>
    </ToolPanel>
  );
}
