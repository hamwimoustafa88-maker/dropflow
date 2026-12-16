"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// JSON formatter and validator: indent, minify, sort keys; errors give line and column. Numbers are kept exactly as written.
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CopyButton, ToolPanel, saveBlob } from "../ui";
import { formatJson, jsonStats, readJson, sortKeys, type Indent } from "./json-tools";
import { Check, Choice, Problem, Row, SecondaryAction, Stack, TextBox } from "./kit";

const SAMPLE = '{"name":"DropFlow","tools":["json","csv"],"local":true,"size":12345678901234567890,"ar":"محو\u0651ل"}';

export default function JsonFormatter() {
  const t = useTranslations("utilities.json-formatter");
  const c = useTranslations("utilities.common");
  const [src, setSrc] = useState(SAMPLE);
  const [indent, setIndent] = useState<Indent>("2");
  const [sort, setSort] = useState(false);
  const result = useMemo(() => {
    const r = readJson(src);
    if ("problem" in r) return { problem: r.problem };
    const node = sort ? sortKeys(r.node) : r.node;
    return { text: formatJson(node, indent), stats: jsonStats(node) };
  }, [src, indent, sort]);
  const out = "text" in result ? result.text! : "";
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={10} code testid="json-input" />
        <Row>
          <Choice
            label={t("indent")}
            value={indent}
            onChange={setIndent}
            testid="json-indent"
            options={[
              { value: "2", label: t("spaces", { n: 2 }) },
              { value: "4", label: t("spaces", { n: 4 }) },
              { value: "tab", label: t("tab") },
              { value: "min", label: t("minify") },
            ]}
          />
          <Check label={t("sortKeys")} checked={sort} onChange={setSort} testid="json-sort" />
        </Row>
        {"problem" in result && result.problem ? (
          <Problem
            testid="json-error"
            text={t("error", { what: t(`errors.${result.problem.code}`), line: result.problem.line, column: result.problem.column })}
          />
        ) : (
          <p className="text-sm text-ok" data-testid="json-valid">
            {t("valid", { objects: result.stats!.objects, arrays: result.stats!.arrays, values: result.stats!.values, depth: result.stats!.depth })}
          </p>
        )}
        <TextBox label={c("output")} value={out} rows={12} code testid="json-output" />
        <Row>
          <CopyButton text={out} />
          <SecondaryAction testid="json-download" disabled={!out} onClick={() => saveBlob(new Blob([out], { type: "application/json" }), "formatted.json")}>
            {c("download")}
          </SecondaryAction>
        </Row>
      </Stack>
    </ToolPanel>
  );
}
