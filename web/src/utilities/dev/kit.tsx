"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Small controls shared by the developer, text and security utilities (on top of ../ui). Labels are always visible;
// code fields are left-to-right, free text follows its own direction (dir="auto").
import { useSyncExternalStore, type ReactNode } from "react";
import { Field } from "../ui";

export function TextBox(props: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  rows?: number;
  testid: string;
  code?: boolean;
  placeholder?: string;
  hint?: string;
}) {
  const { label, value, onChange, rows = 8, testid, code, placeholder, hint } = props;
  return (
    <Field label={label} hint={hint}>
      <textarea
        value={value}
        readOnly={!onChange}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        rows={rows}
        dir={code ? "ltr" : "auto"}
        spellCheck={false}
        placeholder={placeholder}
        className={`tool-input w-full ${code ? "font-mono text-sm" : ""}`}
        data-testid={testid}
      />
    </Field>
  );
}

export function LineInput(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  testid: string;
  code?: boolean;
  type?: string;
  hint?: string;
  className?: string;
}) {
  const { label, value, onChange, testid, code, type = "text", hint, className } = props;
  return (
    <Field label={label} hint={hint}>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        dir={code ? "ltr" : "auto"}
        spellCheck={false}
        autoComplete="off"
        className={`tool-input ${code ? "font-mono text-sm" : ""} ${className ?? ""}`}
        data-testid={testid}
      />
    </Field>
  );
}

export function NumberInput(props: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; testid: string; step?: number }) {
  const { label, value, onChange, min, max, testid, step = 1 } = props;
  return (
    <Field label={label}>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          onChange(Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);
        }}
        className="tool-input w-28"
        data-testid={testid}
      />
    </Field>
  );
}

export function Choice<T extends string>(props: { label: string; value: T; onChange: (v: T) => void; options: readonly { value: T; label: string }[]; testid: string }) {
  const { label, value, onChange, options, testid } = props;
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="tool-input" data-testid={testid}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Check({ label, checked, onChange, testid }: { label: string; checked: boolean; onChange: (v: boolean) => void; testid?: string }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testid} />
      {label}
    </label>
  );
}

export function Action({ children, onClick, testid, disabled }: { children: ReactNode; onClick: () => void; testid: string; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} className="btn-primary min-h-11 rounded-full px-5 font-semibold disabled:opacity-50" onClick={onClick} data-testid={testid}>
      {children}
    </button>
  );
}

export function SecondaryAction({ children, onClick, testid, disabled }: { children: ReactNode; onClick: () => void; testid: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
      onClick={onClick}
      data-testid={testid}
    >
      {children}
    </button>
  );
}

/** A message for invalid input; announced to screen readers. */
export function Problem({ text, testid }: { text: string | null | undefined; testid: string }) {
  if (!text) return null;
  return (
    <p role="alert" className="rounded-2xl border border-warn-border bg-warn-soft px-3 py-2 text-sm text-warn" data-testid={testid}>
      {text}
    </p>
  );
}

/** Key/value rows (results). Values are left-to-right code when `code` is set. */
export function Facts({ rows, testid, code = true }: { rows: readonly (readonly [string, ReactNode])[]; testid: string; code?: boolean }) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[minmax(8rem,auto)_1fr]" data-testid={testid}>
      {rows.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="font-semibold text-muted">{k}</dt>
          <dd className={`break-all ${code ? "font-mono" : ""}`} dir={code ? "ltr" : "auto"}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-end gap-4">{children}</div>;
}

export function Stack({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4">{children}</div>;
}

const noSubscribe = () => () => {};
/**
 * False while the page is pre-rendered and hydrated, true in the browser afterwards. Tools whose output depends on the clock,
 * the time zone or the browser (Unix time, cron, JWT expiry, user agent) draw it only then, so server and browser HTML agree.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}
