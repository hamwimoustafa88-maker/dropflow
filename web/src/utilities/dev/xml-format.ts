// SPDX-License-Identifier: GPL-3.0-or-later
// XML pretty-printer and minifier with a well-formedness check (own tokenizer: no DOM, no entity expansion, so a
// "billion laughs" document is just text here). Whitespace-only text between tags is dropped; other text is kept as written.
import { lineColumn } from "./json-tools";

type Tok =
  | { t: "open"; name: string; raw: string; self: boolean; at: number }
  | { t: "close"; name: string; at: number }
  | { t: "text"; raw: string; at: number }
  | { t: "other"; raw: string; at: number }; // comment, CDATA, processing instruction, doctype

export type XmlProblem = { code: string; line: number; column: number; detail?: string };

class XmlError extends Error {
  constructor(
    readonly code: string,
    readonly at: number,
    readonly detail?: string,
  ) {
    super(code);
  }
}

const NAME = /^[A-Za-z_:\u00C0-\uFFFF][\w.:\-\u00B7\u00C0-\uFFFF]*/;

function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  let i = s.charCodeAt(0) === 0xfeff ? 1 : 0;
  const until = (end: string, code: string) => {
    const j = s.indexOf(end, i);
    if (j < 0) throw new XmlError(code, i);
    const raw = s.slice(i, j + end.length);
    i = j + end.length;
    return raw;
  };
  while (i < s.length) {
    const at = i;
    if (s[i] !== "<") {
      const j = s.indexOf("<", i);
      const raw = s.slice(i, j < 0 ? s.length : j);
      i = j < 0 ? s.length : j;
      out.push({ t: "text", raw, at });
      continue;
    }
    if (s.startsWith("<!--", i)) out.push({ t: "other", raw: until("-->", "comment"), at });
    else if (s.startsWith("<![CDATA[", i)) out.push({ t: "other", raw: until("]]>", "cdata"), at });
    else if (s.startsWith("<?", i)) out.push({ t: "other", raw: until("?>", "pi"), at });
    else if (s.startsWith("<!", i)) {
      // DOCTYPE, possibly with an internal subset in [ ... ]
      let depth = 0;
      let j = i + 2;
      for (; j < s.length; j++) {
        if (s[j] === "[") depth++;
        else if (s[j] === "]") depth--;
        else if (s[j] === ">" && depth <= 0) break;
      }
      if (j >= s.length) throw new XmlError("doctype", i);
      out.push({ t: "other", raw: s.slice(i, j + 1), at });
      i = j + 1;
    } else if (s[i + 1] === "/") {
      i += 2;
      const m = NAME.exec(s.slice(i));
      if (!m) throw new XmlError("name", i);
      i += m[0].length;
      while (/\s/.test(s[i] ?? "")) i++;
      if (s[i] !== ">") throw new XmlError("tag", i);
      i++;
      out.push({ t: "close", name: m[0], at });
    } else {
      i++;
      const m = NAME.exec(s.slice(i));
      if (!m) throw new XmlError("name", i);
      i += m[0].length;
      const attrs: string[] = [];
      const seen = new Set<string>();
      for (;;) {
        const sp = i;
        while (/\s/.test(s[i] ?? "")) i++;
        if (i >= s.length) throw new XmlError("tag", at);
        if (s[i] === ">" || s.startsWith("/>", i)) break;
        if (i === sp) throw new XmlError("tag", i);
        const a = NAME.exec(s.slice(i));
        if (!a) throw new XmlError("attr", i);
        if (seen.has(a[0])) throw new XmlError("dupAttr", i, a[0]);
        seen.add(a[0]);
        i += a[0].length;
        while (/\s/.test(s[i] ?? "")) i++;
        if (s[i] !== "=") throw new XmlError("attr", i);
        i++;
        while (/\s/.test(s[i] ?? "")) i++;
        const q = s[i];
        if (q !== '"' && q !== "'") throw new XmlError("quote", i);
        const end = s.indexOf(q, i + 1);
        if (end < 0) throw new XmlError("quote", i);
        const value = s.slice(i + 1, end);
        if (value.includes("<")) throw new XmlError("lt", i);
        attrs.push(`${a[0]}=${q}${value}${q}`);
        i = end + 1;
      }
      const self = s[i] === "/";
      i += self ? 2 : 1;
      out.push({ t: "open", name: m[0], raw: `<${[m[0], ...attrs].join(" ")}${self ? "/>" : ">"}`, self, at });
    }
  }
  return out;
}

function check(toks: Tok[]): void {
  const stack: { name: string; at: number }[] = [];
  let roots = 0;
  for (const t of toks) {
    if (t.t === "open") {
      if (!stack.length && ++roots > 1) throw new XmlError("roots", t.at);
      if (!t.self) stack.push({ name: t.name, at: t.at });
    } else if (t.t === "close") {
      const top = stack.pop();
      if (!top) throw new XmlError("unexpectedClose", t.at, t.name);
      if (top.name !== t.name) throw new XmlError("mismatch", t.at, `${top.name}/${t.name}`);
    } else if (t.t === "text" && !stack.length && t.raw.trim()) throw new XmlError("outside", t.at);
  }
  if (stack.length) throw new XmlError("unclosed", stack[stack.length - 1].at, stack[stack.length - 1].name);
  if (!roots) throw new XmlError("noRoot", 0);
}

export function formatXml(src: string, mode: "pretty" | "minify", indent = "  "): { text: string } | { problem: XmlProblem } {
  let toks: Tok[];
  try {
    toks = tokenize(src);
    check(toks);
  } catch (e) {
    if (!(e instanceof XmlError)) throw e;
    return { problem: { code: e.code, detail: e.detail, ...lineColumn(src, e.at) } };
  }
  const kept = toks.filter((t) => t.t !== "text" || t.raw.trim());
  if (mode === "minify") return { text: kept.map((t) => (t.t === "close" ? `</${t.name}>` : t.raw)).join("") };
  const lines: string[] = [];
  let depth = 0;
  for (let k = 0; k < kept.length; k++) {
    const t = kept[k];
    const pad = indent.repeat(depth);
    if (t.t === "open") {
      const next = kept[k + 1];
      const after = kept[k + 2];
      // <a>short text</a> stays on one line
      if (!t.self && next?.t === "text" && after?.t === "close" && after.name === t.name && !next.raw.trim().includes("\n")) {
        lines.push(`${pad}${t.raw}${next.raw.trim()}</${t.name}>`);
        k += 2;
        continue;
      }
      if (!t.self && next?.t === "close" && next.name === t.name) {
        lines.push(`${pad}${t.raw}</${t.name}>`);
        k += 1;
        continue;
      }
      lines.push(pad + t.raw);
      if (!t.self) depth++;
    } else if (t.t === "close") {
      depth = Math.max(0, depth - 1);
      lines.push(`${indent.repeat(depth)}</${t.name}>`);
    } else if (t.t === "text") {
      for (const l of t.raw.trim().split(/\r?\n/)) lines.push(pad + l.trim());
    } else lines.push(pad + t.raw);
  }
  return { text: lines.join("\n") + "\n" };
}
