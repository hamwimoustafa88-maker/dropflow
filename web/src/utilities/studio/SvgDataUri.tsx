"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// SVG -> data URI for CSS (percent-encoded, usually smaller than base64) or base64, with the background-image line.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { looksLikeSvg, svgToBase64Uri, svgToDataUri } from "./css";
import { CodeOut, Segmented, useFormat } from "./kit";

const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#5b4fd0" stroke-width="2">
  <circle cx="12" cy="12" r="9"/>
  <path d="M8 12l3 3 5-6"/>
</svg>`;

export default function SvgDataUri() {
  const t = useTranslations("utilities.svg-data-uri");
  const fmt = useFormat();
  const [svg, setSvg] = useState(SAMPLE);
  const [mode, setMode] = useState<"utf8" | "base64">("utf8");
  const ok = looksLikeSvg(svg);
  const uri = ok ? (mode === "utf8" ? svgToDataUri(svg) : svgToBase64Uri(svg)) : "";
  const css = uri ? `background-image: url("${uri}");` : "";

  return (
    <ToolPanel>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-semibold">{t("input")}</span>
        <textarea dir="ltr" value={svg} onChange={(e) => setSvg(e.target.value)} rows={8} spellCheck={false} className="tool-input w-full font-mono text-sm" data-testid="svg-input" />
      </label>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-semibold">{t("file")}</span>
          <input
            type="file"
            accept=".svg,image/svg+xml"
            className="text-sm"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setSvg(await f.text());
            }}
          />
        </label>
        <Segmented
          label={t("encoding")}
          value={mode}
          onChange={setMode}
          options={[
            ["utf8", t("utf8")],
            ["base64", "Base64"],
          ]}
          testId="svg-mode"
        />
      </div>
      {!ok ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-warn">
          {t("invalid")}
        </p>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-[8rem_1fr]">
          <div className="grid h-32 place-items-center rounded-2xl border border-border bg-surface" style={{ backgroundImage: `url("${uri}")`, backgroundSize: "contain", backgroundRepeat: "no-repeat", backgroundPosition: "center" }} data-testid="svg-preview" aria-hidden="true" />
          <div>
            <p className="text-xs text-muted" data-testid="svg-sizes">
              {t("sizes", { svg: fmt(new TextEncoder().encode(svg).length, 0), uri: fmt(uri.length, 0) })}
            </p>
            <h2 className="mt-2 text-sm font-semibold">{t("uri")}</h2>
            <CodeOut code={uri} rows={4} testId="svg-uri" />
            <div className="mt-1">
              <CopyButton text={uri} />
            </div>
            <h2 className="mt-3 text-sm font-semibold">{t("css")}</h2>
            <CodeOut code={css} rows={3} testId="svg-css" />
            <div className="mt-1">
              <CopyButton text={css} />
            </div>
          </div>
        </div>
      )}
    </ToolPanel>
  );
}
