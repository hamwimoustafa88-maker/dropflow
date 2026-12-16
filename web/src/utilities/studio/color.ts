// SPDX-License-Identifier: GPL-3.0-or-later
// Colour maths for the design utilities, written from the specs: CSS Color 4 (hex, rgb, hsl, hwb, oklch, named colours),
// OKLab (Björn Ottosson, 2020) and WCAG 2.2 contrast (relative luminance). No library.

export interface Rgba {
  /** 0..255, may be fractional */
  r: number;
  g: number;
  b: number;
  /** 0..1 */
  a: number;
}

// The 148 CSS named colours (CSS Color 4 §6.1), name -> hex, packed as "name:rrggbb".
const NAMED_PACKED =
  "aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd " +
  "blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed " +
  "cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 " +
  "darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f " +
  "darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 " +
  "dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 " +
  "goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 " +
  "khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff " +
  "lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa " +
  "lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 " +
  "magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 " +
  "mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 " +
  "moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 " +
  "palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd " +
  "powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 " +
  "seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa " +
  "springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff " +
  "whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32";

export const NAMED_COLORS: ReadonlyMap<string, string> = new Map(NAMED_PACKED.split(" ").map((p) => p.split(":") as [string, string]));

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const round = (x: number, d = 0) => {
  const f = 10 ** d;
  const v = Math.round(x * f) / f;
  return Object.is(v, -0) ? 0 : v;
};

function parseHex(s: string): Rgba | null {
  const m = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
  if (!m) return null;
  let h = m[1];
  if (h.length <= 4) h = [...h].map((c) => c + c).join("");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
}

/** Numbers of a CSS function: "rgb(1 2 3 / 50%)" or "rgb(1, 2, 3, .5)" -> ["1","2","3","50%"]. */
function fnArgs(s: string, name: string): string[] | null {
  const m = new RegExp(`^${name}a?\\(([^)]*)\\)$`, "i").exec(s);
  if (!m) return null;
  const parts = m[1].replace(/\//g, " / ").replace(/,/g, " ").trim().split(/\s+/).filter((p) => p !== "/");
  return parts.length === 3 || parts.length === 4 ? parts : null;
}

function num(p: string, percentOf = 1): number {
  if (p === "none") return 0;
  const v = parseFloat(p);
  if (!Number.isFinite(v)) return NaN;
  return p.endsWith("%") ? (v / 100) * percentOf : v;
}

function hue(p: string): number {
  const v = parseFloat(p);
  if (p.endsWith("turn")) return v * 360;
  if (p.endsWith("rad")) return (v * 180) / Math.PI;
  if (p.endsWith("grad")) return v * 0.9;
  return v;
}

function alpha(p: string | undefined): number {
  return p === undefined ? 1 : clamp(num(p, 1));
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

function hwbToRgb(h: number, w: number, bl: number): [number, number, number] {
  if (w + bl >= 1) {
    const g = (w / (w + bl)) * 255;
    return [g, g, g];
  }
  const [r, g, b] = hslToRgb(h, 1, 0.5);
  const k = 1 - w - bl;
  return [r * k + w * 255, g * k + w * 255, b * k + w * 255];
}

// sRGB <-> linear
const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.sign(v) * Math.abs(v) ** (1 / 2.4) - 0.055);

/** sRGB (0..255) -> OKLab [L 0..1, a, b] */
export function rgbToOklab({ r, g, b }: Rgba): [number, number, number] {
  const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab -> sRGB (0..255, not clamped: values outside 0..255 are out of gamut) */
export function oklabToRgb(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

export function oklchToRgb(L: number, C: number, H: number): [number, number, number] {
  const h = (H * Math.PI) / 180;
  return oklabToRgb(L, C * Math.cos(h), C * Math.sin(h));
}

const inGamut = (rgb: number[]) => rgb.every((v) => v >= -0.5 && v <= 255.5);

/** OKLCH -> sRGB, reducing chroma until it fits (CSS gamut mapping, simplified: keep L and H). */
export function oklchToRgbInGamut(L: number, C: number, H: number): [number, number, number] {
  let rgb = oklchToRgb(L, C, H);
  if (inGamut(rgb)) return rgb.map((v) => clamp(v, 0, 255)) as [number, number, number];
  let lo = 0, hi = C;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    rgb = oklchToRgb(L, mid, H);
    if (inGamut(rgb)) lo = mid;
    else hi = mid;
  }
  return oklchToRgb(L, lo, H).map((v) => clamp(v, 0, 255)) as [number, number, number];
}

/** Parses any CSS colour this tool supports; null when it is not one. */
export function parseColor(input: string): Rgba | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;
  if (s === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const named = NAMED_COLORS.get(s);
  if (named) return parseHex(named);
  if (s.startsWith("#") || /^[0-9a-f]{6}$/.test(s)) return parseHex(s);
  let p = fnArgs(s, "rgb");
  if (p) {
    const [r, g, b] = p.slice(0, 3).map((x) => num(x, 255));
    return valid({ r: clamp(r, 0, 255), g: clamp(g, 0, 255), b: clamp(b, 0, 255), a: alpha(p[3]) });
  }
  p = fnArgs(s, "hsl");
  if (p) {
    const [r, g, b] = hslToRgb(hue(p[0]), clamp(num(p[1].endsWith("%") ? p[1] : p[1] + "%", 1)), clamp(num(p[2].endsWith("%") ? p[2] : p[2] + "%", 1)));
    return valid({ r, g, b, a: alpha(p[3]) });
  }
  p = fnArgs(s, "hwb");
  if (p) {
    const [r, g, b] = hwbToRgb(hue(p[0]), clamp(num(p[1].endsWith("%") ? p[1] : p[1] + "%", 1)), clamp(num(p[2].endsWith("%") ? p[2] : p[2] + "%", 1)));
    return valid({ r, g, b, a: alpha(p[3]) });
  }
  p = fnArgs(s, "oklch");
  if (p) {
    const [r, g, b] = oklchToRgbInGamut(clamp(num(p[0], 1)), Math.max(0, num(p[1], 0.4)), hue(p[2]));
    return valid({ r, g, b, a: alpha(p[3]) });
  }
  return null;
}

const valid = (c: Rgba): Rgba | null => ([c.r, c.g, c.b, c.a].every(Number.isFinite) ? c : null);

const hex2 = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0");

export function toHex(c: Rgba): string {
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${c.a < 1 ? hex2(c.a * 255) : ""}`;
}

const alphaPart = (a: number) => (a < 1 ? ` / ${round(a * 100)}%` : "");

export function toRgbString(c: Rgba): string {
  return `rgb(${Math.round(c.r)} ${Math.round(c.g)} ${Math.round(c.b)}${alphaPart(c.a)})`;
}

export function rgbToHsl({ r, g, b }: Rgba): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h *= 60;
  return [(h + 360) % 360, s, l];
}

export function toHslString(c: Rgba): string {
  const [h, s, l] = rgbToHsl(c);
  return `hsl(${round(h, 1)} ${round(s * 100, 1)}% ${round(l * 100, 1)}%${alphaPart(c.a)})`;
}

export function toHwbString(c: Rgba): string {
  const [h] = rgbToHsl(c);
  const w = Math.min(c.r, c.g, c.b) / 255;
  const bl = 1 - Math.max(c.r, c.g, c.b) / 255;
  return `hwb(${round(h, 1)} ${round(w * 100, 1)}% ${round(bl * 100, 1)}%${alphaPart(c.a)})`;
}

export function rgbToOklch(c: Rgba): [number, number, number] {
  const [L, a, b] = rgbToOklab(c);
  const C = Math.sqrt(a * a + b * b);
  const H = C < 1e-4 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return [L, C, H];
}

export function toOklchString(c: Rgba): string {
  const [L, C, H] = rgbToOklch(c);
  return `oklch(${round(L * 100, 2)}% ${round(C, 4)} ${round(H, 2)}${alphaPart(c.a)})`;
}

/** The exact CSS name of a colour, if it has one (opaque only). */
export function exactName(c: Rgba): string | null {
  if (c.a < 1) return null;
  const hex = toHex(c).slice(1);
  for (const [name, h] of NAMED_COLORS) if (h === hex) return name;
  return null;
}

/** The nearest CSS named colour by distance in OKLab, and that distance (0 = same colour). */
export function nearestName(c: Rgba): { name: string; distance: number } {
  const [L, a, b] = rgbToOklab(c);
  let best = { name: "black", distance: Infinity };
  for (const [name, h] of NAMED_COLORS) {
    const [L2, a2, b2] = rgbToOklab(parseHex(h)!);
    const d = Math.hypot(L - L2, a - a2, b - b2);
    if (d < best.distance) best = { name, distance: d };
  }
  return best;
}

/** Every format at once. */
export function allFormats(c: Rgba) {
  return { hex: toHex(c), rgb: toRgbString(c), hsl: toHslString(c), hwb: toHwbString(c), oklch: toOklchString(c) };
}

// ---------- WCAG 2.2 contrast ----------

/** Relative luminance (WCAG 2.2, with the 0.04045 sRGB threshold). */
export function luminance(c: Rgba): number {
  return 0.2126 * toLinear(c.r) + 0.7152 * toLinear(c.g) + 0.0722 * toLinear(c.b);
}

/** Puts a translucent colour over an opaque background. */
export function over(fg: Rgba, bg: Rgba): Rgba {
  const a = fg.a;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}

export function contrastRatio(fg: Rgba, bg: Rgba): number {
  const f = luminance(over(fg, { ...bg, a: 1 }));
  const b = luminance({ ...bg, a: 1 });
  const [hi, lo] = f > b ? [f, b] : [b, f];
  return (hi + 0.05) / (lo + 0.05);
}

export interface WcagVerdict {
  ratio: number;
  aaNormal: boolean;
  aaLarge: boolean;
  aaaNormal: boolean;
  aaaLarge: boolean;
  /** 1.4.11 non-text contrast (icons, borders of controls) */
  ui: boolean;
}

export function wcag(fg: Rgba, bg: Rgba): WcagVerdict {
  const ratio = contrastRatio(fg, bg);
  // WCAG compares the exact ratio; it must not be rounded up (4.49 fails 4.5).
  return { ratio, aaNormal: ratio >= 4.5, aaLarge: ratio >= 3, aaaNormal: ratio >= 7, aaaLarge: ratio >= 4.5, ui: ratio >= 3 };
}

/**
 * The closest colour to `fg` (same OKLCH hue and chroma, only lightness moved) that reaches `target` against `bg`.
 * Tries darker and lighter and returns the one that changes least; null when neither can reach it.
 */
export function suggestForeground(fg: Rgba, bg: Rgba, target: number): Rgba | null {
  if (contrastRatio(fg, bg) >= target) return fg;
  const [L, C, H] = rgbToOklch(fg);
  const make = (l: number): Rgba => {
    const [r, g, b] = oklchToRgbInGamut(l, C, H);
    return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a: 1 };
  };
  const search = (end: number): Rgba | null => {
    if (contrastRatio(make(end), bg) < target) return null;
    let near = L, far = end;
    for (let i = 0; i < 30; i++) {
      const mid = (near + far) / 2;
      if (contrastRatio(make(mid), bg) >= target) far = mid;
      else near = mid;
    }
    return make(far);
  };
  const candidates = [search(0), search(1)].filter((c): c is Rgba => c !== null && contrastRatio(c, bg) >= target);
  if (!candidates.length) return null;
  const dist = (c: Rgba) => Math.abs(rgbToOklch(c)[0] - L);
  return candidates.sort((a, b) => dist(a) - dist(b))[0];
}

// ---------- Palettes ----------

export type Harmony = "complementary" | "analogous" | "triadic" | "tetradic" | "split" | "monochromatic" | "shades";

/** Colours that go with `base`, made by turning the OKLCH hue (keeps perceived lightness). The base is first. */
export function harmony(base: Rgba, kind: Harmony, count = 5): Rgba[] {
  const [L, C, H] = rgbToOklch(base);
  const at = (h: number, l = L, c = C): Rgba => {
    const [r, g, b] = oklchToRgbInGamut(l, c, (h + 360) % 360);
    return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a: 1 };
  };
  const self = { ...base, r: Math.round(base.r), g: Math.round(base.g), b: Math.round(base.b), a: 1 };
  switch (kind) {
    case "complementary":
      return [self, at(H + 180)];
    case "analogous":
      return [at(H - 60), at(H - 30), self, at(H + 30), at(H + 60)].slice(0, Math.max(3, count));
    case "triadic":
      return [self, at(H + 120), at(H + 240)];
    case "tetradic":
      return [self, at(H + 90), at(H + 180), at(H + 270)];
    case "split":
      return [self, at(H + 150), at(H + 210)];
    case "monochromatic": {
      const n = Math.max(3, count);
      return Array.from({ length: n }, (_, i) => at(H, 0.25 + (0.7 * i) / (n - 1), C));
    }
    case "shades": {
      // 50..950 like design-system scales: lightness from 0.97 down to 0.25, chroma eased at the ends.
      const steps = [0.97, 0.93, 0.87, 0.78, 0.69, 0.6, 0.51, 0.43, 0.36, 0.29, 0.22];
      return steps.map((l) => at(H, l, C * Math.min(1, 0.25 + 2.2 * Math.min(l, 1 - l))));
    }
  }
}

export const SHADE_NAMES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];

export function paletteCss(colors: Rgba[], prefix: string, names?: string[]): string {
  const p = prefix.replace(/[^a-z0-9-]/gi, "-").replace(/^-+|-+$/g, "") || "color";
  return `:root {\n${colors.map((c, i) => `  --${p}-${names?.[i] ?? i + 1}: ${toHex(c)};`).join("\n")}\n}`;
}

export function paletteJson(colors: Rgba[], prefix: string, names?: string[]): string {
  const p = prefix.trim() || "color";
  return JSON.stringify(Object.fromEntries(colors.map((c, i) => [`${p}-${names?.[i] ?? i + 1}`, toHex(c)])), null, 2);
}
