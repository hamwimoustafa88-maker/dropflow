"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Small shared pieces for every utility page, so they look and behave alike (tokens from globals.css, ar/en, RTL).
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

/** The tool's working area: one card. */
export function ToolPanel({ children }: { children: ReactNode }) {
  return <section className="glass rounded-4xl p-5 sm:p-7" data-testid="utility-panel">{children}</section>;
}

/** A labelled control; the label is visible (not only a placeholder). */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-semibold">{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

/** Copies text with the Clipboard API; says "Copied" for two seconds. */
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const t = useTranslations("utilities.common");
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      disabled={!text}
      className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          /* the browser refused (permissions): the text stays selectable */
        }
      }}
      data-testid="utility-copy"
    >
      <span aria-live="polite">{done ? t("copied") : (label ?? t("copy"))}</span>
    </button>
  );
}

/** Offers a Blob as a download made in the page (no network). */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
