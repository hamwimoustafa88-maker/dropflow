// SPDX-License-Identifier: GPL-3.0-or-later
// JSON utilities on the shared data tree (src/engine/lib/data-tree.ts), which keeps numbers exactly as written and keys in
// order: format / minify / sort keys with the error's line and column, JSON <-> CSV, JSON -> TypeScript types and a small
// JSONPath subset (documented on queryJsonPath).
import {
  type DArray,
  type DNode,
  type DObject,
  isValue,
  obj,
  parseDelimited,
  parseJson,
  tableToTree,
  textOf,
  toTable,
  writeDelimited,
  writeJson,
} from "@/engine/lib/data-tree";

export type JsonProblem = { code: string; line: number; column: number; offset: number };

const WHY: Record<string, string> = {
  "nested too deeply": "deep",
  "expected a key": "key",
  "expected ':'": "colon",
  "expected ',' or '}'": "commaObject",
  "expected ',' or ']'": "commaArray",
  "unexpected character": "char",
  "unterminated string": "string",
  "bad escape": "escape",
  "control character in a string": "control",
  "text after the end": "trailing",
};

/** Line and column (both from 1) of an offset in `text`. Columns count UTF-16 units, as editors do. */
export function lineColumn(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let last = -1;
  for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) {
      line++;
      last = i;
    }
  return { line, column: offset - last };
}

export function readJson(text: string): { node: DNode } | { problem: JsonProblem } {
  if (!text.trim()) return { problem: { code: "empty", line: 1, column: 1, offset: 0 } };
  try {
    return { node: parseJson(text) };
  } catch (e) {
    const m = /: (.+) at (\d+)$/.exec(e instanceof Error ? e.message : "");
    const offset = m ? Math.min(Number(m[2]), text.length) : 0;
    // The reader moves past the bad character before failing on separators; point at it, not after it.
    const at = m && /^expected [',]/.test(m[1]) && offset > 0 ? offset - 1 : offset;
    return { problem: { code: m ? (WHY[m[1]] ?? "char") : "char", offset: at, ...lineColumn(text, at) } };
  }
}

export function sortKeys(node: DNode): DNode {
  if (node.k === "arr") return { k: "arr", i: node.i.map(sortKeys) };
  if (node.k === "obj") return obj([...node.e].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, sortKeys(v)]));
  return node;
}

export type Indent = "2" | "4" | "tab" | "min";

export function formatJson(node: DNode, indent: Indent): string {
  if (indent === "min") return writeJson(node, 0);
  if (indent === "tab") return writeJson(node, 1).replace(/^ +/gm, (m) => "\t".repeat(m.length));
  return writeJson(node, Number(indent));
}

/** Counts for the summary line: objects, arrays, values and the deepest nesting. */
export function jsonStats(node: DNode): { objects: number; arrays: number; values: number; depth: number } {
  const s = { objects: 0, arrays: 0, values: 0, depth: 0 };
  const walk = (n: DNode, d: number) => {
    s.depth = Math.max(s.depth, d);
    if (n.k === "obj") {
      s.objects++;
      n.e.forEach((v) => walk(v, d + 1));
    }
    else if (n.k === "arr") {
      s.arrays++;
      n.i.forEach((v) => walk(v, d + 1));
    }
    else s.values++;
  };
  walk(node, 0);
  return s;
}

// ---- JSON <-> CSV ------------------------------------------------------------------------------------------------------------

/** JSON (records, nested values become dotted columns) to CSV/TSV text; null when the JSON is not table-shaped. */
export function jsonToCsv(node: DNode, sep: string): string | null {
  const t = toTable(node);
  return t ? writeDelimited(t, sep) : null;
}

/** CSV/TSV (header row; `sep` null = detect) to a JSON array of objects. Plain numbers become numbers. */
export function csvToJson(text: string, sep: string | null, indent: Indent): string {
  return formatJson(tableToTree(parseDelimited(text, sep)), indent);
}

// ---- JSON -> TypeScript ---------------------------------------------------------------------------------------------------

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function pascal(s: string): string {
  const words = s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
  const name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  return !name ? "Item" : /^[0-9]/.test(name) ? `T${name}` : name;
}

function singular(s: string): string {
  if (/ies$/i.test(s)) return s.slice(0, -3) + "y";
  if (/(ss|us|is)$/i.test(s)) return s;
  if (/s$/i.test(s) && s.length > 1) return s.slice(0, -1);
  return `${s}Item`;
}

/**
 * TypeScript interfaces describing a JSON sample. Objects in one array are merged: a key missing from some of them becomes
 * optional, different value types become a union. Names come from the keys (PascalCase), made unique with a number.
 */
export function jsonToTypeScript(node: DNode, rootName = "Root", opts: { exported?: boolean; useType?: boolean } = {}): string {
  const out: string[] = [];
  const used = new Set<string>();
  const kw = opts.exported ? "export " : "";
  const reserve = (hint: string) => {
    const base = pascal(hint);
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}${n}`;
    used.add(name);
    return name;
  };
  const typeFor = (values: DNode[], hint: string): string => {
    const parts = new Set<string>();
    for (const v of values) if (isValue(v)) parts.add(v.k === "null" ? "null" : v.k === "bool" ? "boolean" : v.k === "num" ? "number" : "string");
    const objs = values.filter((v): v is DObject => v.k === "obj");
    const arrs = values.filter((v): v is DArray => v.k === "arr");
    if (objs.length) parts.add(shape(objs, hint));
    if (arrs.length) {
      const items = arrs.flatMap((a) => a.i);
      const inner = items.length ? typeFor(items, singular(hint)) : "unknown";
      parts.add(inner.includes(" | ") ? `(${inner})[]` : `${inner}[]`);
    }
    return [...parts].join(" | ") || "unknown";
  };
  const shape = (objs: DObject[], hint: string): string => {
    const name = reserve(hint);
    const slot = out.length;
    out.push("");
    const keys: string[] = [];
    for (const o of objs) for (const k of o.e.keys()) if (!keys.includes(k)) keys.push(k);
    const lines = keys.map((k) => {
      const present = objs.filter((o) => o.e.has(k));
      const optional = present.length < objs.length ? "?" : "";
      const t = typeFor(present.map((o) => o.e.get(k)!), k);
      return `  ${IDENT.test(k) ? k : JSON.stringify(k)}${optional}: ${t};`;
    });
    out[slot] = opts.useType ? `${kw}type ${name} = {\n${lines.join("\n")}\n};` : `${kw}interface ${name} {\n${lines.join("\n")}\n}`;
    return name;
  };
  const top = typeFor([node], rootName);
  if (node.k !== "obj") out.unshift(`${kw}type ${reserve(rootName)} = ${top};`);
  return out.join("\n\n") + "\n";
}

// ---- JSONPath (subset) ------------------------------------------------------------------------------------------------------

export type PathHit = { path: string; value: DNode };

type Step =
  | { t: "name"; names: string[] }
  | { t: "all" }
  | { t: "index"; idx: number[] }
  | { t: "slice"; start?: number; end?: number; step: number }
  | { t: "filter"; field: string[]; op?: string; lit?: DNode }
  | { t: "deep"; inner: Step };

/**
 * A documented subset of JSONPath (RFC 9535 syntax):
 *   $ root · .name / ['name'] / ["name"] · .* / [*] · [0] / [-1] · [0,2] / ['a','b'] · [start:end:step] ·
 *   ..name / ..* (any depth) · [?(@.field)] (has the field) · [?(@.a.b <op> literal)] with == != < <= > >= and a
 *   number, 'text', "text", true, false or null.
 * No functions, no && / ||, no script expressions. Throws Error("syntax:<offset>") on anything else.
 */
export function parsePath(path: string): Step[] {
  let i = 0;
  const s = path.trim();
  const steps: Step[] = [];
  const fail = (): never => {
    throw new Error(`syntax:${i}`);
  };
  const ws = () => {
    while (s[i] === " ") i++;
  };
  const quoted = (): string => {
    const q = s[i++];
    let out = "";
    while (i < s.length && s[i] !== q) {
      if (s[i] === "\\" && i + 1 < s.length) i++;
      out += s[i++];
    }
    if (s[i++] !== q) fail();
    return out;
  };
  const int = (): number | undefined => {
    const m = /^-?\d+/.exec(s.slice(i));
    if (!m) return undefined;
    i += m[0].length;
    return Number(m[0]);
  };
  const literal = (): DNode => {
    ws();
    if (s[i] === "'" || s[i] === '"') return { k: "str", v: quoted() };
    const m = /^(true|false|null|-?\d+(\.\d+)?([eE][-+]?\d+)?)/.exec(s.slice(i));
    if (!m) fail();
    i += m![0].length;
    const w = m![0];
    return w === "null" ? { k: "null" } : w === "true" || w === "false" ? { k: "bool", v: w === "true" } : { k: "num", v: w };
  };
  const bracket = (): Step => {
    i++; // [
    ws();
    let step: Step;
    if (s[i] === "*") {
      i++;
      step = { t: "all" };
    } else if (s[i] === "?") {
      i++;
      ws();
      const paren = s[i] === "(";
      if (paren) i++;
      ws();
      if (s[i++] !== "@") fail();
      const field: string[] = [];
      while (s[i] === "." || s[i] === "[") {
        if (s[i] === ".") {
          i++;
          const m = /^[A-Za-z_$\u0080-\uFFFF][\w$\u0080-\uFFFF-]*/.exec(s.slice(i));
          if (!m) fail();
          field.push(m![0]);
          i += m![0].length;
        } else {
          i++;
          ws();
          if (s[i] !== "'" && s[i] !== '"') fail();
          field.push(quoted());
          ws();
          if (s[i++] !== "]") fail();
        }
      }
      ws();
      const op = /^(==|!=|<=|>=|<|>)/.exec(s.slice(i))?.[0];
      let lit: DNode | undefined;
      if (op) {
        i += op.length;
        lit = literal();
      }
      ws();
      if (paren && s[i++] !== ")") fail();
      step = { t: "filter", field, op, lit };
    } else if (s[i] === "'" || s[i] === '"') {
      const names = [quoted()];
      ws();
      while (s[i] === ",") {
        i++;
        ws();
        if (s[i] !== "'" && s[i] !== '"') fail();
        names.push(quoted());
        ws();
      }
      step = { t: "name", names };
    } else {
      const a = int();
      ws();
      if (s[i] === ":") {
        i++;
        ws();
        const end = int();
        ws();
        let stepN = 1;
        if (s[i] === ":") {
          i++;
          ws();
          stepN = int() ?? 1;
        }
        if (stepN === 0) fail();
        step = { t: "slice", start: a, end, step: stepN };
      } else {
        if (a === undefined) fail();
        const idx = [a!];
        while (s[i] === ",") {
          i++;
          ws();
          const b = int();
          if (b === undefined) fail();
          idx.push(b!);
          ws();
        }
        step = { t: "index", idx };
      }
    }
    ws();
    if (s[i++] !== "]") fail();
    return step;
  };
  const dotName = (): Step => {
    if (s[i] === "*") {
      i++;
      return { t: "all" };
    }
    const m = /^[A-Za-z_$\u0080-\uFFFF][\w$\u0080-\uFFFF-]*/.exec(s.slice(i));
    if (!m) fail();
    i += m![0].length;
    return { t: "name", names: [m![0]] };
  };
  if (s[i] !== "$") fail();
  i++;
  while (i < s.length) {
    if (s.startsWith("..", i)) {
      i += 2;
      steps.push({ t: "deep", inner: s[i] === "[" ? bracket() : dotName() });
    } else if (s[i] === ".") {
      i++;
      steps.push(dotName());
    } else if (s[i] === "[") steps.push(bracket());
    else fail();
  }
  return steps;
}

function children(n: DNode, at: string): PathHit[] {
  if (n.k === "arr") return n.i.map((v, i) => ({ path: `${at}[${i}]`, value: v }));
  if (n.k === "obj") return [...n.e].map(([k, v]) => ({ path: childPath(at, k), value: v }));
  return [];
}

const childPath = (at: string, k: string) => (IDENT.test(k) ? `${at}.${k}` : `${at}[${JSON.stringify(k).replace(/^"|"$/g, "'")}]`);

function compare(a: DNode, op: string, b: DNode): boolean {
  if (a.k === "num" && b.k === "num") {
    const x = Number(a.v);
    const y = Number(b.v);
    return op === "==" ? x === y : op === "!=" ? x !== y : op === "<" ? x < y : op === "<=" ? x <= y : op === ">" ? x > y : x >= y;
  }
  const same = a.k === b.k && (!isValue(a) || !isValue(b) || textOf(a) === textOf(b));
  if (op === "==") return isValue(a) && same;
  if (op === "!=") return !(isValue(a) && same);
  if (a.k === "str" && b.k === "str") return op === "<" ? a.v < b.v : op === "<=" ? a.v <= b.v : op === ">" ? a.v > b.v : a.v >= b.v;
  return false;
}

function apply(step: Step, hits: PathHit[]): PathHit[] {
  const out: PathHit[] = [];
  for (const h of hits) {
    const n = h.value;
    switch (step.t) {
      case "all":
        out.push(...children(n, h.path));
        break;
      case "name":
        if (n.k === "obj") for (const k of step.names) if (n.e.has(k)) out.push({ path: childPath(h.path, k), value: n.e.get(k)! });
        break;
      case "index":
        if (n.k === "arr")
          for (const raw of step.idx) {
            const i = raw < 0 ? n.i.length + raw : raw;
            if (i >= 0 && i < n.i.length) out.push({ path: `${h.path}[${i}]`, value: n.i[i] });
          }
        break;
      case "slice":
        if (n.k === "arr") {
          const len = n.i.length;
          const norm = (x: number) => (x < 0 ? Math.max(0, len + x) : Math.min(len, x));
          if (step.step > 0) {
            const a = norm(step.start ?? 0);
            const b = norm(step.end ?? len);
            for (let i = a; i < b; i += step.step) out.push({ path: `${h.path}[${i}]`, value: n.i[i] });
          } else {
            const a = step.start === undefined ? len - 1 : Math.min(len - 1, step.start < 0 ? len + step.start : step.start);
            const b = step.end === undefined ? -1 : step.end < 0 ? Math.max(-1, len + step.end) : step.end;
            for (let i = a; i > b; i += step.step) out.push({ path: `${h.path}[${i}]`, value: n.i[i] });
          }
        }
        break;
      case "filter":
        for (const c of children(n, h.path)) {
          let v: DNode | undefined = c.value;
          for (const f of step.field) v = v && v.k === "obj" ? v.e.get(f) : undefined;
          if (v === undefined) continue;
          if (!step.op || compare(v, step.op, step.lit!)) out.push(c);
        }
        break;
      case "deep": {
        const all: PathHit[] = [];
        const walk = (x: PathHit) => {
          all.push(x);
          for (const c of children(x.value, x.path)) walk(c);
        };
        walk(h);
        out.push(...apply(step.inner, all));
        break;
      }
    }
  }
  return out;
}

export function queryJsonPath(root: DNode, path: string): PathHit[] {
  return parsePath(path).reduce((hits, step) => apply(step, hits), [{ path: "$", value: root }] as PathHit[]);
}
