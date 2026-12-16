"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Social pictures at each platform's exact size: background (colour, gradient or your picture), title and subtitle
// (Arabic drawn right-to-left by the browser's own shaping), optional logo; saved as PNG. Pictures stay in the page.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { canvasBlob, coverRect, fitFont, isRtl, pageFont } from "./canvas";
import { parseColor, toRgbString } from "./color";
import { ColorInput } from "./ColorInput";
import { linearPoints } from "./css";
import { Button, Segmented, SelectField } from "./kit";
import { SOCIAL_PRESETS } from "./social";

type Bg = "color" | "gradient" | "image";

interface Design {
  preset: string;
  bg: Bg;
  color1: string;
  color2: string;
  angle: number;
  dim: number;
  title: string;
  subtitle: string;
  textColor: string;
  align: "center" | "start";
  logoSize: number;
}

const css = (s: string, fallback: string) => {
  const c = parseColor(s);
  return c ? toRgbString(c) : fallback;
};

export function drawSocial(c: HTMLCanvasElement, d: Design, image: ImageBitmap | null, logo: ImageBitmap | null, font: string) {
  const p = SOCIAL_PRESETS.find((x) => x.id === d.preset) ?? SOCIAL_PRESETS[0];
  const { w, h } = p;
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  // background
  if (d.bg === "image" && image) {
    ctx.drawImage(image, ...coverRect(image.width, image.height, w, h), 0, 0, w, h);
    ctx.fillStyle = `rgb(0 0 0 / ${d.dim}%)`;
    ctx.fillRect(0, 0, w, h);
  } else if (d.bg === "gradient") {
    const g = ctx.createLinearGradient(...linearPoints(d.angle, w, h));
    g.addColorStop(0, css(d.color1, "black"));
    g.addColorStop(1, css(d.color2, "white"));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = css(d.color1, "black");
    ctx.fillRect(0, 0, w, h);
  }
  const pad = Math.round(Math.min(w, h) * 0.08);
  const maxW = w - 2 * pad;
  const rtl = isRtl(d.title || d.subtitle);
  let top = pad;
  if (logo) {
    const lh = Math.round((h * d.logoSize) / 100);
    const lw = Math.round((logo.width / logo.height) * lh);
    const lx = d.align === "center" ? (w - lw) / 2 : rtl ? w - pad - lw : pad;
    ctx.drawImage(logo, lx, pad, lw, lh);
    top = pad + lh + pad / 2;
  }
  const measureAt = (s: string, size: number, weight: number) => {
    ctx.font = `${weight} ${size}px ${font}`;
    return ctx.measureText(s).width;
  };
  const title = d.title.trim() ? fitFont(d.title.trim(), maxW, 3, Math.round(Math.min(h * 0.16, w * 0.09)), 18, (s, z) => measureAt(s, z, 700)) : { size: 0, lines: [] };
  const subSize = Math.max(16, Math.round((title.size || Math.min(h * 0.12, w * 0.07)) * 0.45));
  const sub = d.subtitle.trim() ? fitFont(d.subtitle.trim(), maxW, 3, subSize, 14, (s, z) => measureAt(s, z, 500)) : { size: 0, lines: [] };
  const tl = title.size * 1.2, sl = sub.size * 1.35;
  const block = title.lines.length * tl + (sub.lines.length ? pad / 3 + sub.lines.length * sl : 0);
  let y = Math.max(top, top + (h - pad - top - block) / 2);
  ctx.fillStyle = css(d.textColor, "white");
  ctx.textBaseline = "top";
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = d.align === "center" ? "center" : rtl ? "right" : "left";
  const x = d.align === "center" ? w / 2 : rtl ? w - pad : pad;
  ctx.font = `700 ${title.size}px ${font}`;
  for (const line of title.lines) {
    ctx.fillText(line, x, y);
    y += tl;
  }
  if (sub.lines.length) {
    y += pad / 3;
    ctx.font = `500 ${sub.size}px ${font}`;
    ctx.globalAlpha = 0.88;
    for (const line of sub.lines) {
      ctx.fillText(line, x, y);
      y += sl;
    }
    ctx.globalAlpha = 1;
  }
}

export default function SocialImageMaker() {
  const t = useTranslations("utilities.social-image-maker");
  const [d, setD] = useState<Design>({
    preset: "og",
    bg: "gradient",
    color1: "#4a3fbd",
    color2: "#08765a",
    angle: 135,
    dim: 45,
    title: t("defaultTitle"),
    subtitle: t("defaultSubtitle"),
    textColor: "#ffffff",
    align: "center",
    logoSize: 12,
  });
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [logo, setLogo] = useState<ImageBitmap | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const set = (p: Partial<Design>) => setD((x) => ({ ...x, ...p }));
  const preset = SOCIAL_PRESETS.find((x) => x.id === d.preset)!;

  useEffect(() => {
    let live = true;
    document.fonts.ready.then(() => live && canvas.current && drawSocial(canvas.current, d, image, logo, pageFont()));
    return () => {
      live = false;
    };
  }, [d, image, logo]);

  const pick = (to: (b: ImageBitmap | null) => void) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      to(await createImageBitmap(f));
    } catch {
      to(null);
    }
  };

  return (
    <ToolPanel>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div>
          <canvas ref={canvas} className="h-auto max-h-[28rem] w-full rounded-2xl border border-border object-contain" data-testid="social-canvas" aria-label={d.title} />
          <p className="mt-2 text-xs text-muted" dir="auto" data-testid="social-size">
            {t(`presets.${preset.id}`)} — <span dir="ltr">{preset.w} × {preset.h}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button primary onClick={async () => canvas.current && saveBlob(await canvasBlob(canvas.current), `social-${preset.id}-${preset.w}x${preset.h}.png`)} testId="social-png">
              {t("png")}
            </Button>
          </div>
        </div>
        <div className="grid content-start gap-4">
          <SelectField label={t("size")} value={d.preset} onChange={(v) => set({ preset: v })} options={SOCIAL_PRESETS.map((p) => [p.id, `${t(`presets.${p.id}`)} (${p.w}×${p.h})`] as const)} testId="social-preset" />
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">{t("title")}</span>
            <textarea dir="auto" rows={2} value={d.title} onChange={(e) => set({ title: e.target.value })} className="tool-input" data-testid="social-title" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">{t("subtitle")}</span>
            <textarea dir="auto" rows={2} value={d.subtitle} onChange={(e) => set({ subtitle: e.target.value })} className="tool-input" data-testid="social-subtitle" />
          </label>
          <Segmented
            label={t("align")}
            value={d.align}
            onChange={(v) => set({ align: v })}
            options={[
              ["center", t("center")],
              ["start", t("start")],
            ]}
          />
          <ColorInput label={t("textColor")} value={d.textColor} onChange={(v) => set({ textColor: v })} />
          <Segmented
            label={t("background")}
            value={d.bg}
            onChange={(v) => set({ bg: v })}
            options={[
              ["color", t("bgColor")],
              ["gradient", t("bgGradient")],
              ["image", t("bgImage")],
            ]}
            testId="social-bg"
          />
          {d.bg !== "image" ? <ColorInput label={d.bg === "gradient" ? t("from") : t("bgColor")} value={d.color1} onChange={(v) => set({ color1: v })} testId="social-color1" /> : null}
          {d.bg === "gradient" ? <ColorInput label={t("to")} value={d.color2} onChange={(v) => set({ color2: v })} /> : null}
          {d.bg === "image" ? (
            <>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-semibold">{t("picture")}</span>
                <input type="file" accept="image/*" onChange={pick(setImage)} className="text-sm" data-testid="social-image" />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-semibold">
                  {t("dim")}: <span dir="ltr">{d.dim}%</span>
                </span>
                <input type="range" min={0} max={85} value={d.dim} onChange={(e) => set({ dim: Number(e.target.value) })} className="accent-primary" />
              </label>
            </>
          ) : null}
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">{t("logo")}</span>
            <input type="file" accept="image/*" onChange={pick(setLogo)} className="text-sm" data-testid="social-logo" />
          </label>
          {logo ? (
            <div className="flex items-center gap-3">
              <label className="flex flex-1 flex-col gap-1.5 text-sm">
                <span className="font-semibold">
                  {t("logoSize")}: <span dir="ltr">{d.logoSize}%</span>
                </span>
                <input type="range" min={5} max={30} value={d.logoSize} onChange={(e) => set({ logoSize: Number(e.target.value) })} className="accent-primary" />
              </label>
              <Button onClick={() => setLogo(null)}>{t("removeLogo")}</Button>
            </div>
          ) : null}
        </div>
      </div>
    </ToolPanel>
  );
}
