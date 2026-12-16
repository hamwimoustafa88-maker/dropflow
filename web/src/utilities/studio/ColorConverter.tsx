"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Type or pick a colour; see it as HEX, RGB, HSL, HWB and OKLCH, with its CSS name (or the nearest one).
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CopyButton, Field, ToolPanel } from "../ui";
import { allFormats, exactName, nearestName, parseColor, toHex } from "./color";

export default function ColorConverter() {
  const t = useTranslations("utilities.color-converter");
  const [text, setText] = useState("#5b4fd0");
  const color = useMemo(() => parseColor(text), [text]);
  const formats = color ? allFormats(color) : null;
  const name = color ? exactName(color) : null;
  const near = color && !name ? nearestName(color) : null;

  return (
    <ToolPanel>
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t("input")} hint={t("inputHint")}>
          <input dir="ltr" value={text} onChange={(e) => setText(e.target.value)} className="tool-input w-72 font-mono" data-testid="color-input" spellCheck={false} />
        </Field>
        <Field label={t("pick")}>
          <input type="color" value={color ? toHex({ ...color, a: 1 }) : "#000000"} onChange={(e) => setText(e.target.value)} className="h-11 w-16 cursor-pointer rounded-xl border border-border bg-surface" data-testid="color-picker" />
        </Field>
      </div>
      {!color ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn" data-testid="color-error">
          {t("invalid")}
        </p>
      ) : (
        <div className="mt-6 grid gap-6 md:grid-cols-[12rem_1fr]">
          <div className="h-40 rounded-3xl border border-border" style={{ background: formats!.rgb }} data-testid="color-swatch" aria-hidden="true" />
          <div className="grid gap-2">
            {(["hex", "rgb", "hsl", "hwb", "oklch"] as const).map((k) => (
              <div key={k} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-2">
                <span className="w-14 text-xs font-bold uppercase text-muted">{k}</span>
                <code dir="ltr" className="flex-1 font-mono text-sm" data-testid={`color-out-${k}`}>
                  {formats![k]}
                </code>
                <CopyButton text={formats![k]} />
              </div>
            ))}
            <p className="text-sm" data-testid="color-name">
              {name ? t("named", { name }) : near ? t("nearest", { name: near.name }) : null}
            </p>
          </div>
        </div>
      )}
    </ToolPanel>
  );
}
