// SPDX-License-Identifier: GPL-3.0-or-later
// DXF drawings in the browser (catalog category `cad`): our own DXF reader (engine/lib/dxf.ts, a port of the Windows one) to SVG,
// vector PDF (pdf-lib) and PNG. SVG and PDF run in the Web Worker; PNG draws the SVG through <img> + canvas, so it needs the page.
// Light manifest: the work loads from ./cad.impl.

import { normalizeExt } from "../names";
import type { Converter, Job, ProgressFn } from "../types";

export const CAD_TARGETS: readonly string[] = ["svg", "pdf", "png"];
const MAX_BYTES = 512 * 1024 * 1024;

export const cadConverter: Converter = {
  id: "cad",
  operations: CAD_TARGETS.map((t) => `convert:${t}`),
  supports(operation, ext) {
    if (!operation.startsWith("convert:")) return false;
    return normalizeExt(ext) === "dxf" && CAD_TARGETS.includes(operation.slice("convert:".length));
  },
  options: () => [],
  runtime: (operation) => (operation === "convert:png" ? "main" : "worker"),
  suffix: () => "converted",
  maxBytes: () => MAX_BYTES,
  async run(job: Job, onProgress: ProgressFn, signal: AbortSignal) {
    const impl = await import("./cad.impl");
    return impl.runCad(job, onProgress, signal);
  },
};
