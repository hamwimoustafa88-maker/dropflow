"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// JSON <-> CSV with the same table rules as the file converter (nested values become dotted columns).
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CopyButton, ToolPanel, saveBlob } from "../ui";
import { csvToJson, jsonToCsv, readJson } from "./json-tools";
import { Choice, Problem, Row, SecondaryAction, Stack, TextBox } from "./kit";

type Dir = "toCsv" | "toJson";
type Sep = "," | ";" | "\t" | "auto";

export default function JsonCsv() {
  const t = useTranslations("utilities.json-csv");
  const c = useTranslations("utilities.common");
  const [dir, setDir] = useState<Dir>("toCsv");
  const [sep, setSep] = useState<Sep>(",");
  const [src, setSrc] = useState('[{"name":"سامي","city":{"name":"Beirut"},"age":31},{"name":"Lina","city":{"name":"Dubai"},"age":28}]');
  const result = useMemo((): { text: string } | { error: string } => {
    if (dir === "toCsv") {
      const r = readJson(src);
      if ("problem" in r) return { error: t("badJson", { line: r.problem.line, column: r.problem.column }) };
      const csv = jsonToCsv(r.node, sep === "auto" ? "," : sep);
      return csv === null ? { error: t("notTable") } : { text: csv };
    }
    return { text: csvToJson(src, sep === "auto" ? null : sep, "2") };
  }, [src, dir, sep, t]);
  const out = "text" in result ? result.text : "";
  const csv = dir === "toCsv";
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <Choice label={t("direction")} value={dir} onChange={setDir} testid="jsoncsv-dir" options={[{ value: "toCsv", label: t("toCsv") }, { value: "toJson", label: t("toJson") }]} />
          <Choice
            label={t("separator")}
            value={sep}
            onChange={setSep}
            testid="jsoncsv-sep"
            options={[
              { value: ",", label: t("comma") },
              { value: ";", label: t("semicolon") },
              { value: "\t", label: t("tab") },
              ...(csv ? [] : [{ value: "auto" as Sep, label: t("auto") }]),
            ]}
          />
        </Row>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={9} code testid="jsoncsv-input" />
        <Problem text={"error" in result ? result.error : null} testid="jsoncsv-error" />
        <TextBox label={c("output")} value={out} rows={9} code testid="jsoncsv-output" />
        <Row>
          <CopyButton text={out} />
          <SecondaryAction
            testid="jsoncsv-download"
            disabled={!out}
            onClick={() =>
              // CSV gets a UTF-8 byte order mark so Excel shows Arabic correctly
              saveBlob(csv ? new Blob(["\uFEFF" + out], { type: "text/csv" }) : new Blob([out], { type: "application/json" }), csv ? (sep === "\t" ? "data.tsv" : "data.csv") : "data.json")
            }
          >
            {c("download")}
          </SecondaryAction>
        </Row>
      </Stack>
    </ToolPanel>
  );
}
