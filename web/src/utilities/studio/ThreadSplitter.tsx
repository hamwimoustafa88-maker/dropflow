"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Long text -> numbered posts that fit X (280), Threads (500) or any limit, breaking at sentence ends or between words.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { NumberField, Segmented, useFormat } from "./kit";
import { countChars, splitThread } from "./social";

export default function ThreadSplitter() {
  const t = useTranslations("utilities.thread-splitter");
  const fmt = useFormat();
  const [text, setText] = useState("");
  const [preset, setPreset] = useState<"280" | "500" | "custom">("280");
  const [custom, setCustom] = useState(1000);
  const [numbering, setNumbering] = useState(true);
  const [numberFirst, setNumberFirst] = useState(false);
  const [arabicDigits, setArabicDigits] = useState(false);
  const limit = preset === "custom" ? Math.max(20, Math.round(custom) || 20) : Number(preset);
  const posts = splitThread(text, { limit, numbering, numberFirst, arabicDigits });

  return (
    <ToolPanel>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-semibold">{t("input")}</span>
        <textarea dir="auto" rows={8} value={text} onChange={(e) => setText(e.target.value)} className="tool-input w-full" data-testid="thread-input" />
        <span className="text-xs text-muted">{t("count", { n: fmt(countChars(text), 0) })}</span>
      </label>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <Segmented
          label={t("limit")}
          value={preset}
          onChange={setPreset}
          options={[
            ["280", t("x")],
            ["500", t("threads")],
            ["custom", t("custom")],
          ]}
          testId="thread-limit"
        />
        {preset === "custom" ? <NumberField label={t("characters")} value={custom} min={20} onChange={setCustom} className="w-28" testId="thread-custom" /> : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={numbering} onChange={(e) => setNumbering(e.target.checked)} data-testid="thread-numbering" />
          {t("numbering")}
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={numberFirst} disabled={!numbering} onChange={(e) => setNumberFirst(e.target.checked)} />
          {t("numberFirst")}
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={arabicDigits} disabled={!numbering} onChange={(e) => setArabicDigits(e.target.checked)} data-testid="thread-arabic-digits" />
          {t("arabicDigits")}
        </label>
      </div>
      {posts.length ? (
        <>
          <p className="mt-5 text-sm font-semibold" data-testid="thread-total">
            {t("total", { n: posts.length })}
          </p>
          <ol className="mt-2 grid gap-3" data-testid="thread-posts">
            {posts.map((p, i) => (
              <li key={i} className="rounded-2xl border border-border bg-surface p-4">
                <p dir="auto" className="whitespace-pre-wrap" data-testid="thread-post">
                  {p}
                </p>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-xs text-muted tabular-nums">
                    {fmt(countChars(p), 0)} / {fmt(limit, 0)}
                  </span>
                  <CopyButton text={p} />
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-3">
            <CopyButton text={posts.join("\n\n")} label={t("copyAll")} />
          </div>
        </>
      ) : null}
    </ToolPanel>
  );
}
