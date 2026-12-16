"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Colour harmonies from one base colour (turned in OKLCH so lightness looks even), exported as CSS variables or JSON.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { harmony, paletteCss, paletteJson, parseColor, SHADE_NAMES, toHex, type Harmony } from "./color";
import { ColorInput } from "./ColorInput";
import { CodeOut, Segmented, TextField } from "./kit";

const KINDS: Harmony[] = ["complementary", "analogous", "triadic", "tetradic", "split", "monochromatic", "shades"];

export default function PaletteGenerator() {
  const t = useTranslations("utilities.palette-generator");
  const [base, setBase] = useState("#5b4fd0");
  const [kind, setKind] = useState<Harmony>("analogous");
  const [format, setFormat] = useState<"css" | "json">("css");
  const [prefix, setPrefix] = useState("brand");
  const c = parseColor(base);
  const colors = c ? harmony(c, kind) : [];
  const names = kind === "shades" ? SHADE_NAMES : undefined;
  const code = colors.length ? (format === "css" ? paletteCss(colors, prefix, names) : paletteJson(colors, prefix, names)) : "";

  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-2">
        <ColorInput label={t("base")} value={base} onChange={setBase} testId="palette-base" />
        <TextField label={t("prefix")} value={prefix} onChange={setPrefix} dir="ltr" testId="palette-prefix" />
      </div>
      <div className="mt-4">
        <Segmented label={t("harmony")} value={kind} onChange={setKind} options={KINDS.map((k) => [k, t(`kinds.${k}`)] as const)} testId="palette-kind" />
      </div>
      {!c ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn">
          {t("invalid")}
        </p>
      ) : (
        <>
          <ul className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6" data-testid="palette-swatches">
            {colors.map((col, i) => {
              const hex = toHex(col);
              return (
                <li key={i} className="overflow-hidden rounded-2xl border border-border bg-surface">
                  <div className="h-20" style={{ background: hex }} aria-hidden="true" />
                  <div className="flex items-center justify-between gap-1 px-3 py-2">
                    <code dir="ltr" className="text-xs">
                      {names ? `${names[i]} ` : ""}
                      {hex}
                    </code>
                    <button type="button" className="text-xs font-semibold text-primary" onClick={() => navigator.clipboard?.writeText(hex)} aria-label={t("copyOne", { hex })}>
                      {t("copyShort")}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-6 flex flex-wrap items-end gap-3">
            <Segmented
              label={t("export")}
              value={format}
              onChange={setFormat}
              options={[
                ["css", t("css")],
                ["json", "JSON"],
              ]}
              testId="palette-format"
            />
          </div>
          <div className="mt-3">
            <CodeOut code={code} rows={Math.min(14, colors.length + 2)} testId="palette-code" />
            <div className="mt-2">
              <CopyButton text={code} />
            </div>
          </div>
        </>
      )}
    </ToolPanel>
  );
}
