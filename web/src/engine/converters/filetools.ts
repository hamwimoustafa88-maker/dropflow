// SPDX-License-Identifier: GPL-3.0-or-later
// File tools from the jellykit round: gen.inspect (real type from the bytes), gen.duplicates (identical files among the selected ones),
// txt.compare (two texts side by side + .patch), txt.redact-pii (hide personal data) and aud.waveform (a PNG picture of the sound).
// Light manifest; the work is in ./filetools.impl. The same algorithms run in the Windows app (shared fixtures keep them identical).

import { normalizeExt } from "../names";
import type { Converter, Job, ProgressFn, Runtime, ToolOption } from "../types";

const MIB = 1024 * 1024;

export const TEXT_COMPARE_EXTS: ReadonlySet<string> = new Set([
  "txt", "md", "csv", "tsv", "json", "jsonl", "xml", "html", "xhtml", "srt", "vtt", "log", "yaml", "ini", "cfg", "conf", "toml", "sql",
  "css", "js", "cs", "py", "java", "c", "cpp", "h", "sh", "ps1", "bat", "lrc", "sbv", "ass", "ttml", "tex", "properties", "env",
]);
export const PII_EXTS: ReadonlySet<string> = new Set([
  "txt", "md", "csv", "tsv", "json", "jsonl", "xml", "html", "xhtml", "yaml", "log", "srt", "vtt", "ini", "conf", "cfg", "eml", "vcf", "ics",
  "sql", "lrc", "sbv", "toml", "properties", "env",
]);
/** What the browser's own audio decoder reads (the sound of these videos too). */
export const WAVEFORM_EXTS: ReadonlySet<string> = new Set(["mp3", "m4a", "wav", "flac", "ogg", "opus", "aac", "mp4", "m4v", "mov", "webm"]);

const LANGUAGE: ToolOption = { key: "language", kind: "choice", default: "auto", choices: ["auto", "en", "ar"] };

const OPTIONS: Record<string, readonly ToolOption[]> = {
  "gen.inspect": [{ key: "fixExtension", kind: "bool", default: false }, LANGUAGE],
  "gen.duplicates": [{ key: "includeEmpty", kind: "bool", default: false }, LANGUAGE],
  "txt.compare": [{ key: "ignoreWhitespace", kind: "bool", default: false }, { key: "ignoreCase", kind: "bool", default: false }, LANGUAGE],
  "txt.redact-pii": [
    { key: "email", kind: "bool", default: true },
    { key: "phone", kind: "bool", default: true },
    { key: "iban", kind: "bool", default: true },
    { key: "card", kind: "bool", default: true },
    { key: "ip", kind: "bool", default: true },
    { key: "url", kind: "bool", default: true },
    { key: "mask", kind: "choice", default: "label", choices: ["label", "stars", "partial"] },
  ],
  "aud.waveform": [
    { key: "width", kind: "number", default: 1600, min: 200, max: 8000, step: 10 },
    { key: "height", kind: "number", default: 400, min: 60, max: 4000, step: 10 },
    { key: "style", kind: "choice", default: "mirrored", choices: ["mirrored", "bars"] },
    { key: "color", kind: "text", default: "#6D4AFF", placeholder: "#6D4AFF" },
    { key: "background", kind: "text", default: "#FBF9F6", placeholder: "#FBF9F6" },
    { key: "axis", kind: "bool", default: false },
  ],
};

const OPS = Object.keys(OPTIONS);

export const fileToolsConverter: Converter = {
  id: "filetools",
  operations: OPS,
  supports(operation, rawExt) {
    const ext = normalizeExt(rawExt);
    switch (operation) {
      case "gen.inspect":
      case "gen.duplicates":
        return true;
      case "txt.compare":
        return TEXT_COMPARE_EXTS.has(ext);
      case "txt.redact-pii":
        return PII_EXTS.has(ext);
      case "aud.waveform":
        return WAVEFORM_EXTS.has(ext);
      default:
        return false;
    }
  },
  options: (operation) => OPTIONS[operation] ?? [],
  // the waveform needs the page's audio decoder (no AudioContext in a worker)
  runtime: (operation): Runtime => (operation === "aud.waveform" ? "main" : "worker"),
  suffix: (operation) =>
    ({ "gen.inspect": "inspection", "gen.duplicates": "report", "txt.compare": "comparison", "txt.redact-pii": "redacted", "aud.waveform": "waveform" })[operation] ?? "result",
  // the tools name their files themselves: "name (inspection).txt" + "name (fixed).png", "duplicates (report).txt"...
  keepOutputNames: () => true,
  maxBytes: (operation) => (operation === "gen.inspect" || operation === "gen.duplicates" ? 1024 * MIB : operation === "aud.waveform" ? 300 * MIB : 32 * MIB),
  async run(job: Job, onProgress: ProgressFn, signal: AbortSignal) {
    return (await import("./filetools.impl")).runFileTool(job, onProgress, signal);
  },
};
