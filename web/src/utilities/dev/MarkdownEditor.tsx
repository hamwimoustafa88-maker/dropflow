"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Markdown editor with a live preview drawn as React elements from markdown.ts's tree (no HTML is injected, so nothing in
// the text can run). Pictures are not loaded in the preview: that would contact other sites.
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { CopyButton, ToolPanel, saveBlob } from "../ui";
import { Row, SecondaryAction, TextBox } from "./kit";
import { htmlDocument, parseMarkdown, toHtml, type Block, type Inline } from "./markdown";

const SAMPLE = `# DropFlow notes

**Bold**, *italic*, ~~old~~ and \`code\`. A [link](https://dropflow.scouthub.dev).

## قائمة المهام
- [x] تحويل الملفات محلي\u064Bا
- [ ] مشاركة النتيجة

| Tool | Local |
|:-----|:----:|
| PDF  | yes  |

> Nothing leaves your device.

\`\`\`js
console.log("hello");
\`\`\`
`;

function inline(c: Inline[], noImages: string): ReactNode[] {
  return c.map((x, i) => {
    switch (x.t) {
      case "text":
        return <span key={i}>{x.v}</span>;
      case "code":
        return <code key={i} className="rounded bg-surface-2 px-1 font-mono text-sm">{x.v}</code>;
      case "strong":
        return <strong key={i}>{inline(x.c, noImages)}</strong>;
      case "em":
        return <em key={i}>{inline(x.c, noImages)}</em>;
      case "del":
        return <del key={i}>{inline(x.c, noImages)}</del>;
      case "br":
        return <br key={i} />;
      case "image":
        return <span key={i} className="rounded border border-dashed border-border px-1 text-muted" title={x.src ?? ""}>🖼 {x.alt || noImages}</span>;
      case "link":
        return x.href ? (
          <a key={i} href={x.href} title={x.title} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline">
            {inline(x.c, noImages)}
          </a>
        ) : (
          <span key={i}>{inline(x.c, noImages)}</span>
        );
    }
  });
}

function blocks(bs: Block[], noImages: string): ReactNode[] {
  return bs.map((b, i) => {
    switch (b.t) {
      case "heading": {
        const size = ["text-3xl", "text-2xl", "text-xl", "text-lg", "text-base", "text-sm"][b.level - 1];
        const H = `h${b.level}` as "h1";
        return <H key={i} className={`${size} mt-4 font-bold`}>{inline(b.c, noImages)}</H>;
      }
      case "para":
        return <p key={i} className="my-2">{inline(b.c, noImages)}</p>;
      case "code":
        return <pre key={i} className="my-2 overflow-x-auto rounded-xl bg-term-bg p-3 text-sm text-term-fg" dir="ltr"><code>{b.v}</code></pre>;
      case "quote":
        return <blockquote key={i} className="my-2 border-s-4 border-primary ps-3 text-muted">{blocks(b.c, noImages)}</blockquote>;
      case "hr":
        return <hr key={i} className="my-4 border-border" />;
      case "list": {
        const items = b.items.map((it, k) => (
          <li key={k}>
            {it.task ? <input type="checkbox" checked={!!it.done} readOnly disabled className="me-2" /> : null}
            {it.c.length === 1 && it.c[0].t === "para" ? inline(it.c[0].c, noImages) : blocks(it.c, noImages)}
          </li>
        ));
        return b.ordered ? <ol key={i} start={b.start} className="my-2 list-decimal ps-6">{items}</ol> : <ul key={i} className="my-2 list-disc ps-6">{items}</ul>;
      }
      case "table":
        return (
          <div key={i} className="my-2 overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr>{b.head.map((c, k) => <th key={k} className="border border-border px-2 py-1" style={{ textAlign: b.align[k] ?? undefined }}>{inline(c, noImages)}</th>)}</tr>
              </thead>
              <tbody>
                {b.rows.map((r, j) => (
                  <tr key={j}>{r.map((c, k) => <td key={k} className="border border-border px-2 py-1" style={{ textAlign: b.align[k] ?? undefined }}>{inline(c, noImages)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  });
}

export default function MarkdownEditor() {
  const t = useTranslations("utilities.markdown-editor");
  const locale = useLocale();
  const [src, setSrc] = useState(SAMPLE);
  const tree = useMemo(() => parseMarkdown(src), [src]);
  const html = useMemo(() => toHtml(tree), [tree]);
  return (
    <ToolPanel>
      <div className="grid gap-4 lg:grid-cols-2">
        <TextBox label={t("markdown")} value={src} onChange={setSrc} rows={22} code testid="md-input" />
        <section aria-label={t("preview")} className="flex flex-col gap-1.5 text-sm">
          <span className="font-semibold">{t("preview")}</span>
          <div className="tool-input min-h-96 overflow-auto text-base" dir="auto" data-testid="md-preview">
            {blocks(tree, t("image"))}
          </div>
        </section>
      </div>
      <Row>
        <CopyButton text={html} label={t("copyHtml")} />
        <SecondaryAction testid="md-download-html" onClick={() => saveBlob(new Blob([htmlDocument("Markdown", html, locale, locale === "ar" ? "rtl" : "ltr")], { type: "text/html" }), "document.html")}>
          {t("downloadHtml")}
        </SecondaryAction>
        <SecondaryAction testid="md-download-md" onClick={() => saveBlob(new Blob([src], { type: "text/markdown" }), "document.md")}>
          {t("downloadMd")}
        </SecondaryAction>
      </Row>
      <p className="mt-2 text-xs text-muted">{t("note")}</p>
    </ToolPanel>
  );
}
