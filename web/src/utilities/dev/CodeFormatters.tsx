"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// XML formatter, SQL formatter and CSS minifier: three small pages sharing one layout (each is its own default export file
// below re-exports one of these).
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CopyButton, ToolPanel, saveBlob } from "../ui";
import { minifyCss } from "./css-minify";
import { Check, Choice, Problem, Row, SecondaryAction, Stack, TextBox } from "./kit";
import { formatSql } from "./sql-format";
import { formatXml } from "./xml-format";

function Layout(props: { slug: string; src: string; setSrc: (s: string) => void; out: string; error?: string | null; controls?: React.ReactNode; file: string; mime: string; note?: string }) {
  const c = useTranslations("utilities.common");
  const { slug, src, setSrc, out, error, controls, file, mime, note } = props;
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={10} code testid={`${slug}-input`} />
        {controls ? <Row>{controls}</Row> : null}
        <Problem text={error} testid={`${slug}-error`} />
        {note ? <p className="text-sm text-muted" data-testid={`${slug}-note`}>{note}</p> : null}
        <TextBox label={c("output")} value={out} rows={12} code testid={`${slug}-output`} />
        <Row>
          <CopyButton text={out} />
          <SecondaryAction testid={`${slug}-download`} disabled={!out} onClick={() => saveBlob(new Blob([out], { type: mime }), file)}>
            {c("download")}
          </SecondaryAction>
        </Row>
      </Stack>
    </ToolPanel>
  );
}

export function XmlFormatter() {
  const t = useTranslations("utilities.xml-formatter");
  const [src, setSrc] = useState('<?xml version="1.0"?><catalog><book id="1"><title>كتاب</title><price>9.99</price></book><book id="2"/></catalog>');
  const [mode, setMode] = useState<"pretty" | "minify">("pretty");
  const [indent, setIndent] = useState<"2" | "4" | "tab">("2");
  const r = useMemo(() => formatXml(src, mode, indent === "tab" ? "\t" : " ".repeat(Number(indent))), [src, mode, indent]);
  const error = "problem" in r ? t("error", { what: t(`errors.${r.problem.code}`), line: r.problem.line, column: r.problem.column, detail: r.problem.detail ?? "" }) : null;
  return (
    <Layout
      slug="xml"
      src={src}
      setSrc={setSrc}
      out={"text" in r ? r.text : ""}
      error={error}
      file="formatted.xml"
      mime="application/xml"
      controls={
        <>
          <Choice label={t("mode")} value={mode} onChange={setMode} testid="xml-mode" options={[{ value: "pretty", label: t("pretty") }, { value: "minify", label: t("minify") }]} />
          <Choice label={t("indent")} value={indent} onChange={setIndent} testid="xml-indent" options={[{ value: "2", label: "2" }, { value: "4", label: "4" }, { value: "tab", label: t("tab") }]} />
        </>
      }
    />
  );
}

export function SqlFormatter() {
  const t = useTranslations("utilities.sql-formatter");
  const [src, setSrc] = useState("select o.id, c.name, sum(i.qty*i.price) as total from orders o join customers c on c.id=o.customer_id left join items i on i.order_id=o.id where o.created_at between '2026-01-01' and '2026-12-31' and c.country='LB' group by o.id, c.name having sum(i.qty)>2 order by total desc limit 20;");
  const [upper, setUpper] = useState(true);
  const [indent, setIndent] = useState<"2" | "4">("2");
  const out = useMemo(() => (src.trim() ? formatSql(src, { upper, indent: " ".repeat(Number(indent)) }) : ""), [src, upper, indent]);
  return (
    <Layout
      slug="sql"
      src={src}
      setSrc={setSrc}
      out={out}
      file="formatted.sql"
      mime="application/sql"
      note={t("note")}
      controls={
        <>
          <Choice label={t("indent")} value={indent} onChange={setIndent} testid="sql-indent" options={[{ value: "2", label: "2" }, { value: "4", label: "4" }]} />
          <Check label={t("upper")} checked={upper} onChange={setUpper} testid="sql-upper" />
        </>
      }
    />
  );
}

export function CssMinifier() {
  const t = useTranslations("utilities.css-minifier");
  const [src, setSrc] = useState("/* card */\n.card > .title ,\n.card:hover .title {\n  color : var(--primary) ;\n  margin: 0 auto;\n  width: calc(100% - 2rem);\n}\n");
  const out = useMemo(() => minifyCss(src), [src]);
  const saved = src.length ? Math.round((1 - new Blob([out]).size / new Blob([src]).size) * 100) : 0;
  return <Layout slug="css" src={src} setSrc={setSrc} out={out} file="style.min.css" mime="text/css" note={t("saved", { percent: Math.max(0, saved) }) + " " + t("note")} />;
}
