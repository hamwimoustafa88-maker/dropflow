"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// TypeScript interfaces from a JSON sample.
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { jsonToTypeScript, pascal, readJson } from "./json-tools";
import { Check, LineInput, Problem, Row, Stack, TextBox } from "./kit";

export default function JsonToTypescript() {
  const t = useTranslations("utilities.json-to-typescript");
  const c = useTranslations("utilities.common");
  const [src, setSrc] = useState('{"id":1,"title":"Report","tags":["pdf"],"author":{"name":"Sami","email":null},"pages":[{"n":1,"words":250},{"n":2}]}');
  const [root, setRoot] = useState("Root");
  const [exported, setExported] = useState(true);
  const [useType, setUseType] = useState(false);
  const result = useMemo(() => {
    const r = readJson(src);
    if ("problem" in r) return { error: t("badJson", { line: r.problem.line, column: r.problem.column }) };
    return { text: jsonToTypeScript(r.node, pascal(root || "Root"), { exported, useType }) };
  }, [src, root, exported, useType, t]);
  const out = "text" in result ? result.text! : "";
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={9} code testid="json2ts-input" />
        <Row>
          <LineInput label={t("rootName")} value={root} onChange={setRoot} code testid="json2ts-root" />
          <Check label={t("export")} checked={exported} onChange={setExported} />
          <Check label={t("useType")} checked={useType} onChange={setUseType} />
        </Row>
        <Problem text={"error" in result ? result.error : null} testid="json2ts-error" />
        <TextBox label={c("output")} value={out} rows={12} code testid="json2ts-output" />
        <CopyButton text={out} />
      </Stack>
    </ToolPanel>
  );
}
