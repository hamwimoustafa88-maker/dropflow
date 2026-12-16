// SPDX-License-Identifier: GPL-3.0-or-later
// DXF to SVG / PDF / PNG (see cad.ts). The PDF mirrors CadPdfWriter.cs: same page size, lines, circles and even-odd fills as vectors.
// Text the standard Helvetica font can encode stays text; other text (Arabic...) needs a font pdf-lib cannot embed without a
// font library, so it is drawn by the browser into a small high-resolution picture placed and turned like the text.

import {
  PDFDocument,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  StandardFonts,
  closePath,
  degrees,
  fill,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setFillingRgbColor,
  setGraphicsState,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingRgbColor,
  stroke,
  LineCapStyle,
  LineJoinStyle,
  appendBezierCurve,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import {
  DxfError,
  EM_PER_CAP_HEIGHT,
  HAIRLINE_MM,
  baselineShift,
  buildScene,
  layoutFor,
  paper,
  readDxf,
  skippedSummary,
  strokeMm,
  writeSvg,
  type CadLayout,
  type CadScene,
  type CadText,
} from "../lib/dxf";
import { stemOf } from "../names";
import { ConvertError, throwIfAborted, type Job, type ProgressFn } from "../types";

const PT_PER_MM = 72 / 25.4;
const PNG_LONG_SIDE = 2400;

/** A picture of one line of text: PNG bytes, its size in pixels and where the baseline sits (pixels from the top). */
export interface TextPicture {
  png: Uint8Array;
  width: number;
  height: number;
  baseline: number;
  /** pixels per em used to draw it */
  pxPerEm: number;
}
export type TextRasterizer = (text: string, color: string) => Promise<TextPicture | null>;

export function loadScene(bytes: Uint8Array, signal?: AbortSignal): CadScene {
  try {
    return buildScene(readDxf(bytes), signal);
  } catch (e) {
    if (e instanceof DxfError) throw new ConvertError(e.code === "dxfEmpty" ? "dxfEmpty" : e.code);
    throw e;
  }
}

function layoutOf(scene: CadScene): CadLayout {
  try {
    return layoutFor(scene);
  } catch (e) {
    if (e instanceof DxfError) throw new ConvertError("dxfEmpty");
    throw e;
  }
}

const unit = (c: { r: number; g: number; b: number }) => [c.r / 255, c.g / 255, c.b / 255] as const;

/** Draws the text with the browser (OffscreenCanvas in a worker, a canvas element on the page); null when neither exists. */
export const canvasTextRasterizer: TextRasterizer = async (text, color) => {
  const pxPerEm = 96;
  const font = `${pxPerEm}px Arial, Tahoma, "Segoe UI", sans-serif`;
  const make = (w: number, h: number): OffscreenCanvas | HTMLCanvasElement | null => {
    if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
    if (typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c;
    }
    return null;
  };
  const probe = make(1, 1);
  if (!probe) return null;
  const pctx = probe.getContext("2d") as CanvasRenderingContext2D | null;
  if (!pctx) return null;
  pctx.font = font;
  const width = Math.max(1, Math.ceil(pctx.measureText(text).width + 8));
  const height = Math.ceil(pxPerEm * 1.4);
  const baseline = Math.round(pxPerEm * 1.05);
  const canvas = make(width, height)!;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, 4, baseline);
  const blob =
    typeof OffscreenCanvas !== "undefined" && canvas instanceof OffscreenCanvas
      ? await canvas.convertToBlob({ type: "image/png" })
      : await new Promise<Blob | null>((resolve) => (canvas as HTMLCanvasElement).toBlob(resolve, "image/png"));
  if (!blob) return null;
  return { png: new Uint8Array(await blob.arrayBuffer()), width, height, baseline, pxPerEm };
};

function canEncode(font: PDFFont, text: string): boolean {
  try {
    font.encodeText(text);
    return true;
  } catch {
    return false;
  }
}

/** The scene as a one-page vector PDF; returns the PDF bytes and how many text lines had to be drawn as pictures. */
export async function writePdf(
  scene: CadScene,
  layout: CadLayout,
  title: string,
  rasterize: TextRasterizer | null = canvasTextRasterizer,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; pictures: number; droppedText: number }> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator("DropFlow");
  doc.setProducer("DropFlow");
  const pageW = layout.paperWidthMm * PT_PER_MM;
  const pageH = layout.paperHeightMm * PT_PER_MM;
  const page = doc.addPage([pageW, pageH]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const P = (x: number, y: number): [number, number] => {
    const [mx, my] = paper(layout, { x, y });
    return [mx * PT_PER_MM, pageH - my * PT_PER_MM];
  };
  const states = new Map<number, PDFName>();
  const alphaState = (alpha: number): PDFName => {
    const key = Math.round(alpha * 100);
    let name = states.get(key);
    if (!name) {
      const dict = doc.context.obj({ Type: "ExtGState", ca: key / 100, CA: key / 100 });
      name = page.node.newExtGState("GS", doc.context.register(dict));
      states.set(key, name);
    }
    return name;
  };

  const ops: PDFOperator[] = [pushGraphicsState(), setLineCap(LineCapStyle.Round), setLineJoin(LineJoinStyle.Round)];
  const texts: CadText[] = [];
  let i = 0;
  for (const prim of scene.prims) {
    if (signal && ++i % 4096 === 0) throwIfAborted(signal);
    switch (prim.kind) {
      case "path": {
        ops.push(setStrokingRgbColor(...unit(prim.color)), setLineWidth(strokeMm(layout, prim) * PT_PER_MM));
        prim.points.forEach((p, k) => ops.push((k === 0 ? moveTo : lineTo)(...P(p.x, p.y))));
        if (prim.closed) ops.push(closePath());
        ops.push(stroke());
        break;
      }
      case "circle": {
        // four Bézier quarters
        const [cx, cy] = P(prim.center.x, prim.center.y);
        const r = prim.radius * layout.scale * PT_PER_MM;
        const k = 0.5522847498 * r;
        ops.push(setStrokingRgbColor(...unit(prim.color)), setLineWidth(strokeMm(layout, prim) * PT_PER_MM));
        ops.push(
          moveTo(cx + r, cy),
          appendBezierCurve(cx + r, cy + k, cx + k, cy + r, cx, cy + r),
          appendBezierCurve(cx - k, cy + r, cx - r, cy + k, cx - r, cy),
          appendBezierCurve(cx - r, cy - k, cx - k, cy - r, cx, cy - r),
          appendBezierCurve(cx + k, cy - r, cx + r, cy - k, cx + r, cy),
          closePath(),
          stroke(),
        );
        break;
      }
      case "fill": {
        ops.push(pushGraphicsState());
        if (prim.opacity < 1) ops.push(setGraphicsState(alphaState(prim.opacity)));
        ops.push(setFillingRgbColor(...unit(prim.color)));
        for (const loop of prim.loops) {
          loop.forEach((p, k) => ops.push((k === 0 ? moveTo : lineTo)(...P(p.x, p.y))));
          ops.push(closePath());
        }
        ops.push(PDFOperator.of(PDFOperatorNames.FillEvenOdd), popGraphicsState());
        break;
      }
      case "dot": {
        const [cx, cy] = P(prim.at.x, prim.at.y);
        const r = HAIRLINE_MM * 2 * PT_PER_MM;
        const k = 0.5522847498 * r;
        ops.push(
          setFillingRgbColor(...unit(prim.color)),
          moveTo(cx + r, cy),
          appendBezierCurve(cx + r, cy + k, cx + k, cy + r, cx, cy + r),
          appendBezierCurve(cx - k, cy + r, cx - r, cy + k, cx - r, cy),
          appendBezierCurve(cx - r, cy - k, cx - k, cy - r, cx, cy - r),
          appendBezierCurve(cx + k, cy - r, cx + r, cy - k, cx + r, cy),
          closePath(),
          fill(),
        );
        break;
      }
      case "text":
        texts.push(prim);
        break;
    }
  }
  ops.push(popGraphicsState());
  page.pushOperators(...ops);

  let pictures = 0;
  let droppedText = 0;
  for (const t of texts) {
    throwIfAborted(signal ?? new AbortController().signal);
    const drawn = await drawText(page, font, layout, t, P, rasterize);
    if (drawn === "picture") pictures++;
    else if (drawn === "dropped") droppedText++;
  }
  return { bytes: await doc.save(), pictures, droppedText };
}

async function drawText(
  page: PDFPage,
  font: PDFFont,
  layout: CadLayout,
  t: CadText,
  P: (x: number, y: number) => [number, number],
  rasterize: TextRasterizer | null,
): Promise<"text" | "picture" | "dropped" | "tiny"> {
  const cap = t.height * layout.scale * PT_PER_MM;
  if (cap < 0.05) return "tiny";
  const size = cap * EM_PER_CAP_HEIGHT;
  const [ax, ay] = P(t.at.x, t.at.y);
  const r = (t.rotation * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  // offset (dx along the text, dy up) from the anchor to where drawing starts, turned with the text
  const at = (dx: number, dy: number): [number, number] => [ax + dx * cos - dy * sin, ay + dx * sin + dy * cos];
  const dy = -baselineShift(t.v) * cap;
  const colour = rgb(...unit(t.color));

  if (canEncode(font, t.value)) {
    const w = font.widthOfTextAtSize(t.value, size) * t.widthFactor;
    const dx = t.h === "center" ? -w / 2 : t.h === "right" ? -w : 0;
    const [x, y] = at(dx, dy);
    page.drawText(t.value, { x, y, size, font, color: colour, rotate: degrees(t.rotation) });
    return "text";
  }
  const picture = rasterize ? await rasterize(t.value, `rgb(${t.color.r},${t.color.g},${t.color.b})`) : null;
  if (!picture) return "dropped";
  const image = await page.doc.embedPng(picture.png);
  const scale = (size / picture.pxPerEm) * 1; // points per pixel
  const w = picture.width * scale * t.widthFactor;
  const h = picture.height * scale;
  const below = (picture.height - picture.baseline) * scale; // picture bottom is this far below the baseline
  const dx = (t.h === "center" ? -w / 2 : t.h === "right" ? -w : 0) - 4 * scale;
  const [x, y] = at(dx, dy - below);
  page.drawImage(image, { x, y, width: w, height: h, rotate: degrees(t.rotation) });
  return "picture";
}

/** Draws the SVG on a white canvas, about 2400 pixels on the long side (page only: <img> decodes SVG). */
async function svgToPng(svg: string, layout: CadLayout): Promise<Blob> {
  if (typeof document === "undefined" || typeof Image === "undefined") throw new ConvertError("noCanvas");
  const ratio = PNG_LONG_SIDE / Math.max(layout.paperWidthMm, layout.paperHeightMm);
  const width = Math.max(1, Math.round(layout.paperWidthMm * ratio));
  const height = Math.max(1, Math.round(layout.paperHeightMm * ratio));
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new ConvertError("decodeFailed"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ConvertError("noCanvas");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new ConvertError("encodeFailed");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function runCad(job: Job, onProgress: ProgressFn, signal: AbortSignal): Promise<File[]> {
  const target = job.operation.slice("convert:".length);
  const file = job.files[0];
  if (!file || !["svg", "pdf", "png"].includes(target)) throw new ConvertError("unsupported");
  onProgress(0.05, "Reading the drawing");
  const bytes = new Uint8Array(await file.arrayBuffer());
  throwIfAborted(signal);
  const scene = loadScene(bytes, signal);
  const layout = layoutOf(scene);
  throwIfAborted(signal);
  onProgress(0.4, "Drawing");
  const stem = stemOf(file.name);
  if (scene.skipped.size > 0) onProgress(0.45, `Left out: ${skippedSummary(scene)}`);
  let out: File;
  if (target === "svg") {
    out = new File([writeSvg(scene, layout, stem)], `${stem}.svg`, { type: "image/svg+xml" });
  } else if (target === "pdf") {
    const { bytes: pdf } = await writePdf(scene, layout, stem, canvasTextRasterizer, signal);
    out = new File([pdf as BlobPart], `${stem}.pdf`, { type: "application/pdf" });
  } else {
    const png = await svgToPng(writeSvg(scene, layout, stem), layout);
    out = new File([png], `${stem}.png`, { type: "image/png" });
  }
  onProgress(1);
  return [out];
}
