"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Small controls shared by the studio utilities (design, social, media, business, calculators, time). They add to ../ui.tsx:
// numbers typed left-to-right inside right-to-left pages, choice buttons, and a result list. Tokens only (globals.css).
import { useLocale } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Field } from "../ui";

/** Locale for numbers: Arabic text with Western digits (what people type in the inputs), English as is. */
export function numberLocale(locale: string) {
  return locale === "ar" ? "ar-u-nu-latn" : "en";
}

/** Formats a number for display in the page's language (Western digits in Arabic too). */
export function useFormat() {
  const locale = numberLocale(useLocale());
  return (n: number, digits = 2, opts: Intl.NumberFormatOptions = {}) =>
    Number.isFinite(n) ? new Intl.NumberFormat(locale, { maximumFractionDigits: digits, ...opts }).format(n) : "—";
}

/** A labelled number input. The text is kept while typing ("1." or "") and the parsed number is reported. */
export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = "any",
  hint,
  testId,
  suffix,
  className = "",
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number | "any";
  hint?: string;
  testId?: string;
  suffix?: string;
  className?: string;
}) {
  // The text is kept while typing ("1." or ""); a value set from outside (reset, preset) replaces it (state derived in render).
  const [state, setState] = useState({ text: String(value), value });
  if (state.value !== value && !(Number.isNaN(state.value) && Number.isNaN(value))) setState({ text: String(value), value });
  const text = state.value === value ? state.text : String(value);
  return (
    <Field label={label} hint={hint}>
      <span className="flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          dir="ltr"
          min={min}
          max={max}
          step={step}
          value={text}
          onChange={(e) => {
            const n = e.target.value.trim() === "" ? NaN : Number(e.target.value);
            setState({ text: e.target.value, value: Number.isFinite(n) ? n : value });
            if (Number.isFinite(n)) onChange(n);
          }}
          className={`tool-input w-full min-w-0 ${className}`}
          data-testid={testId}
        />
        {suffix ? <span className="shrink-0 text-sm text-muted">{suffix}</span> : null}
      </span>
    </Field>
  );
}

/** A labelled select from [value, label] pairs. */
export function SelectField<T extends string>({
  label,
  value,
  onChange,
  options,
  testId,
  hint,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string])[];
  testId?: string;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="tool-input" data-testid={testId}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** A labelled text input. */
export function TextField({
  label,
  value,
  onChange,
  testId,
  dir,
  placeholder,
  hint,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  testId?: string;
  dir?: "ltr" | "rtl" | "auto";
  placeholder?: string;
  hint?: string;
  type?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <input type={type} dir={dir} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="tool-input" data-testid={testId} />
    </Field>
  );
}

/** Choice buttons (a radio group that looks like segments). */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  testId,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string])[];
  testId?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-1.5 text-sm" data-testid={testId}>
      <span className="font-semibold">{label}</span>
      <span className="flex flex-wrap gap-1.5">
        {options.map(([v, l]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            data-value={v}
            className={`min-h-11 rounded-full border px-3.5 text-sm font-semibold transition-colors ${
              value === v ? "border-primary bg-primary-soft text-primary" : "border-border hover:border-primary"
            }`}
          >
            {l}
          </button>
        ))}
      </span>
    </div>
  );
}

/** Results as a list of label / value rows; `data-key` lets tests read one value. */
export function Results({ rows, testId = "utility-results" }: { rows: readonly (readonly ReactNode[])[]; testId?: string }) {
  return (
    <dl className="mt-5 grid gap-2 sm:grid-cols-2" data-testid={testId} aria-live="polite">
      {rows.map(([label, value, key]) => (
        <div key={String(label)} className="rounded-2xl border border-border bg-surface px-4 py-3">
          <dt className="text-xs font-semibold text-muted">{label}</dt>
          <dd className="mt-0.5 text-xl font-bold tabular-nums" dir="auto" data-key={typeof key === "string" ? key : undefined}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A plain secondary button. */
export function Button({ children, onClick, testId, disabled, primary }: { children: ReactNode; onClick: () => void; testId?: string; disabled?: boolean; primary?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      className={
        primary
          ? "btn-primary inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold disabled:opacity-50"
          : "inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
      }
    >
      {children}
    </button>
  );
}

/** A read-only code block with its copy button. */
export function CodeOut({ code, testId, rows = 4 }: { code: string; testId?: string; rows?: number }) {
  return <textarea readOnly dir="ltr" value={code} rows={rows} className="tool-input w-full font-mono text-sm" data-testid={testId} />;
}

/** Keeps a value in localStorage (drafts, lists of clocks). Reads after mount so the static HTML stays the same. */
export function useStored<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void, () => void] {
  const [value, setValue] = useState<T>(initial);
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const saved = JSON.parse(raw);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved value exists only in the browser, after hydration
        setValue(typeof initial === "object" && initial !== null && !Array.isArray(initial) ? ({ ...initial, ...saved } as T) : (saved as T));
      }
    } catch {
      /* storage blocked or bad JSON: start fresh */
    }
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or blocked */
    }
  }, [key, value]);
  const clear = () => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    setValue(initial);
  };
  return [value, setValue, clear];
}
