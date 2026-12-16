// SPDX-License-Identifier: GPL-3.0-or-later
// DXF drawings in the real browser: the shared fixtures (tests/samples/dxf) dropped on /app, the Convert wheel offers SVG / PDF / PNG, and
// each result is checked by reading it back: the SVG parsed by the browser's XML parser (and drawn), the PDF by pdf-lib, the PNG decoded
// and sampled at the drawing's own coordinates. Arabic text goes through the page (Arabic UI) and comes back in logical order.
import { copyFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument } from "pdf-lib";
import { addFiles, check, clickWedge, decodeInBrowser, downloadResult, freshApp, q, section, setDownloadDir, waitResults, wedgeIds } from "../helpers.mjs";

const SAMPLES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "samples", "dxf");

export async function drawings({ b, base, out }) {
  const dl = join(out, "dl-drawings");
  await setDownloadDir(b, dl);

  await section("drawings: R12 DXF -> SVG / PDF / PNG on the Convert wheel", async () => {
    const input = join(out, "مخطط.dxf");
    copyFileSync(join(SAMPLES, "basic-r12.dxf"), input);
    await freshApp(b, base, "en");
    await addFiles(b, [input]);
    const ids = (await wedgeIds(b)).filter((i) => i !== "wheel.add");
    check("dxf Convert wheel = SVG, PDF, PNG", JSON.stringify(ids) === JSON.stringify(["convert:svg", "convert:pdf", "convert:png"]), ids.join(","));
    await clickWedge(b, "convert:svg");
    await clickWedge(b, "convert:pdf");
    await clickWedge(b, "convert:png");
    const names = await waitResults(b, 3, 60000);
    const at = (ext) => names.indexOf(`مخطط (converted).${ext}`);
    check("three results with the Arabic name", at("svg") >= 0 && at("pdf") >= 0 && at("png") >= 0, names.join(","));

    const svg = (await downloadResult(b, dl, at("svg"))).bytes.toString("utf8");
    check("SVG: viewBox = extents with y flipped, A3-like paper in mm", svg.includes('viewBox="-2.5 -82.5 105 85"') && svg.includes('width="420mm" height="340mm"'), svg.slice(0, 300));
    const parsed = await b.ev(`(() => { const d = new DOMParser().parseFromString(${q(svg)}, "image/svg+xml"); if (d.querySelector("parsererror")) return "error"; return [d.querySelectorAll("circle").length, d.querySelectorAll("polyline").length, d.querySelectorAll("polygon").length, d.querySelectorAll("text").length].join(","); })()`);
    check("SVG parses in the browser: 9 circles (8 + point), 17 polylines, 1 polygon, 2 texts", parsed === "9,17,1,2", parsed);

    const pdf = await PDFDocument.load(new Uint8Array((await downloadResult(b, dl, at("pdf"))).bytes));
    const page = pdf.getPage(0);
    check("PDF: one page, 420 x 340 mm", pdf.getPageCount() === 1 && Math.abs(page.getWidth() - (420 * 72) / 25.4) < 0.05 && Math.abs(page.getHeight() - (340 * 72) / 25.4) < 0.05, `${page.getWidth()}x${page.getHeight()}`);

    const png = (await downloadResult(b, dl, at("png"))).bytes;
    // drawing (x, y) -> pixel: 2400 px across 420 mm, 4 mm per unit, 10 mm margin, y down from maxY = 80
    const pix = (x, y) => [Math.round(((x * 4 + 10) * 2400) / 420), Math.round((((80 - y) * 4 + 10) * 2400) / 420)];
    const solid = await decodeInBrowser(b, png, "image/png", ...pix(75, 10));
    const paper = await decodeInBrowser(b, png, "image/png", ...pix(50, 30));
    check("PNG: about 2400 x 1943 px", Math.abs(solid.w - 2400) <= 2 && Math.abs(solid.h - 1943) <= 3, `${solid.w}x${solid.h}`);
    check("PNG: the yellow SOLID is yellow, the circle's middle is white paper", solid.px[0] > 200 && solid.px[1] > 200 && solid.px[2] < 80 && paper.px.slice(0, 3).every((c) => c > 240), JSON.stringify([solid.px, paper.px]));
  });

  await section("drawings: 2018 DXF with Arabic text (Arabic UI) -> SVG keeps the text, PDF draws it", async () => {
    const input = join(out, "floor.dxf");
    copyFileSync(join(SAMPLES, "modern-2018.dxf"), input);
    await freshApp(b, base, "ar");
    await addFiles(b, [input]);
    await clickWedge(b, "convert:svg");
    await clickWedge(b, "convert:pdf");
    const names = await waitResults(b, 2, 60000);
    const svg = (await downloadResult(b, dl, names.findIndex((n) => n.endsWith(".svg")))).bytes.toString("utf8");
    check("SVG: Arabic TEXT and MTEXT lines in logical order", svg.includes(">مخطط الطابق الأول</text>") && svg.includes(">Arabic: مطبخ</text>") && svg.includes(">Room 101</text>"));
    const width = await b.ev(`(async () => { const img = new Image(); img.src = URL.createObjectURL(new Blob([${q(svg)}], { type: "image/svg+xml" })); await img.decode(); return img.naturalWidth; })()`);
    check("the browser draws the SVG", width > 100, String(width));
    const pdfBytes = new Uint8Array((await downloadResult(b, dl, names.findIndex((n) => n.endsWith(".pdf")))).bytes);
    const pdf = await PDFDocument.load(pdfBytes);
    // image XObjects are streams (never packed in object streams), so their dictionaries are readable in the raw file
    const images = (Buffer.from(pdfBytes).toString("latin1").match(/\/Subtype \/Image/g) ?? []).length;
    check("PDF: a true-size page (wider than 150 mm) and the two Arabic lines drawn as pictures of text", pdf.getPage(0).getWidth() > (150 * 72) / 25.4 && images >= 2, `images ${images}`);
  });

  await section("drawings: a binary DXF is refused with a clear message", async () => {
    const input = join(out, "binary.dxf");
    const bytes = Buffer.concat([Buffer.from("AutoCAD Binary DXF\r\n\x1a\0", "latin1"), Buffer.alloc(64)]);
    (await import("node:fs")).writeFileSync(input, bytes);
    await freshApp(b, base, "en");
    await addFiles(b, [input]);
    await clickWedge(b, "convert:svg");
    let jobs = [];
    for (let i = 0; i < 40 && !jobs.some((t) => /ASCII DXF/.test(t)); i++) {
      await new Promise((r) => setTimeout(r, 150));
      jobs = await b.ev("[...document.querySelectorAll('[data-testid=jobs] li')].map(e => e.textContent)");
    }
    check("binary DXF: `Binary DXF: save it as ASCII DXF.`", jobs.some((t) => /Binary DXF: save it as ASCII DXF/.test(t)), JSON.stringify(jobs));
    check("fixture is the shared one", readFileSync(join(SAMPLES, "basic-r12.dxf")).length > 1000);
  });
}
