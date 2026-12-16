"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Words and phrases -> clean hashtags (Arabic joined with "_", diacritics and tatweel removed), without duplicates.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { NumberField, Segmented } from "./kit";
import { formatHashtags, type HashtagOptions } from "./social";

export default function HashtagFormatter() {
  const t = useTranslations("utilities.hashtag-formatter");
  const [input, setInput] = useState("");
  const [style, setStyle] = useState<HashtagOptions["style"]>("camel");
  const [separator, setSeparator] = useState<HashtagOptions["separator"]>("space");
  const [removeTashkeel, setRemoveTashkeel] = useState(true);
  const [max, setMax] = useState(30);
  const r = formatHashtags(input, { style, separator, removeTashkeel, max: Math.max(1, Math.round(max) || 1) });

  return (
    <ToolPanel>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-semibold">{t("input")}</span>
        <textarea dir="auto" rows={6} value={input} onChange={(e) => setInput(e.target.value)} placeholder={t("placeholder")} className="tool-input w-full" data-testid="hashtag-input" />
      </label>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <Segmented
          label={t("style")}
          value={style}
          onChange={setStyle}
          options={[
            ["camel", "#SummerSale"],
            ["lower", "#summersale"],
            ["underscore", "#summer_sale"],
          ]}
          testId="hashtag-style"
        />
        <Segmented
          label={t("separator")}
          value={separator}
          onChange={setSeparator}
          options={[
            ["space", t("space")],
            ["newline", t("newline")],
          ]}
        />
        <NumberField label={t("max")} value={max} min={1} max={100} onChange={setMax} className="w-24" hint={t("maxHint")} />
      </div>
      <label className="mt-3 flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={removeTashkeel} onChange={(e) => setRemoveTashkeel(e.target.checked)} />
        {t("tashkeel")}
      </label>
      <textarea readOnly dir="auto" rows={4} value={r.text} className="tool-input mt-4 w-full" data-testid="hashtag-output" aria-label={t("output")} />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <CopyButton text={r.text} />
        <span className="text-xs text-muted" data-testid="hashtag-count">
          {t("count", { n: r.tags.length })}
          {r.dropped ? ` · ${t("dropped", { n: r.dropped })}` : ""}
        </span>
      </div>
    </ToolPanel>
  );
}
