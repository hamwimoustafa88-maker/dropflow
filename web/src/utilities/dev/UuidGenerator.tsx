"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// UUID v4 (random) and v7 (time-ordered, RFC 9562) made with the browser's own random source. Nothing leaves the page.
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { CopyButton, Field, ToolPanel } from "../ui";

export function uuidV7(now = Date.now(), random: Uint8Array = crypto.getRandomValues(new Uint8Array(10))): string {
  const b = new Uint8Array(16);
  let ms = now;
  for (let i = 5; i >= 0; i--) {
    b[i] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  b.set(random, 6);
  b[6] = 0x70 | (b[6] & 0x0f); // version 7
  b[8] = 0x80 | (b[8] & 0x3f); // RFC 9562 variant
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export default function UuidGenerator() {
  const t = useTranslations("utilities.uuid-generator");
  const [version, setVersion] = useState<"4" | "7">("4");
  const [count, setCount] = useState(5);
  const [upper, setUpper] = useState(false);
  const make = useCallback(
    () => Array.from({ length: count }, () => (version === "4" ? crypto.randomUUID() : uuidV7())).map((u) => (upper ? u.toUpperCase() : u)),
    [count, version, upper],
  );
  const [list, setList] = useState<string[]>([]);
  const text = list.join("\n");

  return (
    <ToolPanel>
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t("version")}>
          <select value={version} onChange={(e) => setVersion(e.target.value as "4" | "7")} className="tool-input" data-testid="uuid-version">
            <option value="4">{t("v4")}</option>
            <option value="7">{t("v7")}</option>
          </select>
        </Field>
        <Field label={t("count")}>
          <input type="number" min={1} max={1000} value={count} onChange={(e) => setCount(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))} className="tool-input w-28" data-testid="uuid-count" />
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} />
          {t("upper")}
        </label>
        <button type="button" className="btn-primary min-h-11 rounded-full px-5 font-semibold" onClick={() => setList(make())} data-testid="uuid-generate">
          {t("generate")}
        </button>
      </div>
      <textarea readOnly dir="ltr" value={text} rows={Math.min(12, Math.max(4, list.length))} className="tool-input mt-4 w-full font-mono text-sm" data-testid="uuid-output" />
      <div className="mt-2">
        <CopyButton text={text} />
      </div>
    </ToolPanel>
  );
}
