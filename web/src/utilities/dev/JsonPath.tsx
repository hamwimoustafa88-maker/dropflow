"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// JSONPath query on a pasted document (the documented subset in json-tools.ts).
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { writeJson } from "@/engine/lib/data-tree";
import { CopyButton, ToolPanel } from "../ui";
import { queryJsonPath, readJson } from "./json-tools";
import { LineInput, Problem, Stack, TextBox } from "./kit";

const SAMPLE = `{"store":{"book":[{"title":"Sayings","price":8.95},{"title":"Sword","price":12.99,"isbn":"0-553"},{"title":"Moby Dick","price":8.99,"isbn":"0-395"}],"bicycle":{"color":"red","price":19.95}}}`;

export default function JsonPath() {
  const t = useTranslations("utilities.json-path");
  const c = useTranslations("utilities.common");
  const [src, setSrc] = useState(SAMPLE);
  const [path, setPath] = useState("$..book[?(@.price < 10)].title");
  const result = useMemo(() => {
    const r = readJson(src);
    if ("problem" in r) return { error: t("badJson", { line: r.problem.line, column: r.problem.column }) };
    try {
      return { hits: queryJsonPath(r.node, path) };
    } catch (e) {
      const at = /syntax:(\d+)/.exec(e instanceof Error ? e.message : "")?.[1] ?? "0";
      return { error: t("badPath", { position: Number(at) + 1 }) };
    }
  }, [src, path, t]);
  const hits = "hits" in result ? result.hits! : [];
  const values = hits.map((h) => writeJson(h.value, 0)).join("\n");
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={8} code testid="jsonpath-input" />
        <LineInput label={t("path")} value={path} onChange={setPath} code testid="jsonpath-path" hint={t("syntax")} />
        <Problem text={"error" in result ? result.error : null} testid="jsonpath-error" />
        <p className="text-sm text-muted" data-testid="jsonpath-count">
          {t("count", { count: hits.length })}
        </p>
        <ul className="flex flex-col gap-1 font-mono text-sm" dir="ltr" data-testid="jsonpath-hits">
          {hits.slice(0, 500).map((h, i) => (
            <li key={i} className="rounded-xl bg-surface-2 px-3 py-1.5 break-all">
              <span className="text-muted">{h.path}</span> = {writeJson(h.value, 0)}
            </li>
          ))}
        </ul>
        <CopyButton text={values} />
      </Stack>
    </ToolPanel>
  );
}
