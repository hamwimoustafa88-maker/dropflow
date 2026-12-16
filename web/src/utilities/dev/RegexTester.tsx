"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Regex tester: flags, highlighted matches, groups, replace preview, a library of ready patterns and a match extractor.
// The pattern runs in a Web Worker with a time limit (useRegex), so a runaway pattern cannot freeze the page.
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { Check, Choice, LineInput, Problem, Row, Stack, TextBox } from "./kit";
import { REGEX_LIBRARY } from "./regex-library";
import { REGEX_TIME_LIMIT_MS, useRegex } from "./useRegex";

const FLAGS = ["g", "i", "m", "s", "u", "y"] as const;

export default function RegexTester() {
  const t = useTranslations("utilities.regex-tester");
  const [pattern, setPattern] = useState(String.raw`(\d{4})-(\d{2})-(\d{2})`);
  const [flags, setFlags] = useState("g");
  const [text, setText] = useState("Invoices: 2026-12-16, 2027-01-05 and الطلب 2026-02-28.");
  const [replace, setReplace] = useState("$3/$2/$1");
  const [lib, setLib] = useState("");
  const state = useRegex(pattern, flags, text, replace);
  const run = state.status === "done" ? state.run : null;
  const matches = run && "matches" in run ? run.matches : [];
  const extracted = matches.map((m) => m.text).join("\n");

  // the text with matches marked, built as elements (never as HTML)
  const pieces: { s: string; hit: boolean }[] = [];
  let at = 0;
  for (const m of matches) {
    if (m.index < at) continue;
    pieces.push({ s: text.slice(at, m.index), hit: false }, { s: m.text, hit: true });
    at = m.index + m.text.length;
  }
  pieces.push({ s: text.slice(at), hit: false });

  return (
    <ToolPanel>
      <Stack>
        <Choice
          label={t("library")}
          value={lib}
          testid="regex-library"
          onChange={(id) => {
            setLib(id);
            const p = REGEX_LIBRARY.find((x) => x.id === id);
            if (p) {
              setPattern(p.pattern);
              setFlags(p.flags);
              setText(p.sample);
              setReplace("");
            }
          }}
          options={[{ value: "", label: t("choose") }, ...REGEX_LIBRARY.map((p) => ({ value: p.id, label: t(`patterns.${p.id}`) }))]}
        />
        <LineInput label={t("pattern")} value={pattern} onChange={setPattern} code testid="regex-pattern" />
        <fieldset className="flex flex-wrap gap-3">
          <legend className="mb-1 text-sm font-semibold">{t("flags")}</legend>
          {FLAGS.map((f) => (
            <Check key={f} label={`${f} — ${t(`flag.${f}`)}`} checked={flags.includes(f)} testid={`regex-flag-${f}`} onChange={(on) => setFlags((x) => (on ? x + f : x.replace(f, "")))} />
          ))}
        </fieldset>
        <TextBox label={t("text")} value={text} onChange={setText} rows={6} testid="regex-text" />
        {run && "error" in run ? <Problem text={t("bad", { message: run.error })} testid="regex-error" /> : null}
        {state.status === "timeout" ? <Problem text={t("timeout", { seconds: REGEX_TIME_LIMIT_MS / 1000 })} testid="regex-timeout" /> : null}
        <p className="text-sm font-semibold" data-testid="regex-count" aria-live="polite">
          {state.status === "running" ? t("running") : t("count", { count: matches.length })}
          {run && "truncated" in run && run.truncated ? ` ${t("truncated")}` : ""}
        </p>
        <div className="tool-input min-h-16 whitespace-pre-wrap break-words" dir="auto" data-testid="regex-highlight">
          {pieces.map((p, i) => (p.hit ? <mark key={i} className="rounded bg-primary-soft text-fg">{p.s}</mark> : <span key={i}>{p.s}</span>))}
        </div>
        {matches.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="regex-groups">
              <thead>
                <tr className="text-muted">
                  <th className="p-1 text-start">#</th>
                  <th className="p-1 text-start">{t("position")}</th>
                  <th className="p-1 text-start">{t("match")}</th>
                  <th className="p-1 text-start">{t("groups")}</th>
                </tr>
              </thead>
              <tbody className="font-mono" dir="ltr">
                {matches.slice(0, 200).map((m, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="p-1">{i + 1}</td>
                    <td className="p-1">{m.index}</td>
                    <td className="p-1 break-all">{m.text}</td>
                    <td className="p-1 break-all">{[...m.groups.map((g, k) => `$${k + 1}=${g ?? "\u2205"}`), ...Object.entries(m.named).map(([k, v]) => `${k}=${v ?? "\u2205"}`)].join("  ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <LineInput label={t("replaceWith")} value={replace} onChange={setReplace} code testid="regex-replace" hint={t("replaceHint")} />
        <TextBox label={t("replaced")} value={run && "replaced" in run ? (run.replaced ?? "") : ""} rows={4} testid="regex-replaced" />
        <TextBox label={t("extracted")} value={extracted} rows={4} testid="regex-extracted" />
        <Row>
          <CopyButton text={extracted} label={t("copyMatches")} />
        </Row>
      </Stack>
    </ToolPanel>
  );
}
