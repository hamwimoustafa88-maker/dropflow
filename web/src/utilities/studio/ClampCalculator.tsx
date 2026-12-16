"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Fluid sizes with CSS clamp(): a size that grows from one screen width to another, and stays fixed outside them.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { fluidClamp } from "./css";
import { CodeOut, NumberField, TextField, useFormat } from "./kit";

export default function ClampCalculator() {
  const t = useTranslations("utilities.clamp-calculator");
  const fmt = useFormat();
  const [minSize, setMinSize] = useState(16);
  const [maxSize, setMaxSize] = useState(24);
  const [minVw, setMinVw] = useState(360);
  const [maxVw, setMaxVw] = useState(1280);
  const [root, setRoot] = useState(16);
  const [prop, setProp] = useState("font-size");
  const ok = maxVw > minVw && root > 0;
  const c = ok ? fluidClamp(minSize, maxSize, minVw, maxVw, root) : null;
  const line = c ? `${prop || "font-size"}: ${c.css};` : "";

  return (
    <ToolPanel>
      <div className="grid gap-4 sm:grid-cols-3">
        <NumberField label={t("minSize")} value={minSize} onChange={setMinSize} suffix="px" testId="clamp-min" />
        <NumberField label={t("maxSize")} value={maxSize} onChange={setMaxSize} suffix="px" testId="clamp-max" />
        <TextField label={t("property")} value={prop} onChange={setProp} dir="ltr" />
        <NumberField label={t("minVw")} value={minVw} onChange={setMinVw} suffix="px" testId="clamp-minvw" />
        <NumberField label={t("maxVw")} value={maxVw} onChange={setMaxVw} suffix="px" testId="clamp-maxvw" />
        <NumberField label={t("root")} value={root} onChange={setRoot} suffix="px" />
      </div>
      {!c ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn">
          {t("invalid")}
        </p>
      ) : (
        <>
          <div className="mt-5">
            <CodeOut code={line} rows={2} testId="clamp-css" />
            <div className="mt-2">
              <CopyButton text={line} />
            </div>
          </div>
          <table className="mt-5 w-full text-sm">
            <caption className="text-start text-sm font-semibold">{t("check")}</caption>
            <thead>
              <tr className="text-muted">
                <th className="py-1 text-start font-semibold">{t("screen")}</th>
                <th className="py-1 text-start font-semibold">{t("size")}</th>
              </tr>
            </thead>
            <tbody>
              {[320, minVw, (minVw + maxVw) / 2, maxVw, 1920].map((vw, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="py-1.5 tabular-nums" dir="ltr">
                    {fmt(vw, 0)}px
                  </td>
                  <td className="tabular-nums" dir="ltr">
                    {fmt(c.at(vw), 2)}px
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </ToolPanel>
  );
}
