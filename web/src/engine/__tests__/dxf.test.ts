// SPDX-License-Identifier: GPL-3.0-or-later
// DXF drawings in the browser: the same fixtures and the same numbers as tests/DropFlow.Engines.Pdf.Tests/DxfTests.cs, so the
// TypeScript port and the Windows reader agree. PDFs are re-read with pdf.js-free checks (pdf-lib parses them back).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { afterAll, describe, expect, it } from "vitest";
import { cadConverter } from "../converters/cad";
import { loadScene, runCad, writePdf, type TextRasterizer } from "../converters/cad.impl";
import {
  DxfError,
  aciColor,
  bulgePoints,
  buildScene,
  hex,
  layoutFor,
  mmPerUnit,
  mtextLines,
  nurbs,
  ocs,
  apply,
  plainText,
  readDxf,
  skippedSummary,
  writeSvg,
  type CadPrim,
  type Pt,
} from "../lib/dxf";
import { registry } from "../registry";
import { ConvertError } from "../types";
import { bootPdfjs } from "./pdf-test-utils";

const { pdfjs, reason } = await bootPdfjs();
if (!pdfjs) console.warn(`[dxf.test] pdf.js text checks SKIPPED - ${reason}`);
afterAll(() => pdfjs?.close());

const SAMPLES = join(__dirname, "..", "..", "..", "..", "tests", "samples", "dxf");
const sample = (name: string) => new Uint8Array(readFileSync(join(SAMPLES, name)));
const scene = (name: string) => buildScene(readDxf(sample(name)));
const near = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);
const nearPt = (a: Pt, b: Pt, tol = 1e-6) => {
  near(a.x, b.x, tol);
  near(a.y, b.y, tol);
};
const close = (a: Pt, b: Pt) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
const of = <K extends CadPrim["kind"]>(prims: CadPrim[], kind: K) => prims.filter((p): p is Extract<CadPrim, { kind: K }> => p.kind === kind);

describe("DXF reading", () => {
  it("refuses binary DXF and text that is not DXF", () => {
    const bin = new Uint8Array([...new TextEncoder().encode("AutoCAD Binary DXF\r\n\x1a\0"), ...new Uint8Array(64)]);
    expect(() => readDxf(bin)).toThrowError(expect.objectContaining({ code: "dxfBinary" }));
    for (const t of ["hello world\nthis is text\n", "0\nLINE\n8\n0\n", ""])
      expect(() => readDxf(new TextEncoder().encode(t))).toThrowError(DxfError);
  });

  it("reads the R12 header, layers, blocks and nested polyline vertices from a CRLF file", () => {
    const doc = readDxf(sample("basic-r12.dxf"));
    expect(doc.version).toBe("AC1009");
    expect(doc.extMax).toEqual([100, 80]);
    expect([...doc.layers.values()].map((l) => l.name).sort()).toEqual(["0", "FROZEN", "HIDDEN", "NOTES", "WALLS"]);
    expect(doc.layers.get("HIDDEN")!.off).toBe(true);
    expect(doc.layers.get("FROZEN")!.frozen).toBe(true);
    const bolt = doc.blocks.get("BOLT")!;
    expect([bolt.baseX, bolt.baseY]).toEqual([5, 5]);
    expect(bolt.entities.map((e) => e.type)).toEqual(["CIRCLE", "LINE", "LINE"]);
    expect(doc.entities.find((e) => e.type === "POLYLINE")!.children).toHaveLength(5);
  });

  it("decodes 2018 files as UTF-8 and legacy files with their code page (windows-1256)", () => {
    const modern = readDxf(sample("modern-2018.dxf"));
    expect(modern.insUnits).toBe(4);
    expect(modern.entities.some((e) => e.type === "TEXT" && e.str(1) === "مخطط الطابق الأول")).toBe(true);
    const legacy = readDxf(sample("arabic-cp1256.dxf"));
    expect(legacy.codePage).toBe("ANSI_1256");
    expect(legacy.entities.some((e) => e.type === "TEXT" && e.str(1) === "غرفة النوم")).toBe(true);
  });

  it("turns text codes and MTEXT formatting into plain text", () => {
    expect(plainText("Ø %%c20 %%d %%p0.1 100%%%")).toBe("Ø Ø20 ° ±0.1 100%");
    expect(plainText("%%uUnderlined%%u")).toBe("Underlined");
    expect(plainText("\\U+0645\\U+0631\\U+062D\\U+0628\\U+0627")).toBe("مرحبا");
    expect(plainText("%%065BC")).toBe("ABC");
    expect(mtextLines("{\\fArial|b1|i0;Room \\L101\\l}\\P\\C1;Arabic: \\U+0645\\U+0637\\U+0628\\U+062E\\P\\S1/2; inch\\~x\\\\y\\{z\\}")).toEqual([
      "Room 101",
      "Arabic: مطبخ",
      "1/2 inch x\\y{z}",
    ]);
    expect(mtextLines("\\S+0.1^-0.2;")).toEqual(["+0.1/-0.2"]);
  });

  it("uses the AutoCAD colour index", () => {
    const want: [number, string][] = [
      [1, "#ff0000"], [2, "#ffff00"], [3, "#00ff00"], [4, "#00ffff"], [5, "#0000ff"], [6, "#ff00ff"], [7, "#000000"], [8, "#414141"],
      [9, "#808080"], [10, "#ff0000"], [11, "#ffaaaa"], [12, "#bd0000"], [20, "#ff3f00"], [90, "#00ff00"], [170, "#0000ff"], [250, "#333333"], [255, "#ffffff"],
    ];
    for (const [i, h] of want) expect(hex(aciColor(i))).toBe(h);
  });
});

describe("DXF geometry", () => {
  it("bulge 1 is a counter-clockwise half circle, a clamped cubic spline is the Bézier curve, extrusion -Z mirrors x", () => {
    const pts = bulgePoints({ x: 40, y: 60 }, { x: 60, y: 60 }, 1);
    for (const p of pts) near(Math.hypot(p.x - 50, p.y - 60), 10, 1e-9);
    expect(pts.every((p) => p.y <= 60 + 1e-9)).toBe(true);
    expect(pts.some((p) => close(p, { x: 50, y: 50 }))).toBe(true);

    const control = [{ x: 10, y: 80 }, { x: 30, y: 100 }, { x: 70, y: 60 }, { x: 90, y: 80 }];
    const curve = nurbs(control, null, [0, 0, 0, 0, 1, 1, 1, 1], 3);
    nearPt(curve[0], { x: 10, y: 80 });
    nearPt(curve[curve.length - 1], { x: 90, y: 80 });
    nearPt(curve[Math.floor(curve.length / 2)], { x: 50, y: 80 }, 1e-9);

    nearPt(apply(ocs(0, 0, -1), 20, 35), { x: -20, y: 35 });
  });

  it("R12: exactly the visible model-space items, extents and the A3 layout", () => {
    const s = scene("basic-r12.dxf");
    expect(of(s.prims, "circle")).toHaveLength(8);
    expect(of(s.prims, "path")).toHaveLength(18);
    expect(of(s.prims, "text")).toHaveLength(2);
    expect(of(s.prims, "dot")).toHaveLength(1);
    expect(of(s.prims, "fill")).toHaveLength(1);
    expect(skippedSummary(s)).toBe("IMAGE");
    expect([s.bounds.minX, s.bounds.minY, s.bounds.maxX, s.bounds.maxY].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 0, 100, 80]);
    expect(mmPerUnit(s.insUnits)).toBeUndefined();
    const layout = layoutFor(s);
    expect(layout.trueScale).toBe(false);
    near(layout.scale, 4);
    near(layout.paperWidthMm, 420);
    near(layout.paperHeightMm, 340);
  });

  it("R12: blocks scaled, rotated, arrayed, coloured ByBlock / ByLayer", () => {
    const s = scene("basic-r12.dxf");
    const circles = of(s.prims, "circle");
    const big = circles.filter((c) => c.radius > 3.5 && c.radius < 5);
    expect(big).toHaveLength(1);
    nearPt(big[0].center, { x: 10, y: 10 });
    expect(hex(big[0].color)).toBe("#ff0000");
    const paths = of(s.prims, "path");
    expect(paths.some((p) => hex(p.color) === "#ff0000" && p.points.length === 2 && close(p.points[0], { x: 6, y: 10 }) && close(p.points[1], { x: 14, y: 10 }))).toBe(true);
    expect(paths.some((p) => hex(p.color) === "#00ff00" && p.points.length === 2 && close(p.points[0], { x: 10, y: 6 }) && close(p.points[1], { x: 10, y: 14 }))).toBe(true);
    const arrayed = circles
      .filter((c) => hex(c.color) === "#ff00ff")
      .map((c) => [Math.round(c.center.x * 1e6) / 1e6, Math.round(c.center.y * 1e6) / 1e6])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    expect(arrayed).toEqual([[25, 10], [25, 20], [25, 30], [30, 10], [30, 20], [30, 30]]);
    const closed = paths.filter((p) => p.closed);
    expect(closed).toHaveLength(1);
    near(Math.min(...closed[0].points.map((p) => p.y)), 50, 1e-9);
    const texts = of(s.prims, "text");
    expect(texts.map((t) => t.value).sort()).toEqual(["Centred", "Plan 1:100 Ø20"]);
    const centred = texts.find((t) => t.value === "Centred")!;
    expect(centred.h).toBe("center");
    nearPt(centred.at, { x: 50, y: 78 });
    expect(of(s.prims, "fill")[0].loops[0]).toEqual([{ x: 70, y: 5 }, { x: 80, y: 5 }, { x: 80, y: 15 }, { x: 70, y: 15 }]);
  });

  it("2018: true colours, line weights, mirrored arc, ellipse, spline, text, dimension block, door, hatches", () => {
    const s = scene("modern-2018.dxf");
    expect(skippedSummary(s)).toBe("3DSOLID");
    const paths = of(s.prims, "path");
    const outline = paths.filter((p) => p.closed && hex(p.color) === "#0080ff");
    expect(outline).toHaveLength(1);
    near(outline[0].lineWeightMm, 0.5);
    near(Math.max(...outline[0].points.map((p) => p.x)), 100, 1e-9);
    near(paths.find((p) => hex(p.color) === "#ff8000")!.lineWeightMm, 0.35);

    const circle = of(s.prims, "circle");
    expect(circle).toHaveLength(1);
    nearPt(circle[0].center, { x: 20, y: 35 });
    const arc = paths.filter((p) => hex(p.color) === "#00ff00");
    expect(arc).toHaveLength(1);
    nearPt(arc[0].points[0], { x: 75, y: 35 }, 1e-9);
    nearPt(arc[0].points[arc[0].points.length - 1], { x: 80, y: 40 }, 1e-9);

    const ellipse = paths.find((p) => hex(p.color) === "#00ffff")!;
    nearPt(ellipse.points[0], { x: 70, y: 35 }, 1e-9);
    near(Math.max(...ellipse.points.map((p) => p.y)), 45, 1e-9);
    const spline = paths.find((p) => hex(p.color) === "#ff00ff")!;
    nearPt(spline.points[Math.floor(spline.points.length / 2)], { x: 50, y: 80 }, 1e-9);

    const texts = of(s.prims, "text");
    expect(texts.map((t) => t.value).sort()).toEqual(["1/2 inch", "100", "Arabic: مطبخ", "D-01", "Room 101", "مخطط الطابق الأول"].sort());
    nearPt(texts.find((t) => t.value === "Room 101")!.at, { x: 60, y: -22.5 }, 1e-9);
    expect(hex(texts.find((t) => t.value === "100")!.color)).toBe("#ffff00");
    expect(paths.some((p) => hex(p.color) === "#ffff00" && close(p.points[0], { x: 0, y: -10 }) && close(p.points[p.points.length - 1], { x: 100, y: -10 }))).toBe(true);
    expect(paths.some((p) => hex(p.color) === "#ff0000" && p.points.length === 2 && close(p.points[0], { x: 100, y: 30 }) && close(p.points[1], { x: 100, y: 40 }))).toBe(true);

    const fills = of(s.prims, "fill").filter((f) => hex(f.color) !== "#ffff00");
    const solid = fills.find((f) => f.opacity === 1)!;
    expect(hex(solid.color)).toBe("#414141");
    expect(solid.loops).toHaveLength(2);
    expect(solid.loops[1]).toHaveLength(4);
    const pattern = fills.find((f) => f.opacity < 1)!;
    near(Math.max(...pattern.loops[0].map((p) => p.y)), 10, 1e-9);

    const layout = layoutFor(s);
    expect(layout.trueScale).toBe(true);
    near(layout.scale, 1);
    const metres = layoutFor(scene("arabic-cp1256.dxf"));
    expect(metres.trueScale).toBe(false);
  });
});

describe("DXF outputs", () => {
  it("registers SVG, PDF and PNG for .dxf only, PNG on the page", () => {
    for (const t of ["svg", "pdf", "png"]) {
      expect(registry.find(`convert:${t}`, "dxf")).toBe(cadConverter);
      expect(cadConverter.options(`convert:${t}`)).toEqual([]);
    }
    expect(cadConverter.supports("convert:dxf", "dxf")).toBe(false);
    expect(cadConverter.supports("convert:svg", "dwg")).toBe(false);
    expect(cadConverter.runtime("convert:png", "dxf")).toBe("main");
    expect(cadConverter.runtime("convert:pdf", "dxf")).toBe("worker");
  });

  it("writes the same SVG frame as the Windows app: viewBox = extents with y flipped, paper size in mm", async () => {
    const [file] = await runCad({ id: "1", operation: "convert:svg", files: [new File([sample("basic-r12.dxf")], "plan.dxf")], options: {} }, () => {}, new AbortController().signal);
    expect(file.name).toBe("plan.svg");
    const svg = await file.text();
    expect(svg).toContain('viewBox="-2.5 -82.5 105 85"');
    expect(svg).toContain('width="420mm" height="340mm"');
    expect(svg.match(/<circle /g)).toHaveLength(9);
    expect(svg.match(/<polyline /g)).toHaveLength(17);
    expect(svg.match(/<polygon /g)).toHaveLength(1);
    expect(svg).toContain('points="0,0 100,0" stroke="#ff0000"');
    expect(svg).toMatch(/<text transform="translate\(50 -78\)"[^>]*text-anchor="middle"[^>]*>Centred<\/text>/);
    const arabic = writeSvg(scene("modern-2018.dxf"), layoutFor(scene("modern-2018.dxf")), "x");
    expect(arabic).toContain(">مخطط الطابق الأول</text>");
    expect(arabic).toContain(">Arabic: مطبخ</text>");
  });

  it("writes a one-page vector PDF of the paper size; Latin text stays text, Arabic goes through the rasterizer", async () => {
    const s = scene("modern-2018.dxf");
    const layout = layoutFor(s);
    const seen: string[] = [];
    const fake: TextRasterizer = async (text) => {
      seen.push(text);
      // a 1x1 transparent PNG stands in for the browser's drawing
      const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
      return { png, width: 1, height: 1, baseline: 1, pxPerEm: 96 };
    };
    const { bytes, pictures, droppedText } = await writePdf(s, layout, "plan", fake);
    expect(seen.sort()).toEqual(["Arabic: مطبخ", "مخطط الطابق الأول"].sort());
    expect(pictures).toBe(2);
    expect(droppedText).toBe(0);
    const back = await PDFDocument.load(bytes);
    expect(back.getPageCount()).toBe(1);
    const { width, height } = back.getPage(0).getSize();
    near(width, (layout.paperWidthMm * 72) / 25.4, 0.01);
    near(height, (layout.paperHeightMm * 72) / 25.4, 0.01);
    expect(back.getTitle()).toBe("plan");
    if (pdfjs) {
      // read back by pdf.js, an independent reader: the Latin lines are real text
      const [text] = await pdfjs.texts(bytes);
      for (const line of ["Room 101", "1/2 inch", "D-01", "100"]) expect(text).toContain(line);
      const positioned = (await pdfjs.positioned(bytes))[0];
      const room = positioned.find((p) => p.str.includes("Room 101"))!;
      // Room 101 sits at (60, -22.5): 10 mm margin + (60 - minX) mm across, (maxY + 22.5) mm down, in points
      const [mx, my] = [(60 - layout.minX) * layout.scale + 10, (layout.maxY + 22.5) * layout.scale + 10];
      near(room.x, (mx * 72) / 25.4, 0.5);
      near(room.y, (my * 72) / 25.4, 0.5);
      expect(room.upright).toBe(true);
    }
  });

  it("fails with translatable codes and honours cancellation", async () => {
    const bin = new Uint8Array([...new TextEncoder().encode("AutoCAD Binary DXF\r\n\x1a\0"), ...new Uint8Array(10)]);
    expect(() => loadScene(bin)).toThrowError(expect.objectContaining({ code: "dxfBinary" }));
    expect(() => loadScene(new TextEncoder().encode("0\nSECTION\n2\nENTITIES\nnot a code\nLINE\n"))).toThrowError(expect.objectContaining({ code: "dxfInvalid" }));
    const empty = new File(["0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n"], "empty.dxf");
    await expect(runCad({ id: "1", operation: "convert:svg", files: [empty], options: {} }, () => {}, new AbortController().signal)).rejects.toEqual(
      expect.objectContaining({ code: "dxfEmpty" }),
    );
    expect(new ConvertError("dxfEmpty")).toBeInstanceOf(ConvertError);
    const ac = new AbortController();
    ac.abort();
    await expect(runCad({ id: "1", operation: "convert:pdf", files: [new File([sample("basic-r12.dxf")], "a.dxf")], options: {} }, () => {}, ac.signal)).rejects.toThrow();
  });
});
