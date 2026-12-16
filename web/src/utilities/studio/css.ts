// SPDX-License-Identifier: GPL-3.0-or-later
// CSS text made by the design builders (gradient, box-shadow, glass, border-radius, type scale, clamp(), SVG data URI).
// Pure functions: the components show a preview and copy what these return.

const r = (x: number, d = 3) => {
  const v = Math.round(x * 10 ** d) / 10 ** d;
  return Object.is(v, -0) ? 0 : v;
};

// ---------- Gradients ----------

export type GradientKind = "linear" | "radial" | "conic";
export interface GradientStop {
  color: string;
  /** 0..100 */
  at: number;
}

export function gradientCss(kind: GradientKind, angle: number, stops: GradientStop[], shape: "circle" | "ellipse" = "circle"): string {
  const list = [...stops].sort((a, b) => a.at - b.at).map((s) => `${s.color} ${r(s.at, 1)}%`).join(", ");
  if (kind === "linear") return `linear-gradient(${r(angle, 1)}deg, ${list})`;
  if (kind === "radial") return `radial-gradient(${shape} at center, ${list})`;
  return `conic-gradient(from ${r(angle, 1)}deg at center, ${list})`;
}

/**
 * Start and end points of a CSS linear-gradient of `angle` degrees over a w x h box, for canvas createLinearGradient.
 * CSS: 0deg points up, 90deg right; the gradient line is long enough that the corners get the first and last colours.
 */
export function linearPoints(angle: number, w: number, h: number): [number, number, number, number] {
  const a = (angle * Math.PI) / 180;
  const dx = Math.sin(a), dy = -Math.cos(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const cx = w / 2, cy = h / 2;
  return [cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half].map((v) => r(v, 6)) as [number, number, number, number];
}

// ---------- Box shadow ----------

export interface ShadowLayer {
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
  inset: boolean;
}

export function boxShadowCss(layers: ShadowLayer[]): string {
  if (!layers.length) return "none";
  return layers.map((l) => `${l.inset ? "inset " : ""}${l.x}px ${l.y}px ${l.blur}px ${l.spread}px ${l.color}`).join(",\n    ");
}

// ---------- Glass ----------

export interface GlassOptions {
  /** rgb triple of the tint */
  tint: [number, number, number];
  /** 0..1 */
  opacity: number;
  blur: number;
  saturate: number;
  borderOpacity: number;
  radius: number;
}

export function glassCss(o: GlassOptions): string {
  const [R, G, B] = o.tint.map(Math.round);
  return [
    `background: rgb(${R} ${G} ${B} / ${r(o.opacity * 100, 1)}%);`,
    `-webkit-backdrop-filter: blur(${o.blur}px) saturate(${o.saturate}%);`,
    `backdrop-filter: blur(${o.blur}px) saturate(${o.saturate}%);`,
    `border: 1px solid rgb(${R} ${G} ${B} / ${r(o.borderOpacity * 100, 1)}%);`,
    `border-radius: ${o.radius}px;`,
  ].join("\n");
}

// ---------- Border radius ----------

/** Four corners (top-left, top-right, bottom-right, bottom-left), each with a horizontal and vertical radius in %. */
export function borderRadiusCss(h: [number, number, number, number], v?: [number, number, number, number], unit: "px" | "%" = "%"): string {
  const short = (a: number[]) => {
    const [tl, tr, br, bl] = a;
    if (tl === tr && tr === br && br === bl) return `${tl}${unit}`;
    if (tl === br && tr === bl) return `${tl}${unit} ${tr}${unit}`;
    if (tr === bl) return `${tl}${unit} ${tr}${unit} ${br}${unit}`;
    return a.map((x) => `${x}${unit}`).join(" ");
  };
  if (!v || v.every((x, i) => x === h[i])) return short(h);
  return `${short(h)} / ${short(v)}`;
}

// ---------- Type scale ----------

export const SCALE_RATIOS: readonly (readonly [string, number])[] = [
  ["minor-second", 1.067],
  ["major-second", 1.125],
  ["minor-third", 1.2],
  ["major-third", 1.25],
  ["perfect-fourth", 1.333],
  ["augmented-fourth", 1.414],
  ["perfect-fifth", 1.5],
  ["golden-ratio", 1.618],
];

export const SCALE_STEPS = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl"];

/** Sizes in px for steps -2..+6 around `base`. */
export function typeScale(base: number, ratio: number): { name: string; px: number; rem: number }[] {
  return SCALE_STEPS.map((name, i) => {
    const px = base * ratio ** (i - 2);
    return { name, px: r(px, 2), rem: r(px / 16, 4) };
  });
}

export function typeScaleCss(base: number, ratio: number, prefix = "text"): string {
  return `:root {\n${typeScale(base, ratio).map((s) => `  --${prefix}-${s.name}: ${s.rem}rem; /* ${s.px}px */`).join("\n")}\n}`;
}

// ---------- clamp() ----------

/**
 * Fluid size from minSize at minVw to maxSize at maxVw (all px), as clamp(min, a rem + b vw, max) with rem = `rootPx`.
 * Returns the parts too, so a test can check the line passes through both points.
 */
export function fluidClamp(minSize: number, maxSize: number, minVw: number, maxVw: number, rootPx = 16) {
  const slope = (maxSize - minSize) / (maxVw - minVw); // px per px of viewport
  const intercept = minSize - slope * minVw; // px
  const vw = r(slope * 100, 4);
  const rem = r(intercept / rootPx, 4);
  const lo = Math.min(minSize, maxSize) / rootPx, hi = Math.max(minSize, maxSize) / rootPx;
  const sign = vw < 0 ? "-" : "+";
  const css = `clamp(${r(lo, 4)}rem, ${rem}rem ${sign} ${Math.abs(vw)}vw, ${r(hi, 4)}rem)`;
  return { css, slopeVw: vw, interceptRem: rem, at: (viewport: number) => Math.min(Math.max(intercept + slope * viewport, Math.min(minSize, maxSize)), Math.max(minSize, maxSize)) };
}

// ---------- SVG as a data URI ----------

/** Trims an SVG for a URL: drops the XML prolog, comments and line breaks between tags. */
export function tidySvg(svg: string): string {
  return svg
    .replace(/<\?xml[^>]*\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/>\s+</g, "><")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Percent-encodes only what must be encoded in a url("…") with double quotes (", %, #, <, >, {, }, control chars and non-ASCII),
 * and swaps the SVG's double quotes for single ones. Much shorter than base64 and still valid in every browser.
 */
export function svgToDataUri(svg: string): string {
  const body = tidySvg(svg).replace(/"/g, "'");
  const enc = body.replace(/[%#<>{}\n\r\t]|[^\x20-\x7e]/gu, (ch) => encodeURIComponent(ch));
  return `data:image/svg+xml,${enc}`;
}

export function svgToBase64Uri(svg: string): string {
  const bytes = new TextEncoder().encode(tidySvg(svg));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:image/svg+xml;base64,${btoa(bin)}`;
}

export function looksLikeSvg(text: string): boolean {
  return /<svg[\s>]/i.test(text) && /<\/svg>\s*$/i.test(text.trim());
}

/** Placeholder picture as SVG text (escaped), the same layout as the PNG one. */
export function placeholderSvg(w: number, h: number, bg: string, fg: string, text: string, fontFamily: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const size = Math.max(8, Math.round(Math.min(w / Math.max(4, [...text].length * 0.62), h / 3)));
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<rect width="100%" height="100%" fill="${esc(bg)}"/>` +
    `<text x="50%" y="50%" fill="${esc(fg)}" font-family="${esc(fontFamily)}" font-size="${size}" font-weight="600" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>` +
    `</svg>`
  );
}
