// SPDX-License-Identifier: GPL-3.0-or-later
// A small Markdown reader (CommonMark core + GitHub tables, strikethrough and task lists) producing a tree. The page draws
// the tree with React elements, never as HTML, so nothing in the text can run: raw HTML is shown as text, links keep only
// http(s), mailto and #anchors, and pictures are not fetched in the preview (privacy: no request to other sites).

export type Inline =
  | { t: "text"; v: string }
  | { t: "code"; v: string }
  | { t: "strong" | "em" | "del"; c: Inline[] }
  | { t: "link"; href: string | null; title?: string; c: Inline[] }
  | { t: "image"; src: string | null; alt: string }
  | { t: "br" };

export type Align = "left" | "center" | "right" | null;
export type Block =
  | { t: "heading"; level: number; c: Inline[] }
  | { t: "para"; c: Inline[] }
  | { t: "code"; lang: string; v: string }
  | { t: "quote"; c: Block[] }
  | { t: "list"; ordered: boolean; start: number; items: { task?: boolean; done?: boolean; c: Block[] }[] }
  | { t: "hr" }
  | { t: "table"; align: Align[]; head: Inline[][]; rows: Inline[][][] };

/** Only these link targets survive; anything else (javascript:, data:, vbscript:, file:...) is shown as plain text. */
export function safeHref(url: string): string | null {
  const u = url.trim();
  if (/^(https?:\/\/|mailto:)/i.test(u) || u.startsWith("#")) return u;
  return null;
}

// ---- inline -----------------------------------------------------------------------------------------------------------------

const PUNCT = "\\`*_{}[]()#+-.!|~<>\"'";

function closing(s: string, from: number, delim: string): number {
  for (let j = from; j <= s.length - delim.length; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "`") {
      const end = s.indexOf("`", j + 1);
      if (end > 0) j = end;
      continue;
    }
    if (s.startsWith(delim, j) && j > from && !/\s/.test(s[j - 1])) {
      if (delim === "_" && /[\p{L}\p{N}]/u.test(s[j + 1] ?? "")) continue; // intraword _ is not emphasis
      if (delim.length === 1 && s[j + 1] === delim) {
        j++;
        continue;
      }
      return j;
    }
  }
  return -1;
}

function linkAt(s: string, i: number): { text: string; url: string; title?: string; end: number } | null {
  let depth = 0;
  let j = i;
  for (; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === "[") depth++;
    else if (s[j] === "]" && --depth === 0) break;
  }
  if (j >= s.length || s[j + 1] !== "(") return null;
  const m = /^\(\s*(<[^>]*>|[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+("[^"]*"|'[^']*'))?\s*\)/.exec(s.slice(j + 1));
  if (!m) return null;
  const url = m[1].startsWith("<") ? m[1].slice(1, -1) : m[1];
  return { text: s.slice(i + 1, j), url, title: m[2]?.slice(1, -1), end: j + 1 + m[0].length };
}

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ t: "text", v: buf });
    buf = "";
  };
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === "\\" && s[i + 1] === "\n") {
      flush();
      out.push({ t: "br" });
      i += 2;
    } else if (c === "\\" && PUNCT.includes(s[i + 1] ?? "\0")) {
      buf += s[i + 1];
      i += 2;
    } else if (c === "`") {
      let n = 0;
      while (s[i + n] === "`") n++;
      const fence = "`".repeat(n);
      const end = s.indexOf(fence, i + n);
      if (end < 0) {
        buf += fence;
        i += n;
        continue;
      }
      flush();
      let code = s.slice(i + n, end).replace(/\n/g, " ");
      if (/^ .* $/.test(code) && code.trim()) code = code.slice(1, -1);
      out.push({ t: "code", v: code });
      i = end + n;
    } else if ((c === "!" && s[i + 1] === "[") || c === "[") {
      const img = c === "!";
      const l = linkAt(s, img ? i + 1 : i);
      if (!l) {
        buf += c;
        i++;
        continue;
      }
      flush();
      if (img) out.push({ t: "image", src: /^https?:\/\//i.test(l.url) ? l.url : null, alt: l.text });
      else out.push({ t: "link", href: safeHref(l.url), title: l.title, c: parseInline(l.text) });
      i = l.end;
    } else if (c === "<" && /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.test(s.slice(i))) {
      const m = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(s.slice(i))!;
      flush();
      out.push({ t: "link", href: safeHref(m[1]), c: [{ t: "text", v: m[1].replace(/^mailto:/i, "") }] });
      i += m[0].length;
    } else if ((s.startsWith("**", i) || s.startsWith("__", i) || s.startsWith("~~", i)) && !/\s/.test(s[i + 2] ?? " ")) {
      const d = s.slice(i, i + 2);
      if (d === "__" && /[\p{L}\p{N}]/u.test(s[i - 1] ?? "")) {
        buf += d;
        i += 2;
        continue;
      }
      const end = closing(s, i + 2, d);
      if (end < 0) {
        buf += d;
        i += 2;
        continue;
      }
      flush();
      out.push({ t: d === "~~" ? "del" : "strong", c: parseInline(s.slice(i + 2, end)) });
      i = end + 2;
    } else if ((c === "*" || c === "_") && !/\s/.test(s[i + 1] ?? " ")) {
      if (c === "_" && /[\p{L}\p{N}]/u.test(s[i - 1] ?? "")) {
        buf += c;
        i++;
        continue;
      }
      const end = closing(s, i + 1, c);
      if (end < 0) {
        buf += c;
        i++;
        continue;
      }
      flush();
      out.push({ t: "em", c: parseInline(s.slice(i + 1, end)) });
      i = end + 1;
    } else if (c === "\n") {
      if (/ {2,}$/.test(buf)) {
        buf = buf.replace(/ +$/, "");
        flush();
        out.push({ t: "br" });
      } else buf = buf.replace(/ +$/, "") + " ";
      i++;
    } else {
      buf += c;
      i++;
    }
  }
  flush();
  return out;
}

// ---- blocks -----------------------------------------------------------------------------------------------------------------

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const HR = /^ {0,3}((\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/;
const BULLET = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const QUOTE = /^ {0,3}> ?/;

/** Cells of a table row; a backslash keeps a "|" inside a cell. */
function splitRow(line: string): string[] {
  let t = line.trim();
  if (t.startsWith("|")) t = t.slice(1);
  if (t.endsWith("|") && !t.endsWith("\\|")) t = t.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "\\" && t[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (t[i] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSep(line: string): boolean {
  const cells = splitRow(line);
  return line.includes("-") && cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c));
}

function startsBlock(line: string): boolean {
  return FENCE.test(line) || HEADING.test(line) || HR.test(line) || QUOTE.test(line) || BULLET.test(line);
}

export function parseMarkdown(src: string): Block[] {
  return blocks(src.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"));
}

function blocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = FENCE.exec(line))) {
      const fence = m[1];
      const body: string[] = [];
      i++;
      while (i < lines.length && !new RegExp(`^ {0,3}${fence[0] === "`" ? "`" : "~"}{${fence.length},}\\s*$`).test(lines[i])) body.push(lines[i++]);
      i++;
      out.push({ t: "code", lang: m[2], v: body.join("\n") });
    } else if ((m = HEADING.exec(line))) {
      out.push({ t: "heading", level: m[1].length, c: parseInline(m[2] ?? "") });
      i++;
    } else if (HR.test(line)) {
      out.push({ t: "hr" });
      i++;
    } else if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && lines[i].trim() && (QUOTE.test(lines[i]) || !startsBlock(lines[i]))) inner.push(lines[i++].replace(QUOTE, ""));
      out.push({ t: "quote", c: blocks(inner) });
    } else if ((m = BULLET.exec(line))) {
      const ordered = /\d/.test(m[2]);
      const marker = ordered ? m[2].slice(-1) : m[2];
      const items: { task?: boolean; done?: boolean; c: Block[] }[] = [];
      while (i < lines.length) {
        const b = BULLET.exec(lines[i]);
        if (!b || /\d/.test(b[2]) !== ordered || (ordered ? b[2].slice(-1) : b[2]) !== marker) break;
        const width = b[0].length || b[1].length + b[2].length + 1;
        const body = [lines[i].slice(b[0].length)];
        i++;
        while (i < lines.length) {
          const l = lines[i];
          if (!l.trim()) {
            // a blank line continues the item only if indented content follows
            const next = lines[i + 1] ?? "";
            if (next.trim() && next.length - next.trimStart().length >= width) {
              body.push("");
              i++;
              continue;
            }
            break;
          }
          if (/^\s{2,}/.test(l)) body.push(l.slice(Math.min(width, l.length - l.trimStart().length)));
          else if (!startsBlock(l) && body[body.length - 1].trim()) body.push(l); // lazy continuation
          else break;
          i++;
        }
        const task = /^\[([ xX])\][ \t]+/.exec(body[0]);
        if (task) body[0] = body[0].slice(task[0].length);
        items.push({ task: !!task, done: task ? task[1] !== " " : undefined, c: blocks(body) });
      }
      out.push({ t: "list", ordered, start: ordered ? parseInt(m[2], 10) : 1, items });
    } else if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = splitRow(line);
      const align: Align[] = splitRow(lines[i + 1]).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null));
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        const cells = splitRow(lines[i++]);
        rows.push(head.map((_, k) => parseInline(cells[k] ?? "")));
      }
      out.push({ t: "table", align: head.map((_, k) => align[k] ?? null), head: head.map(parseInline), rows });
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() && (para.length === 0 || !startsBlock(lines[i]))) {
        if (para.length && lines[i].includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) break;
        para.push(lines[i++]);
      }
      out.push({ t: "para", c: parseInline(para.map((l) => l.replace(/^ +/, "")).join("\n")) });
    }
  }
  return out;
}

// ---- HTML export (escaped, for the download) --------------------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function inlineHtml(c: Inline[]): string {
  return c
    .map((x) => {
      switch (x.t) {
        case "text":
          return esc(x.v);
        case "code":
          return `<code>${esc(x.v)}</code>`;
        case "strong":
          return `<strong>${inlineHtml(x.c)}</strong>`;
        case "em":
          return `<em>${inlineHtml(x.c)}</em>`;
        case "del":
          return `<del>${inlineHtml(x.c)}</del>`;
        case "br":
          return "<br>";
        case "image":
          return x.src ? `<img src="${esc(x.src)}" alt="${esc(x.alt)}">` : esc(x.alt);
        case "link":
          return x.href
            ? `<a href="${esc(x.href)}"${x.title ? ` title="${esc(x.title)}"` : ""} rel="noopener noreferrer nofollow">${inlineHtml(x.c)}</a>`
            : inlineHtml(x.c);
      }
    })
    .join("");
}

export function toHtml(bs: Block[]): string {
  return bs
    .map((b) => {
      switch (b.t) {
        case "heading":
          return `<h${b.level}>${inlineHtml(b.c)}</h${b.level}>`;
        case "para":
          return `<p>${inlineHtml(b.c)}</p>`;
        case "code":
          return `<pre><code${b.lang ? ` class="language-${esc(b.lang)}"` : ""}>${esc(b.v)}</code></pre>`;
        case "quote":
          return `<blockquote>\n${toHtml(b.c)}\n</blockquote>`;
        case "hr":
          return "<hr>";
        case "list": {
          const tag = b.ordered ? "ol" : "ul";
          const start = b.ordered && b.start !== 1 ? ` start="${b.start}"` : "";
          const items = b.items.map((it) => {
            const box = it.task ? `<input type="checkbox" disabled${it.done ? " checked" : ""}> ` : "";
            const inner = it.c.length === 1 && it.c[0].t === "para" ? inlineHtml(it.c[0].c) : toHtml(it.c);
            return `<li>${box}${inner}</li>`;
          });
          return `<${tag}${start}>\n${items.join("\n")}\n</${tag}>`;
        }
        case "table": {
          const cell = (tag: string, c: Inline[], k: number) => `<${tag}${b.align[k] ? ` style="text-align:${b.align[k]}"` : ""}>${inlineHtml(c)}</${tag}>`;
          const head = `<tr>${b.head.map((c, k) => cell("th", c, k)).join("")}</tr>`;
          const rows = b.rows.map((r) => `<tr>${r.map((c, k) => cell("td", c, k)).join("")}</tr>`).join("\n");
          return `<table>\n<thead>${head}</thead>\n<tbody>\n${rows}\n</tbody>\n</table>`;
        }
      }
    })
    .join("\n");
}

export function htmlDocument(title: string, body: string, lang: string, dir: string): string {
  return `<!DOCTYPE html>\n<html lang="${esc(lang)}" dir="${esc(dir)}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
}
