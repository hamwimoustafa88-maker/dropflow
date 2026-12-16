// SPDX-License-Identifier: GPL-3.0-or-later
// A readable-SQL formatter (own tokenizer): keywords in capitals, each main clause on its own line, list items and AND/OR
// conditions on their own indented lines, sub-queries indented. Strings, quoted names and comments are kept byte for byte.
// It formats; it does not check that the SQL is valid for any database.

type Tok = { t: "word" | "string" | "ident" | "number" | "op" | "punct" | "comment" | "lineComment" | "param"; v: string };

export const SQL_KEYWORDS = new Set(
  (
    "select from where and or not in is null like ilike between exists as on join inner left right full outer cross natural using " +
    "group by order having limit offset fetch first next rows row only union all intersect except distinct insert into values update set " +
    "delete create table view index unique primary key foreign references drop alter add column constraint default check if " +
    "case when then else end asc desc with recursive returning over partition window filter within cast true false " +
    "begin commit rollback transaction grant revoke truncate replace merge matched conflict do nothing lateral any some " +
    "count sum avg min max coalesce nullif lower upper trim substring extract interval date time timestamp current_date " +
    "current_timestamp int integer bigint smallint varchar char text boolean numeric decimal real float double precision serial top"
  ).split(" "),
);

const FUNCS = new Set("count sum avg min max coalesce nullif lower upper trim substring extract cast replace any some exists over filter".split(" "));

// Multi-word keywords merged into one token (longest first).
const PHRASES = [
  "left outer join", "right outer join", "full outer join", "insert into", "delete from", "group by", "order by", "partition by",
  "union all", "left join", "right join", "full join", "inner join", "cross join", "natural join", "on conflict", "select distinct",
].map((p) => p.split(" "));

const CLAUSES = new Set([
  "select", "select distinct", "from", "where", "group by", "order by", "having", "limit", "offset", "union", "union all",
  "intersect", "except", "insert into", "values", "update", "set", "delete from", "returning", "with", "window", "fetch",
  "join", "left join", "right join", "full join", "inner join", "cross join", "natural join", "left outer join",
  "right outer join", "full outer join", "on conflict",
]);
const LIST_CLAUSES = new Set(["select", "select distinct", "set", "group by", "order by", "returning", "values"]);
const SET_OPS = new Set(["union", "union all", "intersect", "except"]);

export function tokenizeSql(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const start = i;
    if (c === "-" && s[i + 1] === "-") {
      const j = s.indexOf("\n", i);
      i = j < 0 ? s.length : j;
      out.push({ t: "lineComment", v: s.slice(start, i).trimEnd() });
    } else if (c === "/" && s[i + 1] === "*") {
      const j = s.indexOf("*/", i + 2);
      i = j < 0 ? s.length : j + 2;
      out.push({ t: "comment", v: s.slice(start, i) });
    } else if (c === "'" || c === '"' || c === "`") {
      i++;
      while (i < s.length) {
        if (s[i] === c && s[i + 1] === c) i += 2;
        else if (s[i] === c) break;
        else i++;
      }
      i++;
      out.push({ t: c === "'" ? "string" : "ident", v: s.slice(start, i) });
    } else if (c === "[") {
      const j = s.indexOf("]", i);
      i = j < 0 ? s.length : j + 1;
      out.push({ t: "ident", v: s.slice(start, i) });
    } else if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(s[i + 1] ?? ""))) {
      const m = /^(\d*\.?\d+([eE][-+]?\d+)?|\d+\.)/.exec(s.slice(i))!;
      i += m[0].length;
      out.push({ t: "number", v: m[0] });
    } else if ((c === "?" || c === "$" || c === "@" || c === ":") && /[\w$]/.test(s[i + 1] ?? "") && !(c === ":" && s[i - 1] === ":")) {
      i++;
      while (i < s.length && /[\w$]/.test(s[i])) i++;
      out.push({ t: "param", v: s.slice(start, i) });
    } else if (/[\p{L}_]/u.test(c)) {
      while (i < s.length && /[\p{L}\p{N}_$]/u.test(s[i])) i++;
      out.push({ t: "word", v: s.slice(start, i) });
    } else {
      const two = s.slice(i, i + 2);
      if (["<=", ">=", "<>", "!=", "||", "::", ":=", "=>", "->"].includes(two)) {
        i += 2;
        out.push({ t: "op", v: two });
      } else {
        i++;
        out.push({ t: "(),;.".includes(c) ? "punct" : "op", v: c });
      }
    }
  }
  return out;
}

function mergePhrases(toks: Tok[]): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < toks.length; i++) {
    const hit = PHRASES.find((p) => p.every((w, k) => toks[i + k]?.t === "word" && toks[i + k].v.toLowerCase() === w));
    if (hit) {
      out.push({ t: "word", v: toks.slice(i, i + hit.length).map((x) => x.v).join(" ") });
      i += hit.length - 1;
    } else out.push(toks[i]);
  }
  return out;
}

export function formatSql(src: string, opts: { indent?: string; upper?: boolean } = {}): string {
  const IND = opts.indent ?? "  ";
  const upper = opts.upper ?? true;
  const toks = mergePhrases(tokenizeSql(src));
  let out = "";
  let lineIndent = 0;
  let atLineStart = true;
  let base = 0;
  let clause = "";
  let between = false;
  const stack: { sub: boolean; prevBase: number; openIndent: number }[] = [];
  const statementLevel = () => !stack.length || stack[stack.length - 1].sub;

  const newline = (indent: number) => {
    out = out.replace(/[ \t]+$/, "");
    if (out.length) out += "\n";
    out += IND.repeat(indent);
    lineIndent = indent;
    atLineStart = true;
  };
  const emit = (text: string, space = true) => {
    if (!atLineStart && space) out += " ";
    out += text;
    atLineStart = false;
  };
  const word = (v: string) => {
    const lower = v.toLowerCase();
    return SQL_KEYWORDS.has(lower) || lower.includes(" ") ? (upper ? v.toUpperCase().replace(/\s+/g, " ") : lower) : v;
  };

  let prev: Tok | undefined;
  let unary = false;
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k];
    const wasUnary = unary;
    unary = false;
    const lower = tk.v.toLowerCase();
    const prevWord = prev?.t === "word" ? prev.v.toLowerCase() : "";
    if (tk.t === "word" && CLAUSES.has(lower) && statementLevel()) {
      if (SET_OPS.has(lower)) {
        newline(base);
        emit(word(tk.v));
        newline(base);
      } else {
        if (out.length && !(atLineStart && lineIndent === base)) newline(base);
        emit(word(tk.v));
        if (LIST_CLAUSES.has(lower)) newline(base + 1);
      }
      clause = lower;
      between = false;
    } else if (tk.t === "word" && (lower === "and" || lower === "or") && statementLevel() && !(lower === "and" && between)) {
      newline(base + 1);
      emit(word(tk.v));
    } else if (tk.t === "punct" && tk.v === ",") {
      out = out.replace(/[ \t]+$/, "");
      emit(",", false);
      if (statementLevel() && clause) newline(base + 1);
    } else if (tk.t === "punct" && tk.v === ";") {
      emit(";", false);
      out += "\n";
      newline(0);
      base = 0;
      clause = "";
      stack.length = 0;
    } else if (tk.t === "punct" && tk.v === "(") {
      const next = toks[k + 1];
      const sub = next?.t === "word" && ["select", "select distinct", "with"].includes(next.v.toLowerCase());
      const tight = prev && ((prev.t === "word" && (!SQL_KEYWORDS.has(prevWord) || FUNCS.has(prevWord))) || prev.t === "ident");
      emit("(", !tight);
      stack.push({ sub, prevBase: base, openIndent: lineIndent });
      if (sub) base = lineIndent + 1;
    } else if (tk.t === "punct" && tk.v === ")") {
      const top = stack.pop();
      if (top?.sub) {
        newline(top.openIndent);
        base = top.prevBase;
        clause = "";
        emit(")");
      } else emit(")", false);
    } else if (tk.t === "punct" && tk.v === ".") {
      emit(".", false);
    } else if (tk.t === "op" && tk.v === "::") {
      emit("::", false);
    } else if (tk.t === "lineComment") {
      emit(tk.v);
      newline(lineIndent);
    } else {
      const glue = prev?.t === "punct" && (prev.v === "(" || prev.v === ".") ? false : prev?.t === "op" && prev.v === "::" ? false : !wasUnary;
      unary =
        tk.t === "op" &&
        (tk.v === "-" || tk.v === "+") &&
        (!prev || prev.t === "op" || (prev.t === "punct" && prev.v !== ")") || (prev.t === "word" && SQL_KEYWORDS.has(prevWord) && !FUNCS.has(prevWord)));
      emit(tk.t === "word" ? word(tk.v) : tk.v, glue);
      prev = tk;
      if (tk.t === "word" && lower === "between") between = true;
      else if (tk.t === "word" && lower === "and") between = false;
      continue;
    }
    prev = tk;
  }
  return out.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
