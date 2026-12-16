"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// WCAG 2.2 contrast of a text colour on a background: ratio, AA / AAA for normal and large text and for UI parts,
// and the nearest colours that pass.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { contrastRatio, parseColor, suggestForeground, toHex, wcag } from "./color";
import { ColorInput } from "./ColorInput";
import { Button, useFormat } from "./kit";

export default function ContrastChecker() {
  const t = useTranslations("utilities.contrast-checker");
  const fmt = useFormat();
  const [fg, setFg] = useState("#767676");
  const [bg, setBg] = useState("#ffffff");
  const f = parseColor(fg), b = parseColor(bg);
  const v = f && b ? wcag(f, b) : null;
  const opaqueBg = b ? { ...b, a: 1 } : null;
  const suggestions =
    f && opaqueBg
      ? ([
          ["aa", 4.5],
          ["aaa", 7],
        ] as const).map(([k, target]) => {
          const s = suggestForeground(f, opaqueBg, target);
          return { k, hex: s ? toHex(s) : null, ratio: s ? contrastRatio(s, opaqueBg) : NaN };
        })
      : [];
  const verdict = (ok: boolean) => (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${ok ? "bg-ok text-on-ok" : "bg-warn-soft text-warn"}`}>{ok ? t("pass") : t("fail")}</span>
  );

  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <ColorInput label={t("text")} value={fg} onChange={setFg} testId="contrast-fg" />
        <Button onClick={() => (setFg(bg), setBg(fg))} testId="contrast-swap">
          {t("swap")}
        </Button>
        <ColorInput label={t("background")} value={bg} onChange={setBg} testId="contrast-bg" />
      </div>
      {!v ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn">
          {t("invalid")}
        </p>
      ) : (
        <>
          <div className="mt-6 rounded-3xl border border-border p-6" style={{ background: bg, color: fg }} data-testid="contrast-preview">
            <p className="text-3xl font-bold">{t("sampleLarge")}</p>
            <p className="mt-2 text-base">{t("sampleNormal")}</p>
          </div>
          <p className="mt-5 text-4xl font-bold tabular-nums" dir="ltr" data-testid="contrast-ratio">
            {fmt(Math.floor(v.ratio * 100) / 100, 2)}:1
          </p>
          <table className="mt-4 w-full text-sm" data-testid="contrast-table">
            <thead>
              <tr className="text-start text-muted">
                <th className="py-1 text-start font-semibold">{t("criterion")}</th>
                <th className="py-1 text-start font-semibold">AA</th>
                <th className="py-1 text-start font-semibold">AAA</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-border">
                <td className="py-2">{t("normalText")}</td>
                <td data-key="aa-normal">{verdict(v.aaNormal)}</td>
                <td data-key="aaa-normal">{verdict(v.aaaNormal)}</td>
              </tr>
              <tr className="border-t border-border">
                <td className="py-2">{t("largeText")}</td>
                <td data-key="aa-large">{verdict(v.aaLarge)}</td>
                <td data-key="aaa-large">{verdict(v.aaaLarge)}</td>
              </tr>
              <tr className="border-t border-border">
                <td className="py-2">{t("ui")}</td>
                <td data-key="ui">{verdict(v.ui)}</td>
                <td>—</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">{t("note")}</p>
          <h2 className="mt-6 text-sm font-bold">{t("suggestions")}</h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {suggestions.map((s) => (
              <li key={s.k} className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-2" data-testid={`contrast-suggest-${s.k}`}>
                {s.hex ? (
                  <>
                    <span className="h-8 w-8 shrink-0 rounded-lg border border-border" style={{ background: s.hex }} aria-hidden="true" />
                    <span className="flex-1 text-sm">
                      <strong>{s.k === "aa" ? "AA" : "AAA"}</strong> <code dir="ltr">{s.hex}</code> ({fmt(Math.floor(s.ratio * 100) / 100)}:1)
                    </span>
                    <button type="button" className="text-sm font-semibold text-primary" onClick={() => setFg(s.hex!)}>
                      {t("use")}
                    </button>
                    <CopyButton text={s.hex} />
                  </>
                ) : (
                  <span className="text-sm text-muted">{t("noSuggestion")}</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </ToolPanel>
  );
}
