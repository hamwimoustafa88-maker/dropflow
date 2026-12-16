// SPDX-License-Identifier: GPL-3.0-or-later
// A CSS minifier that only does what is always safe: removes comments (keeps /*! licence */ ones), collapses whitespace,
// and drops it next to { } ; , and after ':' outside selectors-with-pseudo cases. Strings and url(...) are copied as
// written. It never touches spaces around + - * / (calc() needs them) or before ':' (`a :hover` differs from `a:hover`).
// JavaScript is not offered: removing whitespace from JS safely needs a full parser (regex literals, automatic semicolons).

export function minifyCss(src: string): string {
  let out = "";
  let i = 0;
  let pendingSpace = false;
  const n = src.length;
  const last = () => out[out.length - 1] ?? "";
  const put = (s: string) => {
    if (pendingSpace) {
      const a = last();
      const b = s[0];
      if (out && !"{};,>(".includes(a) && !"{};,)!".includes(b) && a !== ":") out += " ";
      pendingSpace = false;
    }
    out += s;
  };
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      if (src[i + 2] === "!") put(src.slice(i, stop));
      else pendingSpace = true; // a comment separates tokens: `0/**/auto` must not become `0auto`
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      put(src.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    if (/^url\(/i.test(src.slice(i, i + 4))) {
      // unquoted url(...) may hold characters that look like syntax; copy it whole
      const end = src.indexOf(")", i);
      const stop = end < 0 ? n : end + 1;
      put(src.slice(i, stop));
      i = stop;
      continue;
    }
    if (/\s/.test(c)) {
      pendingSpace = true;
      i++;
      continue;
    }
    if ("{};,".includes(c)) {
      pendingSpace = false;
      if (c === "}" && last() === ";") out = out.slice(0, -1); // last semicolon of a block
      out += c;
      i++;
      continue;
    }
    if (c === ">" && pendingSpace) pendingSpace = false; // `a > b` -> `a>b`
    put(c);
    i++;
    if (c === ">") while (/\s/.test(src[i] ?? "")) i++;
  }
  return out.trim();
}
