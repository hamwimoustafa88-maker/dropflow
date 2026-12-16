"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Text diff: changed lines with the changed words marked, and a unified .patch download.
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CopyButton, ToolPanel, saveBlob } from "../ui";
import { diffLines, diffSummary, unifiedPatch, wordDiff, type Op, type Piece } from "./diff";
import { Check, Row, SecondaryAction, Stack, TextBox } from "./kit";

type Line = { kind: "eq" | "del" | "ins"; a?: number; b?: number; pieces: Piece[] };

/** Pairs each run of removed lines with the added lines after it, so changed words can be marked. */
function lines(ops: Op[]): Line[] {
  const out: Line[] = [];
  for (let i = 0; i < ops.length; ) {
    if (ops[i].op === "eq") {
      out.push({ kind: "eq", a: ops[i].a, b: ops[i].b, pieces: [{ text: ops[i].text, changed: false }] });
      i++;
      continue;
    }
    const dels: Op[] = [];
    const ins: Op[] = [];
    while (i < ops.length && ops[i].op === "del") dels.push(ops[i++]);
    while (i < ops.length && ops[i].op === "ins") ins.push(ops[i++]);
    const pairs = Math.min(dels.length, ins.length);
    const words = Array.from({ length: pairs }, (_, k) => wordDiff(dels[k].text, ins[k].text));
    dels.forEach((d, k) => out.push({ kind: "del", a: d.a, pieces: k < pairs ? words[k].old : [{ text: d.text, changed: false }] }));
    ins.forEach((d, k) => out.push({ kind: "ins", b: d.b, pieces: k < pairs ? words[k].new : [{ text: d.text, changed: false }] }));
  }
  return out;
}

export default function TextDiff() {
  const t = useTranslations("utilities.text-diff");
  const [a, setA] = useState("DropFlow converts files locally.\nNothing is uploaded.\nIt works offline.\nمرحبا بكم");
  const [b, setB] = useState("DropFlow converts files on your device.\nNothing is uploaded.\nIt works offline too.\nمرحبا بكم جميعا");
  const [ignoreSpace, setIgnoreSpace] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [onlyChanges, setOnlyChanges] = useState(false);
  const ops = useMemo(() => diffLines(a, b, { ignoreSpace, ignoreCase }), [a, b, ignoreSpace, ignoreCase]);
  const view = useMemo(() => lines(ops), [ops]);
  const sum = diffSummary(ops);
  const patch = useMemo(() => unifiedPatch(a, b), [a, b]);
  return (
    <ToolPanel>
      <Stack>
        <div className="grid gap-4 md:grid-cols-2">
          <TextBox label={t("original")} value={a} onChange={setA} rows={8} testid="diff-a" />
          <TextBox label={t("changed")} value={b} onChange={setB} rows={8} testid="diff-b" />
        </div>
        <Row>
          <Check label={t("ignoreSpace")} checked={ignoreSpace} onChange={setIgnoreSpace} />
          <Check label={t("ignoreCase")} checked={ignoreCase} onChange={setIgnoreCase} />
          <Check label={t("onlyChanges")} checked={onlyChanges} onChange={setOnlyChanges} />
        </Row>
        <p className="text-sm font-semibold" data-testid="diff-summary">
          {sum.added || sum.removed ? t("summary", { added: sum.added, removed: sum.removed }) : t("same")}
        </p>
        <ol className="overflow-x-auto rounded-2xl border border-border font-mono text-sm" data-testid="diff-view">
          {view
            .filter((l) => !onlyChanges || l.kind !== "eq")
            .map((l, i) => (
              <li
                key={i}
                className={`flex gap-3 px-3 py-0.5 ${l.kind === "del" ? "bg-warn-soft" : l.kind === "ins" ? "bg-primary-soft" : ""}`}
                data-kind={l.kind}
              >
                <span className="w-16 shrink-0 select-none text-muted" dir="ltr">
                  {l.kind === "ins" ? "+" : l.kind === "del" ? "−" : " "} {(l.kind === "ins" ? l.b : l.a)! + 1}
                </span>
                <span dir="auto" className="whitespace-pre-wrap break-all">
                  {l.pieces.map((p, k) => (p.changed ? <mark key={k} className={`rounded ${l.kind === "del" ? "bg-warn-border text-fg line-through" : "bg-primary text-on-primary"}`}>{p.text}</mark> : <span key={k}>{p.text}</span>))}
                </span>
              </li>
            ))}
        </ol>
        <Row>
          <CopyButton text={patch} label={t("copyPatch")} />
          <SecondaryAction testid="diff-download" disabled={!patch} onClick={() => saveBlob(new Blob([patch], { type: "text/x-diff" }), "changes.patch")}>
            {t("downloadPatch")}
          </SecondaryAction>
        </Row>
      </Stack>
    </ToolPanel>
  );
}
