"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// A colour control: text (any CSS colour) + the browser's picker, kept in step.
import { parseColor, toHex } from "./color";
import { Field } from "../ui";

export function ColorInput({ label, value, onChange, testId }: { label: string; value: string; onChange: (v: string) => void; testId?: string }) {
  const c = parseColor(value);
  return (
    <Field label={label}>
      <span className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={c ? toHex({ ...c, a: 1 }) : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-12 shrink-0 cursor-pointer rounded-xl border border-border bg-surface"
        />
        <input dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} aria-invalid={!c} className="tool-input w-full min-w-0 font-mono" data-testid={testId} />
      </span>
    </Field>
  );
}
