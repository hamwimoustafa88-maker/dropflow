import { describe, expect, it } from "vitest";
import {
  allFormats,
  contrastRatio,
  exactName,
  harmony,
  NAMED_COLORS,
  nearestName,
  paletteCss,
  paletteJson,
  parseColor,
  rgbToOklch,
  suggestForeground,
  toHex,
  wcag,
} from "../color";
import { borderRadiusCss, boxShadowCss, fluidClamp, glassCss, gradientCss, linearPoints, placeholderSvg, svgToBase64Uri, svgToDataUri, typeScale, typeScaleCss } from "../css";
import { coverRect, fitFont, isRtl, wrapText } from "../canvas";

const hex = (s: string) => toHex(parseColor(s)!);

describe("colour parsing and formats", () => {
  it("reads hex, rgb, hsl, hwb, oklch and names to the same colour", () => {
    for (const s of ["#5b4fd0", "5b4fd0", "rgb(91, 79, 208)", "rgb(91 79 208)", "hsl(245.6 58.1% 56.3%)", "hwb(245.6 31% 18.4%)"]) expect(hex(s), s).toBe("#5b4fd0");
    expect(hex("#abc")).toBe("#aabbcc");
    expect(hex("rebeccapurple")).toBe("#663399");
    expect(hex("oklch(62.8% 0.2577 29.23)")).toBe("#ff0000");
    expect(parseColor("rgb(0 0 0 / 50%)")!.a).toBe(0.5);
    expect(toHex(parseColor("#ff000080")!)).toBe("#ff000080");
    expect(parseColor("not a colour")).toBeNull();
    expect(parseColor("rgb(1 2)")).toBeNull();
  });

  it("writes every format; known values", () => {
    const f = allFormats(parseColor("#ff0000")!);
    expect(f).toMatchObject({ hex: "#ff0000", rgb: "rgb(255 0 0)", hsl: "hsl(0 100% 50%)", hwb: "hwb(0 0% 0%)" });
    // CSS Color 4 sample: red is oklch(62.8% 0.2577 29.23)
    const [L, C, H] = rgbToOklch(parseColor("red")!);
    expect(L).toBeCloseTo(0.628, 3);
    expect(C).toBeCloseTo(0.2577, 3);
    expect(H).toBeCloseTo(29.23, 1);
    expect(allFormats(parseColor("white")!).oklch).toBe("oklch(100% 0 0)");
  });

  it("round-trips every named colour through OKLCH", () => {
    expect(NAMED_COLORS.size).toBe(148);
    // The texts are rounded (oklch to 0.01 %, 4 and 2 decimals; hsl to 0.1): each channel may move by at most 1 of 255.
    const close = (a: string, b: string) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 1);
    for (const [name, h] of NAMED_COLORS) {
      const c = parseColor(name)!;
      expect(close(hex(allFormats(c).oklch), `#${h}`), `${name} oklch`).toBe(true);
      expect(close(hex(allFormats(c).hsl), `#${h}`), `${name} hsl`).toBe(true);
      expect(close(hex(allFormats(c).hwb), `#${h}`), `${name} hwb`).toBe(true);
    }
  });

  it("names: exact and nearest", () => {
    expect(exactName(parseColor("#ffa500")!)).toBe("orange");
    expect(exactName(parseColor("#ffa501")!)).toBeNull();
    expect(nearestName(parseColor("#ffa501")!).name).toBe("orange");
  });
});

describe("WCAG contrast", () => {
  it("black on white is 21:1, same colour is 1:1, #767676 on white passes AA", () => {
    expect(contrastRatio(parseColor("#000")!, parseColor("#fff")!)).toBeCloseTo(21, 5);
    expect(contrastRatio(parseColor("#777")!, parseColor("#777")!)).toBe(1);
    const v = wcag(parseColor("#767676")!, parseColor("#fff")!);
    expect(v.ratio).toBeCloseTo(4.54, 2);
    expect(v.aaNormal).toBe(true);
    expect(v.aaaNormal).toBe(false);
    expect(wcag(parseColor("#777777")!, parseColor("#fff")!).aaNormal).toBe(false); // 4.48
  });

  it("translucent text is blended over the background first", () => {
    expect(contrastRatio(parseColor("rgb(0 0 0 / 0)")!, parseColor("#fff")!)).toBeCloseTo(1, 5);
  });

  it("suggests the nearest colour that passes, keeping the hue", () => {
    const fg = parseColor("#8f8cff")!, bg = parseColor("#ffffff")!;
    const s = suggestForeground(fg, bg, 4.5)!;
    expect(contrastRatio(s, bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(s, bg)).toBeLessThan(4.8); // nearest, not black
    expect(Math.abs(rgbToOklch(s)[2] - rgbToOklch(fg)[2])).toBeLessThan(6);
    expect(suggestForeground(parseColor("#000")!, bg, 4.5)).toEqual(parseColor("#000"));
  });
});

describe("palettes", () => {
  it("harmonies have the right sizes and turn the hue", () => {
    const base = parseColor("#5b4fd0")!;
    expect(harmony(base, "complementary")).toHaveLength(2);
    expect(harmony(base, "triadic")).toHaveLength(3);
    expect(harmony(base, "tetradic")).toHaveLength(4);
    expect(harmony(base, "shades")).toHaveLength(11);
    const [, comp] = harmony(base, "complementary");
    const d = Math.abs(rgbToOklch(comp)[2] - rgbToOklch(base)[2]);
    expect(Math.abs(d - 180)).toBeLessThan(8);
    const shades = harmony(base, "shades").map((c) => rgbToOklch(c)[0]);
    expect([...shades].sort((a, b) => b - a)).toEqual(shades); // light to dark
  });

  it("exports CSS variables and JSON", () => {
    const cs = [parseColor("#ff0000")!, parseColor("#00ff00")!];
    expect(paletteCss(cs, "brand")).toBe(":root {\n  --brand-1: #ff0000;\n  --brand-2: #00ff00;\n}");
    expect(JSON.parse(paletteJson(cs, "brand"))).toEqual({ "brand-1": "#ff0000", "brand-2": "#00ff00" });
  });
});

describe("CSS builders", () => {
  it("gradients", () => {
    const stops = [
      { color: "#fff", at: 100 },
      { color: "#000", at: 0 },
    ];
    expect(gradientCss("linear", 90, stops)).toBe("linear-gradient(90deg, #000 0%, #fff 100%)");
    expect(gradientCss("radial", 0, stops, "ellipse")).toBe("radial-gradient(ellipse at center, #000 0%, #fff 100%)");
    expect(gradientCss("conic", 45, stops)).toBe("conic-gradient(from 45deg at center, #000 0%, #fff 100%)");
    // 90deg over 200x100: left middle to right middle
    expect(linearPoints(90, 200, 100).map((x) => Math.round(x))).toEqual([0, 50, 200, 50]);
    // 180deg: top to bottom
    expect(linearPoints(180, 200, 100).map((x) => Math.round(x))).toEqual([100, 0, 100, 100]);
  });

  it("shadows, glass and radius", () => {
    expect(boxShadowCss([{ x: 0, y: 4, blur: 12, spread: -2, color: "rgb(0 0 0 / 20%)", inset: false }])).toBe("0px 4px 12px -2px rgb(0 0 0 / 20%)");
    expect(boxShadowCss([])).toBe("none");
    expect(glassCss({ tint: [255, 255, 255], opacity: 0.2, blur: 12, saturate: 180, borderOpacity: 0.3, radius: 16 })).toContain("backdrop-filter: blur(12px) saturate(180%);");
    expect(borderRadiusCss([10, 10, 10, 10])).toBe("10%");
    expect(borderRadiusCss([10, 20, 10, 20])).toBe("10% 20%");
    expect(borderRadiusCss([30, 70, 70, 30], [30, 30, 70, 70])).toBe("30% 70% 70% 30% / 30% 30% 70% 70%");
  });

  it("type scale", () => {
    const s = typeScale(16, 1.25);
    expect(s.find((x) => x.name === "base")!.px).toBe(16);
    expect(s.find((x) => x.name === "lg")!.px).toBe(20);
    expect(s.find((x) => x.name === "sm")!.px).toBe(12.8);
    expect(typeScaleCss(16, 1.25)).toContain("--text-base: 1rem;");
  });

  it("clamp() passes through both points", () => {
    const c = fluidClamp(16, 24, 320, 1280);
    expect(c.css).toBe("clamp(1rem, 0.8333rem + 0.8333vw, 1.5rem)");
    expect(c.at(320)).toBeCloseTo(16, 6);
    expect(c.at(1280)).toBeCloseTo(24, 6);
    expect(c.at(2000)).toBe(24);
    expect(fluidClamp(32, 20, 400, 1200).css).toContain("- ");
  });

  it("SVG data URIs", () => {
    const svg = `<?xml version="1.0"?>\n<!-- x -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">\n  <rect fill="#f00" width="10" height="10"/>\n</svg>`;
    const uri = svgToDataUri(svg);
    expect(uri).toBe("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Crect fill='%23f00' width='10' height='10'/%3E%3C/svg%3E");
    expect(decodeURIComponent(uri.slice("data:image/svg+xml,".length))).toContain("<rect fill='#f00'");
    const b64 = svgToBase64Uri('<svg xmlns="http://www.w3.org/2000/svg"><text>مرحبا</text></svg>');
    expect(new TextDecoder().decode(Uint8Array.from(atob(b64.split(",")[1]), (c) => c.charCodeAt(0)))).toContain("مرحبا");
    const ph = placeholderSvg(600, 400, "#eee", "#333", "<مرحبا & hi>", "sans-serif");
    expect(ph).toContain('width="600" height="400"');
    expect(ph).toContain("&lt;مرحبا &amp; hi&gt;");
  });
});

describe("canvas text helpers", () => {
  const measure = (s: string) => [...s].length * 10;
  it("wraps between words, keeps newlines, cuts only a word longer than a line", () => {
    expect(wrapText("one two three four", 90, measure)).toEqual(["one two", "three", "four"]);
    expect(wrapText("مرحبا بكم في دروب فلو", 110, measure)).toEqual(["مرحبا بكم", "في دروب فلو"]);
    expect(wrapText("a\nb", 100, measure)).toEqual(["a", "b"]);
    expect(wrapText("abcdefghijkl", 50, measure)).toEqual(["abcde", "fghij", "kl"]);
  });
  it("fits the biggest font for a number of lines", () => {
    const r = fitFont("one two three four", 200, 2, 40, 10, (s, size) => [...s].length * size * 0.5);
    expect(r.lines.length).toBeLessThanOrEqual(2);
    expect(r.size).toBeLessThanOrEqual(40);
  });
  it("direction and cover", () => {
    expect(isRtl("مرحبا hello")).toBe(true);
    expect(isRtl("hello مرحبا")).toBe(false);
    expect(isRtl("123")).toBe(false);
    expect(coverRect(200, 100, 100, 100)).toEqual([50, 0, 100, 100]);
  });
});
