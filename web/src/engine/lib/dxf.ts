// SPDX-License-Identifier: GPL-3.0-or-later
// DXF drawings in the browser: DropFlow's own reader for ASCII DXF (R12 through 2018), the flattened scene (blocks, layers, colours,
// curves, text) and the SVG writer. A line-by-line port of the Windows code in src/DropFlow.Engines.Pdf/Cad (DxfReader, DxfScene,
// DxfText, Aci, CadLayout, CadSvgWriter): keep them in step. Both are tested on the same files, tests/samples/dxf.

/** An expected failure with a stable code (the UI shows app.err.<code>). */
export class DxfError extends Error {
  constructor(readonly code: "dxfBinary" | "dxfInvalid" | "dxfEmpty" | "dxfTooComplex", message: string) {
    super(message);
    this.name = "DxfError";
  }
}

// ------------------------------------------------------------------------------------------------------------------ reading

export interface DxfGroup {
  code: number;
  value: string;
}

function num(value: string): number {
  const v = Number(value.trim());
  return Number.isFinite(v) ? v : 0;
}

function int(value: string): number {
  const t = value.trim();
  if (/^[+-]?\d+$/.test(t)) return Number.parseInt(t, 10);
  return Math.trunc(Math.max(-2147483648, Math.min(2147483647, num(t))));
}

export class DxfEntity {
  readonly children: DxfEntity[] = [];
  constructor(readonly type: string, readonly groups: DxfGroup[]) {}

  has(code: number): boolean {
    return this.groups.some((g) => g.code === code);
  }
  str(code: number, fallback = ""): string {
    const g = this.groups.find((x) => x.code === code);
    return g ? g.value : fallback;
  }
  num(code: number, fallback = 0): number {
    const g = this.groups.find((x) => x.code === code);
    return g ? num(g.value) : fallback;
  }
  int(code: number, fallback = 0): number {
    const g = this.groups.find((x) => x.code === code);
    return g ? int(g.value) : fallback;
  }
  all(code: number): number[] {
    return this.groups.filter((g) => g.code === code).map((g) => num(g.value));
  }
}

export interface DxfLayer {
  name: string;
  color: number;
  trueColor?: number;
  off: boolean;
  frozen: boolean;
  lineWeight: number;
}

export interface DxfBlock {
  name: string;
  baseX: number;
  baseY: number;
  entities: DxfEntity[];
  external: boolean;
}

export interface DxfDocument {
  version: string;
  codePage: string;
  insUnits: number;
  extMin?: [number, number];
  extMax?: [number, number];
  layers: Map<string, DxfLayer>; // keys upper-cased (names are case-insensitive)
  blocks: Map<string, DxfBlock>; // keys upper-cased
  entities: DxfEntity[];
}

const BINARY_SENTINEL = "AutoCAD Binary DXF";

function startsWithAscii(bytes: Uint8Array, text: string): boolean {
  if (bytes.length < text.length) return false;
  for (let i = 0; i < text.length; i++) if (bytes[i] !== text.charCodeAt(i)) return false;
  return true;
}

function headerValue(text: string, name: string): string {
  const at = text.indexOf(name);
  if (at < 0) return "";
  const lines = text.slice(at + name.length).split("\n", 3);
  return lines.length >= 3 ? lines[2].trim() : "";
}

const CODE_PAGE_LABELS: Record<string, string> = { "874": "windows-874", "932": "shift_jis", "936": "gbk", "949": "euc-kr", "950": "big5" };

/** "ANSI_1256" to a TextDecoder label; unknown names give windows-1252 (AutoCAD's default). */
export function codePageLabel(name: string): string {
  const upper = name.toUpperCase();
  if (upper === "UTF8" || upper === "UTF-8") return "utf-8";
  const m = /^ANSI_(\d+)$/.exec(upper);
  if (m) {
    const label = CODE_PAGE_LABELS[m[1]] ?? `windows-${m[1]}`;
    try {
      new TextDecoder(label);
      return label;
    } catch {
      /* unknown: fall through */
    }
  }
  return "windows-1252";
}

/** Decodes the bytes: binary refused, R2007+ (AC1021) UTF-8, older files UTF-8 when valid, else the code page $DWGCODEPAGE names. */
export function decodeDxf(bytes: Uint8Array): string {
  if (startsWithAscii(bytes, BINARY_SENTINEL))
    throw new DxfError("dxfBinary", "This is a binary DXF file. Save it again as ASCII DXF (any version from R12 to 2018).");
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder("utf-8").decode(bytes.subarray(3));
  const latin = new TextDecoder("latin1").decode(bytes.subarray(0, 64 * 1024));
  const version = headerValue(latin, "$ACADVER").toUpperCase();
  if (version >= "AC1021") return new TextDecoder("utf-8").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // a legacy code page, named by the header
  }
  return new TextDecoder(codePageLabel(headerValue(latin, "$DWGCODEPAGE"))).decode(bytes);
}

/** Splits text into groups. A code line that is not a number means the file is not ASCII DXF. */
export function dxfGroups(text: string): DxfGroup[] {
  const lines = text.split("\n");
  const groups: DxfGroup[] = [];
  let i = 0;
  while (i < lines.length && lines[i].trim().length === 0) i++;
  for (; i + 1 < lines.length; i += 2) {
    const codeText = lines[i].trim();
    if (codeText.length === 0 && i + 2 >= lines.length) break;
    if (!/^[+-]?\d+$/.test(codeText)) throw new DxfError("dxfInvalid", `Not an ASCII DXF file (line ${i + 1} should be a group code).`);
    const code = Number.parseInt(codeText, 10);
    const raw = lines[i + 1].replace(/\r$/, "");
    groups.push({ code, value: code === 1 || code === 3 ? raw : raw.trim() });
    if (code === 0 && raw.trim() === "EOF") break;
  }
  if (groups.length === 0 || !groups.some((g) => g.code === 0 && g.value === "SECTION"))
    throw new DxfError("dxfInvalid", "Not an ASCII DXF file (no SECTION found).");
  return groups;
}

export function readDxf(bytes: Uint8Array): DxfDocument {
  return parseDxf(dxfGroups(decodeDxf(bytes)));
}

export function parseDxf(groups: DxfGroup[]): DxfDocument {
  const doc: DxfDocument = { version: "", codePage: "", insUnits: 0, layers: new Map(), blocks: new Map(), entities: [] };
  let i = 0;
  while (i < groups.length) {
    if (!(groups[i].code === 0 && groups[i].value === "SECTION")) {
      i++;
      continue;
    }
    const name = i + 1 < groups.length && groups[i + 1].code === 2 ? groups[i + 1].value.toUpperCase() : "";
    let end = i + 2;
    while (end < groups.length && !(groups[end].code === 0 && groups[end].value === "ENDSEC")) end++;
    const body = groups.slice(Math.min(i + 2, groups.length), Math.max(i + 2, end));
    if (name === "HEADER") readHeader(doc, body);
    else if (name === "TABLES") readTables(doc, body);
    else if (name === "BLOCKS") readBlocks(doc, body);
    else if (name === "ENTITIES") doc.entities.push(...nest(split(body)));
    i = end + 1;
  }
  return doc;
}

function readHeader(doc: DxfDocument, body: DxfGroup[]): void {
  for (let i = 0; i < body.length; i++) {
    if (body[i].code !== 9) continue;
    const name = body[i].value;
    const values: DxfGroup[] = [];
    for (let j = i + 1; j < body.length && body[j].code !== 9; j++) values.push(body[j]);
    const coord = (code: number) => {
      const g = values.find((v) => v.code === code);
      return g ? num(g.value) : 0;
    };
    const first = values[0]?.value ?? "";
    if (name === "$ACADVER") doc.version = first;
    else if (name === "$DWGCODEPAGE") doc.codePage = first;
    else if (name === "$INSUNITS") doc.insUnits = values[0] ? int(first) : 0;
    else if (name === "$EXTMIN") doc.extMin = [coord(10), coord(20)];
    else if (name === "$EXTMAX") doc.extMax = [coord(10), coord(20)];
  }
}

function readTables(doc: DxfDocument, body: DxfGroup[]): void {
  for (const record of split(body)) {
    if (record.type !== "LAYER") continue;
    const name = record.str(2, "0");
    const color = record.int(62, 7);
    const flags = record.int(70);
    const abs = Math.abs(color);
    doc.layers.set(name.toUpperCase(), {
      name,
      color: abs === 0 || abs > 255 ? 7 : abs,
      trueColor: record.has(420) ? record.int(420) & 0xffffff : undefined,
      off: color < 0,
      frozen: (flags & 1) !== 0,
      lineWeight: record.int(370, -3),
    });
  }
}

function readBlocks(doc: DxfDocument, body: DxfGroup[]): void {
  const records = split(body);
  for (let i = 0; i < records.length; i++) {
    if (records[i].type !== "BLOCK") continue;
    const header = records[i];
    const entities: DxfEntity[] = [];
    let j = i + 1;
    for (; j < records.length && records[j].type !== "ENDBLK"; j++) entities.push(records[j]);
    const name = header.str(2, header.str(3));
    const external = (header.int(70) & (4 | 32)) !== 0;
    if (name.length > 0) doc.blocks.set(name.toUpperCase(), { name, baseX: header.num(10), baseY: header.num(20), entities: nest(entities), external });
    i = j;
  }
}

function split(body: DxfGroup[]): DxfEntity[] {
  const records: DxfEntity[] = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i].code !== 0) continue;
    const groups: DxfGroup[] = [];
    let j = i + 1;
    for (; j < body.length && body[j].code !== 0; j++) groups.push(body[j]);
    records.push(new DxfEntity(body[i].value.toUpperCase(), groups));
    i = j - 1;
  }
  return records;
}

/** Moves VERTEX entities under their POLYLINE and ATTRIB entities under their INSERT; drops SEQEND. */
function nest(flat: DxfEntity[]): DxfEntity[] {
  const result: DxfEntity[] = [];
  for (let i = 0; i < flat.length; i++) {
    const e = flat[i];
    if (e.type === "SEQEND" || e.type === "VERTEX" || e.type === "ATTRIB") continue;
    result.push(e);
    const child = e.type === "POLYLINE" ? "VERTEX" : e.type === "INSERT" ? "ATTRIB" : null;
    if (!child) continue;
    while (i + 1 < flat.length && flat[i + 1].type === child) e.children.push(flat[++i]);
    if (i + 1 < flat.length && flat[i + 1].type === "SEQEND") i++;
  }
  return result;
}

// ------------------------------------------------------------------------------------------------------------------ text

function unicodeEscapes(s: string): string {
  if (!/\\[UuMm]\+/.test(s)) return s;
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && i + 6 < s.length && (s[i + 1] === "U" || s[i + 1] === "u") && s[i + 2] === "+" && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 3, i + 7))) {
      const cp = Number.parseInt(s.slice(i + 3, i + 7), 16);
      out += cp >= 0xd800 && cp <= 0xdfff ? "�" : String.fromCharCode(cp);
      i += 6;
      continue;
    }
    if (s[i] === "\\" && i + 7 < s.length && (s[i + 1] === "M" || s[i + 1] === "m") && s[i + 2] === "+") {
      i += 7;
      continue;
    }
    out += s[i];
  }
  return out;
}

function percentCodes(s: string): string {
  if (!s.includes("%%")) return s;
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "%" || i + 2 >= s.length || s[i + 1] !== "%") {
      out += s[i];
      continue;
    }
    const c = s[i + 2].toLowerCase();
    const symbol = ({ d: "°", c: "Ø", p: "±", "%": "%" } as Record<string, string>)[c];
    if (symbol !== undefined) {
      out += symbol;
      i += 2;
    } else if (c === "u" || c === "o" || c === "k") i += 2;
    else if (/\d/.test(c) && i + 4 < s.length && /^\d{3}$/.test(s.slice(i + 2, i + 5))) {
      out += String.fromCharCode(Number.parseInt(s.slice(i + 2, i + 5), 10));
      i += 4;
    } else out += "%";
  }
  return out;
}

/** A TEXT/ATTRIB value: %% codes and \U+XXXX escapes. */
export function plainText(value: string): string {
  return percentCodes(unicodeEscapes(value));
}

/** An MTEXT value as lines: formatting removed, \P paragraphs split, stacked fractions as a/b. */
export function mtextLines(value: string): string[] {
  const s = unicodeEscapes(value);
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "{" || c === "}") continue;
    if (c !== "\\" || i + 1 >= s.length) {
      out += c;
      continue;
    }
    const code = s[++i];
    if (code === "P" || code === "X" || code === "N") out += "\n";
    else if (code === "~") out += " ";
    else if (code === "\\" || code === "{" || code === "}") out += code;
    else if ("LlOoKk".includes(code)) {
      /* underline / overline / strike-through toggles */
    } else if (code === "S") {
      let end = s.indexOf(";", i + 1);
      if (end < 0) end = s.length;
      out += s.slice(i + 1, end).replace(/\^/g, "/").replace(/#/g, "/");
      i = end;
    } else if ("ACcfFHQTWp".includes(code)) {
      const end = s.indexOf(";", i + 1);
      i = end < 0 ? s.length : end;
    } else out += code;
  }
  return percentCodes(out).split("\n");
}

// ------------------------------------------------------------------------------------------------------------------ colours

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export const BLACK: Rgb = { r: 0, g: 0, b: 0 };

export function rgbFromInt(v: number): Rgb {
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}

export function hex(c: Rgb): string {
  return "#" + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, "0")).join("");
}

const ACI: Rgb[] = (() => {
  const t: Rgb[] = new Array(256);
  const fixed = [0x000000, 0xff0000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff, 0x000000, 0x414141, 0x808080];
  fixed.forEach((v, i) => (t[i] = rgbFromInt(v)));
  const value = [255, 189, 129, 104, 79];
  const pale = [170, 126, 86, 69, 53];
  for (let i = 10; i <= 249; i++) {
    const hue = Math.floor((i - 10) / 10) * 15;
    const step = Math.floor((i % 10) / 2);
    const max = value[step];
    const min = i % 2 === 0 ? 0 : pale[step];
    const peak = (centre: number) => {
      const d = Math.abs(((((hue - centre) % 360) + 540) % 360) - 180);
      return d <= 60 ? 1 : d >= 120 ? 0 : (120 - d) / 60;
    };
    const ch = (centre: number) => Math.floor(min + (max - min) * peak(centre));
    t[i] = { r: ch(0), g: ch(120), b: ch(240) };
  }
  [0x33, 0x50, 0x69, 0x82, 0xbe, 0xff].forEach((grey, i) => (t[250 + i] = { r: grey, g: grey, b: grey }));
  return t;
})();

/** The AutoCAD Color Index; 7 (black or white) is black on DropFlow's white paper. */
export function aciColor(index: number): Rgb {
  return index >= 1 && index <= 255 ? ACI[index] : BLACK;
}

// ------------------------------------------------------------------------------------------------------------------ geometry

export interface Pt {
  x: number;
  y: number;
}

/** x' = a x + c y + e, y' = b x + d y + f */
export interface Affine {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export const IDENTITY: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const translate = (x: number, y: number): Affine => ({ a: 1, b: 0, c: 0, d: 1, e: x, f: y });
const scaleBy = (x: number, y: number): Affine => ({ a: x, b: 0, c: 0, d: y, e: 0, f: 0 });
function rotate(degrees: number): Affine {
  const r = (degrees * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { a: c, b: s, c: -s, d: c, e: 0, f: 0 };
}
/** outer ∘ inner (not named "then": a module exporting then is a thenable and never finishes importing) */
export function compose(o: Affine, i: Affine): Affine {
  return {
    a: o.a * i.a + o.c * i.b,
    b: o.b * i.a + o.d * i.b,
    c: o.a * i.c + o.c * i.d,
    d: o.b * i.c + o.d * i.d,
    e: o.a * i.e + o.c * i.f + o.e,
    f: o.b * i.e + o.d * i.f + o.f,
  };
}
export const apply = (m: Affine, x: number, y: number): Pt => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
const vector = (m: Affine, x: number, y: number): Pt => ({ x: m.a * x + m.c * y, y: m.b * x + m.d * y });
const det = (m: Affine) => m.a * m.d - m.b * m.c;
const scaleFactor = (m: Affine) => Math.sqrt(Math.abs(det(m)));
function isSimilarity(m: Affine): boolean {
  const tol = 1e-9 * Math.max(1, Math.abs(m.a) + Math.abs(m.b) + Math.abs(m.c) + Math.abs(m.d));
  return (Math.abs(m.a - m.d) < tol && Math.abs(m.b + m.c) < tol) || (Math.abs(m.a + m.d) < tol && Math.abs(m.b - m.c) < tol);
}

/** The object coordinate system of extrusion (nx, ny, nz) seen from above (the DXF "arbitrary axis" rule). */
export function ocs(nx: number, ny: number, nz: number, elevation = 0): Affine {
  const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (len < 1e-12 || (Math.abs(nx) < 1e-12 && Math.abs(ny) < 1e-12 && nz > 0)) return IDENTITY;
  nx /= len;
  ny /= len;
  nz /= len;
  let ax: number, ay: number, az: number;
  if (Math.abs(nx) < 1 / 64 && Math.abs(ny) < 1 / 64) [ax, ay, az] = [nz, 0, -nx];
  else [ax, ay, az] = [-ny, nx, 0];
  const al = Math.sqrt(ax * ax + ay * ay + az * az);
  ax /= al;
  ay /= al;
  az /= al;
  const bx = ny * az - nz * ay;
  const by = nz * ax - nx * az;
  return { a: ax, b: ay, c: bx, d: by, e: elevation * nx, f: elevation * ny };
}

export type HAlign = "left" | "center" | "right";
export type VAlign = "baseline" | "bottom" | "middle" | "top";

export type CadPrim =
  | { kind: "path"; points: Pt[]; closed: boolean; color: Rgb; lineWeightMm: number; widthUnits: number }
  | { kind: "circle"; center: Pt; radius: number; color: Rgb; lineWeightMm: number }
  | { kind: "fill"; loops: Pt[][]; opacity: number; color: Rgb; lineWeightMm: 0 }
  | { kind: "text"; at: Pt; height: number; rotation: number; widthFactor: number; h: HAlign; v: VAlign; value: string; color: Rgb; lineWeightMm: 0 }
  | { kind: "dot"; at: Pt; color: Rgb; lineWeightMm: 0 };

export type CadText = Extract<CadPrim, { kind: "text" }>;

export class Bounds {
  minX = Infinity;
  minY = Infinity;
  maxX = -Infinity;
  maxY = -Infinity;
  get isEmpty(): boolean {
    return this.minX > this.maxX;
  }
  add(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < this.minX) this.minX = x;
    if (y < this.minY) this.minY = y;
    if (x > this.maxX) this.maxX = x;
    if (y > this.maxY) this.maxY = y;
  }
}

export interface CadScene {
  prims: CadPrim[];
  bounds: Bounds;
  insUnits: number;
  /** Entity types left out (images, 3D solids...), with counts. */
  skipped: Map<string, number>;
}

const MM_PER_UNIT: Record<number, number> = {
  1: 25.4, 2: 304.8, 3: 1_609_344, 4: 1, 5: 10, 6: 1000, 7: 1_000_000, 8: 0.0000254, 9: 0.0254, 10: 914.4,
  11: 1e-7, 12: 1e-6, 13: 1e-3, 14: 100, 15: 10_000, 16: 100_000, 21: 304.800609601,
};

/** Millimetres per drawing unit for $INSUNITS, or undefined when the drawing has no unit. */
export function mmPerUnit(insUnits: number): number | undefined {
  return MM_PER_UNIT[insUnits];
}

/** "IMAGE ×2, 3DSOLID", sorted like the Windows app (ordinal). */
export function skippedSummary(scene: CadScene): string {
  return [...scene.skipped.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => (v > 1 ? `${k} ×${v}` : k))
    .join(", ");
}

// ------------------------------------------------------------------------------------------------------------------ scene

export const MAX_PRIMS = 2_000_000;
const MAX_DEPTH = 16;
const MAX_ARRAY_CELLS = 10_000;
const TWO_PI = Math.PI * 2;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Counter-clockwise sweep from start to end angle (degrees in, radians out), in (0, 2π]. */
function sweepCcw(startDeg: number, endDeg: number): number {
  let sweep = rad(endDeg - startDeg) % TWO_PI;
  if (sweep <= 1e-12) sweep += TWO_PI;
  return sweep;
}

/** Points on a circular arc; a negative sweep goes clockwise. About 128 segments per full turn. */
export function arcPoints(cx: number, cy: number, r: number, start: number, sweep: number): Pt[] {
  const n = Math.max(2, Math.ceil(Math.abs(sweep) / (TWO_PI / 128)));
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = start + (sweep * i) / n;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

/** The inner points of the arc a polyline bulge describes between two vertices (bulge = tan(angle / 4), positive = CCW). */
export function bulgePoints(p1: Pt, p2: Pt, bulge: number): Pt[] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const chord = Math.sqrt(dx * dx + dy * dy);
  if (Math.abs(bulge) < 1e-9 || chord < 1e-12) return [];
  const theta = 4 * Math.atan(bulge);
  const offset = chord / 2 / Math.tan(theta / 2);
  const cx = (p1.x + p2.x) / 2 - (dy / chord) * offset;
  const cy = (p1.y + p2.y) / 2 + (dx / chord) * offset;
  const r = Math.sqrt((p1.x - cx) ** 2 + (p1.y - cy) ** 2);
  const start = Math.atan2(p1.y - cy, p1.x - cx);
  return arcPoints(cx, cy, r, start, theta).slice(1, -1);
}

function withBulges(vertices: { p: Pt; bulge: number }[], closed: boolean): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < vertices.length; i++) {
    pts.push(vertices[i].p);
    const last = i === vertices.length - 1;
    if (last && !closed) break;
    const next = vertices[last ? 0 : i + 1].p;
    pts.push(...bulgePoints(vertices[i].p, next, vertices[i].bulge));
  }
  return pts;
}

/** Samples a (rational) B-spline with de Boor's algorithm; a knot vector of the wrong length becomes a clamped uniform one. */
export function nurbs(control: Pt[], weights: number[] | null, knots: number[], p: number): Pt[] {
  const n = control.length;
  if (knots.length !== n + p + 1) {
    knots = [];
    for (let i = 0; i < n + p + 1; i++) knots.push(Math.min(Math.max(i - p, 0), n - p));
  }
  const lo = knots[p];
  const hi = knots[n];
  if (!(hi > lo)) return control;
  const samples = Math.min(Math.max(n * 12, 24), 4000);
  const result: Pt[] = [];
  const hx = new Array<number>(p + 1);
  const hy = new Array<number>(p + 1);
  const hw = new Array<number>(p + 1);
  for (let s = 0; s <= samples; s++) {
    const t = lo + ((hi - lo) * s) / samples;
    let k = p;
    while (k < n - 1 && knots[k + 1] <= t) k++;
    for (let j = 0; j <= p; j++) {
      const w = weights ? weights[k - p + j] : 1;
      hx[j] = control[k - p + j].x * w;
      hy[j] = control[k - p + j].y * w;
      hw[j] = w;
    }
    for (let r = 1; r <= p; r++) {
      for (let j = p; j >= r; j--) {
        const i = k - p + j;
        const denom = knots[i + p - r + 1] - knots[i];
        const a = denom === 0 ? 0 : (t - knots[i]) / denom;
        hx[j] = (1 - a) * hx[j - 1] + a * hx[j];
        hy[j] = (1 - a) * hy[j - 1] + a * hy[j];
        hw[j] = (1 - a) * hw[j - 1] + a * hw[j];
      }
    }
    const ww = hw[p] === 0 ? 1 : hw[p];
    result.push({ x: hx[p] / ww, y: hy[p] / ww });
  }
  return result;
}

interface Ctx {
  m: Affine;
  insertLayer: string | null;
  blockColor: Rgb;
  blockLw: number;
  depth: number;
}

const ocsOf = (e: DxfEntity, elevation: number): Affine =>
  e.has(210) || e.has(230) ? ocs(e.num(210), e.num(220), e.num(230, 1), elevation) : IDENTITY;
const map = (m: Affine, pts: Pt[]): Pt[] => pts.map((p) => apply(m, p.x, p.y));
const same = (a: Pt, b: Pt) => Math.abs(a.x - b.x) < 1e-12 && Math.abs(a.y - b.y) < 1e-12;

/** Flattens a document (see DxfScene.cs): blocks expanded, hidden layers left out, colours resolved, curves cut into segments. */
export function buildScene(doc: DxfDocument, signal?: AbortSignal): CadScene {
  const scene: CadScene = { prims: [], bounds: new Bounds(), insUnits: doc.insUnits, skipped: new Map() };
  const active = new Set<string>();
  let points = 0;
  let checked = 0;

  const skip = (type: string) => scene.skipped.set(type, (scene.skipped.get(type) ?? 0) + 1);
  const count = (n: number) => {
    points += n;
    if (scene.prims.length >= MAX_PRIMS || points > 50_000_000) throw new DxfError("dxfTooComplex", "This drawing is too large to draw.");
  };
  const layerOf = (name: string) => doc.layers.get(name.toUpperCase());
  const effectiveLayer = (e: DxfEntity, ctx: Ctx) => {
    const layer = e.str(8, "0");
    return layer === "0" && ctx.insertLayer !== null ? ctx.insertLayer : layer;
  };
  const visible = (layer: string) => {
    const l = layerOf(layer);
    return !l || (!l.off && !l.frozen);
  };
  const layerColor = (layer: string): Rgb => {
    const l = layerOf(layer);
    if (!l) return aciColor(7);
    return l.trueColor !== undefined ? rgbFromInt(l.trueColor) : aciColor(l.color);
  };
  const colorOf = (e: DxfEntity, layer: string, ctx: Ctx): Rgb => {
    if (e.has(420)) return rgbFromInt(e.int(420));
    const aci = e.int(62, 256);
    if (aci === 0) return ctx.blockColor;
    if (aci >= 1 && aci <= 255) return aciColor(aci);
    return layerColor(layer);
  };
  const lineWeightOf = (e: DxfEntity, layer: string, ctx: Ctx): number => {
    let lw = e.int(370, -1);
    if (lw === -2) return ctx.blockLw;
    if (lw === -1) lw = layerOf(layer)?.lineWeight ?? -3;
    return lw > 0 ? lw / 100 : 0;
  };

  const addPath = (pts: Pt[], closed: boolean, color: Rgb, lw: number, width = 0) => {
    if (pts.length < 2) return;
    count(pts.length);
    scene.prims.push({ kind: "path", points: pts, closed, color, lineWeightMm: lw, widthUnits: width });
    for (const p of pts) scene.bounds.add(p.x, p.y);
  };
  const addFill = (loops: Pt[][], opacity: number, color: Rgb) => {
    loops = loops.filter((l) => l.length >= 3);
    if (loops.length === 0) return;
    count(loops.reduce((s, l) => s + l.length, 0));
    scene.prims.push({ kind: "fill", loops, opacity, color, lineWeightMm: 0 });
    for (const l of loops) for (const p of l) scene.bounds.add(p.x, p.y);
  };
  const addDot = (at: Pt, color: Rgb) => {
    count(1);
    scene.prims.push({ kind: "dot", at, color, lineWeightMm: 0 });
    scene.bounds.add(at.x, at.y);
  };
  const addText = (t: CadText) => {
    if (t.value.trim().length === 0 || !(t.height > 0) || !Number.isFinite(t.height)) return;
    count(1);
    scene.prims.push(t);
    const w = [...t.value].length === t.value.length ? t.value.length * t.height * 0.85 * t.widthFactor : t.value.length * t.height * 0.85 * t.widthFactor;
    const h = t.height;
    const x0 = t.h === "center" ? -w / 2 : t.h === "right" ? -w : 0;
    const y0 = t.v === "middle" ? -h / 2 : t.v === "top" ? -h : t.v === "bottom" ? h * 0.3 : 0;
    const r = (t.rotation * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    for (const [dx, dy] of [[x0, y0 - h * 0.3], [x0 + w, y0 - h * 0.3], [x0, y0 + h], [x0 + w, y0 + h]])
      scene.bounds.add(t.at.x + dx * c - dy * s, t.at.y + dx * s + dy * c);
  };
  const place = (m: Affine, at: Pt, h: number, rotationDeg: number, wf: number, ha: HAlign, va: VAlign, value: string, color: Rgb): CadText => {
    const r = (rotationDeg * Math.PI) / 180;
    const dir = vector(m, Math.cos(r), Math.sin(r));
    const up = vector(m, -Math.sin(r), Math.cos(r));
    const upLen = Math.hypot(up.x, up.y);
    const dirLen = Math.hypot(dir.x, dir.y);
    const angle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
    return { kind: "text", at: apply(m, at.x, at.y), height: h * upLen, rotation: angle, widthFactor: upLen > 0 ? (wf * dirLen) / upLen : wf, h: ha, v: va, value, color, lineWeightMm: 0 };
  };

  const circle = (m: Affine, cx: number, cy: number, r: number, color: Rgb, lw: number) => {
    if (!(r > 0) || !Number.isFinite(r)) return;
    if (isSimilarity(m)) {
      const c = apply(m, cx, cy);
      const rr = r * scaleFactor(m);
      count(1);
      scene.prims.push({ kind: "circle", center: c, radius: rr, color, lineWeightMm: lw });
      scene.bounds.add(c.x - rr, c.y - rr);
      scene.bounds.add(c.x + rr, c.y + rr);
      return;
    }
    addPath(map(m, arcPoints(cx, cy, r, 0, TWO_PI).slice(0, -1)), true, color, lw);
  };

  const lwPolyline = (e: DxfEntity, world: Affine, color: Rgb, lw: number) => {
    const vertices: { p: Pt; bulge: number }[] = [];
    let x = 0;
    let maxWidth = e.num(43);
    let pending = false;
    for (const g of e.groups) {
      if (g.code === 10) {
        x = num(g.value);
        pending = true;
      } else if (g.code === 20 && pending) {
        vertices.push({ p: { x, y: num(g.value) }, bulge: 0 });
        pending = false;
      } else if (g.code === 42 && vertices.length > 0) vertices[vertices.length - 1].bulge = num(g.value);
      else if ((g.code === 40 || g.code === 41) && vertices.length > 0) maxWidth = Math.max(maxWidth, num(g.value));
    }
    if (vertices.length === 0) return;
    const closed = (e.int(70) & 1) !== 0;
    const m = compose(world, ocsOf(e, e.num(38)));
    const pts = map(m, withBulges(vertices, closed));
    if (pts.length === 1) return addDot(pts[0], color);
    addPath(pts, closed, color, lw, maxWidth * scaleFactor(m));
  };

  const polyline = (e: DxfEntity, world: Affine, color: Rgb, lw: number) => {
    const flags = e.int(70);
    const vertices = e.children;
    if ((flags & 64) !== 0) {
      const positions = vertices.filter((v) => (v.int(70) & 192) === 192).map((v) => apply(world, v.num(10), v.num(20)));
      for (const face of vertices.filter((v) => (v.int(70) & 192) === 128)) {
        const idx = [face.int(71), face.int(72), face.int(73), face.int(74)].filter((i) => i !== 0);
        for (let k = 0; k < idx.length; k++) {
          if (idx[k] < 0) continue;
          const a = Math.abs(idx[k]) - 1;
          const b = Math.abs(idx[(k + 1) % idx.length]) - 1;
          if (a >= 0 && b >= 0 && a < positions.length && b < positions.length) addPath([positions[a], positions[b]], false, color, lw);
        }
      }
      return;
    }
    if ((flags & 16) !== 0) {
      const mCount = e.int(71);
      const nCount = e.int(72);
      const pts = vertices.map((v) => apply(world, v.num(10), v.num(20)));
      if (mCount < 1 || nCount < 1 || mCount * nCount > pts.length) return;
      const closedM = (flags & 1) !== 0;
      const closedN = (flags & 32) !== 0;
      for (let r = 0; r < mCount; r++) addPath(pts.slice(r * nCount, r * nCount + nCount), closedN, color, lw);
      for (let c = 0; c < nCount; c++) addPath(Array.from({ length: mCount }, (_, r) => pts[r * nCount + c]), closedM, color, lw);
      return;
    }
    const is3d = (flags & 8) !== 0;
    const list = vertices.filter((v) => (v.int(70) & 16) === 0).map((v) => ({ p: { x: v.num(10), y: v.num(20) }, bulge: is3d ? 0 : v.num(42) }));
    if (list.length === 0) return;
    const closed = (flags & 1) !== 0;
    const m = is3d ? world : compose(world, ocsOf(e, e.num(30)));
    let width = Math.max(e.num(40), e.num(41));
    for (const v of vertices) width = Math.max(width, v.num(40), v.num(41));
    const mapped = map(m, withBulges(list, closed));
    if (mapped.length === 1) return addDot(mapped[0], color);
    addPath(mapped, closed, color, lw, width * scaleFactor(m));
  };

  const ellipse = (e: DxfEntity, world: Affine, color: Rgb, lw: number) => {
    const cx = e.num(10), cy = e.num(20), mx = e.num(11), my = e.num(21), mz = e.num(31), ratio = e.num(40, 1);
    const nx = e.num(210), ny = e.num(220), nz = e.num(230, 1);
    let ix = ny * mz - nz * my;
    let iy = nz * mx - nx * mz;
    const iz = nx * my - ny * mx;
    const il = Math.sqrt(ix * ix + iy * iy + iz * iz);
    const ml = Math.sqrt(mx * mx + my * my + mz * mz);
    if (il < 1e-12 || ml < 1e-12) return;
    ix = (ix / il) * ml * ratio;
    iy = (iy / il) * ml * ratio;
    const t0 = e.num(41);
    const t1 = e.num(42, TWO_PI);
    let sweep = (t1 - t0) % TWO_PI;
    if (sweep <= 1e-9) sweep += TWO_PI;
    const full = Math.abs(sweep - TWO_PI) < 1e-6;
    const n = Math.max(4, Math.ceil(sweep / (TWO_PI / 128)));
    const pts: Pt[] = [];
    for (let i = 0; i <= (full ? n - 1 : n); i++) {
      const t = t0 + (sweep * i) / n;
      pts.push(apply(world, cx + mx * Math.cos(t) + ix * Math.sin(t), cy + my * Math.cos(t) + iy * Math.sin(t)));
    }
    addPath(pts, full, color, lw);
  };

  const spline = (e: DxfEntity, world: Affine, color: Rgb, lw: number) => {
    const degree = Math.max(1, e.int(71, 3));
    const knots = e.all(40);
    const weights = e.all(41);
    const cx = e.all(10);
    const cy = e.all(20);
    const control = Array.from({ length: Math.min(cx.length, cy.length) }, (_, i) => ({ x: cx[i], y: cy[i] }));
    const closed = (e.int(70) & 1) !== 0;
    let pts: Pt[];
    if (control.length >= 2) pts = nurbs(control, weights.length === control.length ? weights : null, knots, Math.min(degree, control.length - 1));
    else {
      const fx = e.all(11);
      const fy = e.all(21);
      pts = Array.from({ length: Math.min(fx.length, fy.length) }, (_, i) => ({ x: fx[i], y: fy[i] }));
    }
    addPath(map(world, pts), closed && pts.length > 2 && !same(pts[0], pts[pts.length - 1]), color, lw);
  };

  const text = (e: DxfEntity, world: Affine, color: Rgb) => {
    if (e.type === "ATTRIB" && (e.int(70) & 1) !== 0) return;
    const value = plainText(e.str(1));
    const h = e.num(40, 1);
    let rotation = e.num(50);
    let wf = e.num(41, 1);
    if (wf <= 0) wf = 1;
    const hj = e.int(72);
    const vj = e.int(e.type === "ATTRIB" ? 74 : 73);
    const aligned = (hj !== 0 || vj !== 0) && e.has(11);
    let x = aligned ? e.num(11) : e.num(10);
    let y = aligned ? e.num(21) : e.num(20);
    let ha: HAlign = "left";
    let va: VAlign = "baseline";
    if (hj === 1 || hj === 3 || hj === 5) ha = "center";
    else if (hj === 2) ha = "right";
    else if (hj === 4) [ha, va] = ["center", "middle"];
    if ((hj === 3 || hj === 5) && e.has(11)) {
      const x1 = e.num(10), y1 = e.num(20), x2 = e.num(11), y2 = e.num(21);
      [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2];
      rotation = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    }
    if (hj !== 4) va = vj === 1 ? "bottom" : vj === 2 ? "middle" : vj === 3 ? "top" : va;
    const m = compose(world, ocsOf(e, e.num(30)));
    addText(place(m, { x, y }, h, rotation, wf, ha, va, value, color));
  };

  const mtext = (e: DxfEntity, world: Affine, color: Rgb) => {
    const raw = e.groups.filter((g) => g.code === 3).map((g) => g.value).join("") + e.str(1);
    const lines = mtextLines(raw);
    const h = e.num(40, 1);
    const rotation = e.has(11) ? (Math.atan2(e.num(21), e.num(11)) * 180) / Math.PI : e.num(50);
    const attach = Math.min(Math.max(e.int(71, 1), 1), 9);
    const col = (attach - 1) % 3;
    const ha: HAlign = col === 1 ? "center" : col === 2 ? "right" : "left";
    const row = Math.floor((attach - 1) / 3);
    const f = e.num(44, 1);
    const spacing = ((h * 5) / 3) * (f > 0 ? f : 1);
    const total = h + (lines.length - 1) * spacing;
    const first = row === 0 ? h : row === 1 ? h - total / 2 : h - total;
    const r = (rotation * Math.PI) / 180;
    const ux = Math.sin(r);
    const uy = -Math.cos(r);
    const ix = e.num(10);
    const iy = e.num(20);
    lines.forEach((line, i) => {
      const down = first + i * spacing;
      addText(place(world, { x: ix + ux * down, y: iy + uy * down }, h, rotation, 1, ha, "baseline", line, color));
    });
  };

  const hatch = (e: DxfEntity, world: Affine, color: Rgb) => {
    const g = e.groups;
    let i = g.findIndex((x) => x.code === 91);
    if (i < 0) return;
    const loopCount = int(g[i].value);
    i++;
    const isBoundary = (code: number) => code === 92 || code === 72 || code === 97 || code === 75 || code === 98;
    const next = (code: number, fallback = 0): number => {
      while (i < g.length && g[i].code !== code && !isBoundary(g[i].code)) i++;
      if (i < g.length && g[i].code === code) return num(g[i++].value);
      return fallback;
    };
    const at = (code: number) => i < g.length && g[i].code === code;
    const appendPoint = (pts: Pt[], p: Pt) => {
      if (pts.length > 0 && same(pts[pts.length - 1], p)) return;
      pts.push(p);
    };
    const loops: Pt[][] = [];
    for (let loop = 0; loop < loopCount && i < g.length; loop++) {
      while (i < g.length && g[i].code !== 92) i++;
      if (i >= g.length) break;
      const type = int(g[i++].value);
      const pts: Pt[] = [];
      if ((type & 2) !== 0) {
        const hasBulge = next(72) !== 0;
        next(73);
        const count = next(93);
        const vertices: { p: Pt; bulge: number }[] = [];
        for (let v = 0; v < count && i < g.length; v++) {
          const x = next(10);
          const y = next(20);
          const bulge = hasBulge && at(42) ? num(g[i++].value) : 0;
          vertices.push({ p: { x, y }, bulge });
        }
        pts.push(...withBulges(vertices, true));
      } else {
        const edges = next(93);
        for (let k = 0; k < edges && i < g.length; k++) {
          while (i < g.length && g[i].code !== 72) i++;
          if (i >= g.length) break;
          const edgeType = int(g[i++].value);
          if (edgeType === 1) {
            appendPoint(pts, { x: next(10), y: next(20) });
            appendPoint(pts, { x: next(11), y: next(21) });
          } else if (edgeType === 2) {
            const cx = next(10), cy = next(20), r = next(40), a0 = next(50), a1 = next(51);
            const ccw = next(73, 1) !== 0;
            const arc = ccw ? arcPoints(cx, cy, r, rad(a0), sweepCcw(a0, a1)) : arcPoints(cx, cy, r, rad(360 - a0), -sweepCcw(360 - a1, 360 - a0));
            for (const p of arc) appendPoint(pts, p);
          } else if (edgeType === 3) {
            const cx = next(10), cy = next(20), mx = next(11), my = next(21), ratio = next(40, 1), a0 = next(50), a1 = next(51);
            const ccw = next(73, 1) !== 0;
            const start = ccw ? rad(a0) : rad(360 - a0);
            const sweep = ccw ? sweepCcw(a0, a1) : -sweepCcw(360 - a1, 360 - a0);
            const n = Math.max(4, Math.ceil(Math.abs(sweep) / (TWO_PI / 128)));
            for (let s = 0; s <= n; s++) {
              const t = start + (sweep * s) / n;
              appendPoint(pts, { x: cx + mx * Math.cos(t) - my * ratio * Math.sin(t), y: cy + my * Math.cos(t) + mx * ratio * Math.sin(t) });
            }
          } else if (edgeType === 4) {
            const degree = next(94, 3);
            const rational = next(73) !== 0;
            next(74);
            const knotCount = next(95);
            const ctrlCount = next(96);
            const knots: number[] = [];
            for (let q = 0; q < knotCount; q++) knots.push(next(40));
            const ctrl: Pt[] = [];
            const w: number[] | null = rational ? [] : null;
            for (let q = 0; q < ctrlCount; q++) {
              ctrl.push({ x: next(10), y: next(20) });
              if (w) w.push(at(42) ? num(g[i++].value) : 1);
            }
            if (ctrl.length >= 2) for (const p of nurbs(ctrl, w, knots, Math.min(Math.max(degree, 1), ctrl.length - 1))) appendPoint(pts, p);
          }
        }
      }
      if (pts.length > 1 && same(pts[0], pts[pts.length - 1])) pts.pop();
      if (pts.length >= 3) loops.push(map(compose(world, ocsOf(e, e.num(30))), pts));
    }
    addFill(loops, e.int(70) === 1 ? 1 : 0.25, color);
  };

  const insert = (e: DxfEntity, layer: string, color: Rgb, lw: number, ctx: Ctx) => {
    const block = doc.blocks.get(e.str(2).toUpperCase());
    if (block && !block.external && ctx.depth < MAX_DEPTH && !active.has(block.name.toUpperCase())) {
      active.add(block.name.toUpperCase());
      try {
        const sx = e.num(41, 1);
        const sy = e.num(42, 1);
        let cols = Math.max(1, e.int(70, 1));
        let rows = Math.max(1, e.int(71, 1));
        if (cols * rows > MAX_ARRAY_CELLS) {
          cols = Math.min(cols, MAX_ARRAY_CELLS);
          rows = Math.max(1, Math.floor(MAX_ARRAY_CELLS / cols));
        }
        const cs = e.num(44);
        const rs = e.num(45);
        const placed = compose(compose(compose(ctx.m, ocsOf(e, e.num(30))), translate(e.num(10), e.num(20))), rotate(e.num(50)));
        const local = compose(scaleBy(sx, sy), translate(-block.baseX, -block.baseY));
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const m = compose(compose(placed, translate(c * cs, r * rs)), local);
            const child: Ctx = { m, insertLayer: layer, blockColor: color, blockLw: lw, depth: ctx.depth + 1 };
            for (const inner of block.entities) draw(inner, child);
          }
      } finally {
        active.delete(block.name.toUpperCase());
      }
    } else if (!block || block.external) skip(block?.external ? "XREF" : "INSERT");
    for (const attrib of e.children) draw(attrib, ctx);
  };

  const dimension = (e: DxfEntity, layer: string, color: Rgb, lw: number, ctx: Ctx) => {
    const name = e.str(2);
    const block = name.length > 0 ? doc.blocks.get(name.toUpperCase()) : undefined;
    if (block && ctx.depth < MAX_DEPTH && !active.has(block.name.toUpperCase())) {
      active.add(block.name.toUpperCase());
      try {
        const m = compose(ctx.m, translate(e.num(12), e.num(22)));
        const child: Ctx = { m, insertLayer: layer, blockColor: color, blockLw: lw, depth: ctx.depth + 1 };
        for (const inner of block.entities) draw(inner, child);
      } finally {
        active.delete(block.name.toUpperCase());
      }
      return;
    }
    const p1 = { x: e.num(13), y: e.num(23) };
    const p2 = { x: e.num(14), y: e.num(24) };
    const type = e.int(70) & 7;
    if ((type === 0 || type === 1) && (e.has(13) || e.has(14))) {
      addPath([apply(ctx.m, p1.x, p1.y), apply(ctx.m, p2.x, p2.y)], false, color, lw);
      const t = e.str(1);
      const measured = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const value = t.length === 0 || t === "<>" ? formatMeasure(measured) : mtextLines(t.replace("<>", formatMeasure(measured)))[0];
      const h = Math.max(measured / 20, 1e-6);
      addText(place(ctx.m, { x: e.num(11), y: e.num(21) }, h, (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI, 1, "center", "middle", value, color));
    } else skip("DIMENSION");
  };

  function draw(e: DxfEntity, ctx: Ctx): void {
    if (signal && ++checked % 2048 === 0 && signal.aborted) throw new DOMException("Cancelled", "AbortError");
    if (e.int(60) === 1) return;
    const layer = effectiveLayer(e, ctx);
    if (!visible(layer)) return;
    const color = colorOf(e, layer, ctx);
    const lw = lineWeightOf(e, layer, ctx);
    switch (e.type) {
      case "LINE":
        addPath([apply(ctx.m, e.num(10), e.num(20)), apply(ctx.m, e.num(11), e.num(21))], false, color, lw);
        break;
      case "POINT":
        addDot(apply(compose(ctx.m, ocsOf(e, 0)), e.num(10), e.num(20)), color);
        break;
      case "CIRCLE":
        circle(compose(ctx.m, ocsOf(e, e.num(30))), e.num(10), e.num(20), e.num(40), color, lw);
        break;
      case "ARC": {
        const m = compose(ctx.m, ocsOf(e, e.num(30)));
        addPath(map(m, arcPoints(e.num(10), e.num(20), e.num(40), rad(e.num(50)), sweepCcw(e.num(50), e.num(51)))), false, color, lw);
        break;
      }
      case "ELLIPSE":
        ellipse(e, ctx.m, color, lw);
        break;
      case "LWPOLYLINE":
        lwPolyline(e, ctx.m, color, lw);
        break;
      case "POLYLINE":
        polyline(e, ctx.m, color, lw);
        break;
      case "SPLINE":
        spline(e, ctx.m, color, lw);
        break;
      case "SOLID":
      case "TRACE": {
        const m = compose(ctx.m, ocsOf(e, e.num(30)));
        const p1 = apply(m, e.num(10), e.num(20));
        const p2 = apply(m, e.num(11), e.num(21));
        const p3 = apply(m, e.num(12), e.num(22));
        const p4 = e.has(13) ? apply(m, e.num(13), e.num(23)) : p3;
        addFill([[p1, p2, p4, p3]], 1, color);
        break;
      }
      case "3DFACE": {
        const p1 = apply(ctx.m, e.num(10), e.num(20));
        const p2 = apply(ctx.m, e.num(11), e.num(21));
        const p3 = apply(ctx.m, e.num(12), e.num(22));
        const p4 = e.has(13) ? apply(ctx.m, e.num(13), e.num(23)) : p3;
        addPath(same(p4, p3) ? [p1, p2, p3] : [p1, p2, p3, p4], true, color, lw);
        break;
      }
      case "TEXT":
      case "ATTRIB":
        text(e, ctx.m, color);
        break;
      case "ATTDEF":
        break;
      case "MTEXT":
        mtext(e, ctx.m, color);
        break;
      case "HATCH":
        hatch(e, ctx.m, color);
        break;
      case "LEADER": {
        const xs = e.all(10);
        const ys = e.all(20);
        const pts = Array.from({ length: Math.min(xs.length, ys.length) }, (_, k) => apply(ctx.m, xs[k], ys[k]));
        if (pts.length >= 2) addPath(pts, false, color, lw);
        break;
      }
      case "INSERT":
        insert(e, layer, color, lw, ctx);
        break;
      case "DIMENSION":
        dimension(e, layer, color, lw, ctx);
        break;
      default:
        skip(e.type);
    }
  }

  const top: Ctx = { m: IDENTITY, insertLayer: null, blockColor: BLACK, blockLw: 0, depth: 0 };
  for (const e of doc.entities) {
    if (e.int(67) === 1) continue;
    draw(e, top);
  }
  return scene;
}

function formatMeasure(value: number): string {
  return String(Math.round(value * 100) / 100);
}

// ------------------------------------------------------------------------------------------------------------------ layout

export const MARGIN_MM = 10;
export const HAIRLINE_MM = 0.18;
export const EM_PER_CAP_HEIGHT = 1 / 0.716;

export interface CadLayout {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** paper millimetres per drawing unit */
  scale: number;
  trueScale: boolean;
  paperWidthMm: number;
  paperHeightMm: number;
}

/** True size when the drawing has a unit and fits on A0, else the long side is 400 mm; a 10 mm margin around (CadLayout.cs). */
export function layoutFor(scene: CadScene): CadLayout {
  const b = scene.bounds;
  if (b.isEmpty) throw new DxfError("dxfEmpty", "The drawing has nothing to show in model space.");
  let { minX, minY, maxX, maxY } = b;
  let size = Math.max(maxX - minX, maxY - minY);
  if (size <= 0) size = 1;
  if (maxX - minX < size / 100) {
    minX -= size / 200;
    maxX += size / 200;
  }
  if (maxY - minY < size / 100) {
    minY -= size / 200;
    maxY += size / 200;
  }
  const mm = mmPerUnit(scene.insUnits);
  const trueScale = mm !== undefined && size * mm >= 20 && size * mm <= 1189 - 2 * MARGIN_MM;
  const scale = trueScale ? mm! : 400 / size;
  return { minX, minY, maxX, maxY, scale, trueScale, paperWidthMm: (maxX - minX) * scale + 2 * MARGIN_MM, paperHeightMm: (maxY - minY) * scale + 2 * MARGIN_MM };
}

export function strokeMm(layout: CadLayout, prim: CadPrim): number {
  return Math.max(HAIRLINE_MM, prim.lineWeightMm, prim.kind === "path" ? prim.widthUnits * layout.scale : 0);
}

/** Paper position (mm, y down). */
export function paper(layout: CadLayout, p: Pt): [number, number] {
  return [(p.x - layout.minX) * layout.scale + MARGIN_MM, (layout.maxY - p.y) * layout.scale + MARGIN_MM];
}

export function baselineShift(v: VAlign): number {
  return v === "middle" ? 0.5 : v === "top" ? 1 : v === "bottom" ? -0.3 : 0;
}

/** Decimals that keep a hundredth of a millimetre on paper. */
export function decimals(layout: CadLayout): number {
  return Math.min(Math.max(Math.ceil(-Math.log10(0.01 / layout.scale)), 0), 8);
}

/** Like .NET's "0.###" with the given decimals (no exponent, no "-0"). */
export function fmt(value: number, d: number): string {
  const f = 10 ** d;
  const r = Math.round(value * f) / f;
  if (Object.is(r, -0) || r === 0) return "0";
  let s = r.toFixed(d);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s;
}

// ------------------------------------------------------------------------------------------------------------------ SVG

function xmlEscape(text: string): string {
  return [...text]
    .filter((c) => c >= " " || c === "\t")
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** The scene as SVG in drawing coordinates (y negated); viewBox = extents + margin, width/height = paper size in mm (CadSvgWriter.cs). */
export function writeSvg(scene: CadScene, layout: CadLayout, title: string): string {
  const d = decimals(layout);
  const n = (v: number) => fmt(v, d);
  const m = MARGIN_MM / layout.scale;
  const x0 = n(layout.minX - m);
  const y0 = n(-layout.maxY - m);
  const w = n(layout.maxX - layout.minX + 2 * m);
  const h = n(layout.maxY - layout.minY + 2 * m);
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>\n');
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${fmt(layout.paperWidthMm, 2)}mm" height="${fmt(layout.paperHeightMm, 2)}mm" viewBox="${x0} ${y0} ${w} ${h}" font-family="Arial, Tahoma, 'Segoe UI', sans-serif" xml:space="preserve">\n`,
  );
  out.push(`<title>${xmlEscape(title)}</title>\n`);
  out.push(`<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#ffffff"/>\n`);
  out.push('<g fill="none" stroke-linecap="round" stroke-linejoin="round">\n');
  for (const prim of scene.prims) {
    const stroke = n(strokeMm(layout, prim) / layout.scale);
    switch (prim.kind) {
      case "path":
        out.push(
          `<${prim.closed ? "polygon" : "polyline"} points="${prim.points.map((p) => `${n(p.x)},${n(-p.y)}`).join(" ")}" stroke="${hex(prim.color)}" stroke-width="${stroke}"/>\n`,
        );
        break;
      case "circle":
        out.push(`<circle cx="${n(prim.center.x)}" cy="${n(-prim.center.y)}" r="${n(prim.radius)}" stroke="${hex(prim.color)}" stroke-width="${stroke}"/>\n`);
        break;
      case "fill": {
        const dpath = prim.loops.map((loop) => loop.map((p, i) => `${i === 0 ? "M" : " L"}${n(p.x)} ${n(-p.y)}`).join("") + " Z").join(" ");
        out.push(`<path d="${dpath}" fill="${hex(prim.color)}" fill-rule="evenodd" stroke="none"${prim.opacity < 1 ? ` fill-opacity="${fmt(prim.opacity, 2)}"` : ""}/>\n`);
        break;
      }
      case "dot":
        out.push(`<circle cx="${n(prim.at.x)}" cy="${n(-prim.at.y)}" r="${n((HAIRLINE_MM * 2) / layout.scale)}" fill="${hex(prim.color)}" stroke="none"/>\n`);
        break;
      case "text": {
        let tr = `translate(${n(prim.at.x)} ${n(-prim.at.y)})`;
        if (Math.abs(prim.rotation) > 1e-9) tr += ` rotate(${fmt(-prim.rotation, 4)})`;
        if (Math.abs(prim.widthFactor - 1) > 1e-6) tr += ` scale(${fmt(prim.widthFactor, 4)} 1)`;
        const shift = baselineShift(prim.v) * prim.height;
        const anchor = prim.h === "left" ? "" : ` text-anchor="${prim.h === "center" ? "middle" : "end"}"`;
        out.push(
          `<text transform="${tr}"${shift !== 0 ? ` y="${n(shift)}"` : ""} font-size="${n(prim.height * EM_PER_CAP_HEIGHT)}"${anchor} fill="${hex(prim.color)}" stroke="none">${xmlEscape(prim.value)}</text>\n`,
        );
        break;
      }
    }
  }
  out.push("</g>\n</svg>\n");
  return out.join("");
}
