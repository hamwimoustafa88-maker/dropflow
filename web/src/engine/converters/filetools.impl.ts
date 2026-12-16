// SPDX-License-Identifier: GPL-3.0-or-later
// Work behind ./filetools (see there). Nothing leaves the page: files are read with Blob APIs and hashed with WebCrypto.

import { toHex } from "../lib/md5-digest";
import { DUMP_BYTES, buildReport } from "../lib/inspect/report";
import { WINDOW_BYTES, detect, extensionOfName, suggestExtension } from "../lib/inspect/signatures";
import { decodeTextFile } from "../lib/inspect/text-sniff";
import { duplicatesCsv, duplicatesText, orderGroups, type DuplicateGroup } from "../lib/duplicates";
import { ALL_KINDS, applyMask, counts, find, type MaskStyle, type PiiKind } from "../lib/pii";
import { reportLanguage, rs } from "../lib/report-text";
import { compareTexts, comparisonHtml, unifiedPatch } from "../lib/text-compare";
import { encodePng } from "../lib/png-encode";
import { barsFor, parseColor, peaksOf, renderWaveform } from "../lib/waveform";
import { mimeOfExt } from "../lib/sniff";
import { sanitizeFileName, stemOf } from "../names";
import { ConvertError, throwIfAborted, type Job, type ProgressFn } from "../types";

const TEXT = "text/plain;charset=utf-8";
const bool = (job: Job, key: string, fallback: boolean) => (typeof job.options[key] === "boolean" ? (job.options[key] as boolean) : fallback);
const str = (job: Job, key: string, fallback: string) => (typeof job.options[key] === "string" ? (job.options[key] as string) : fallback);
const num = (job: Job, key: string, fallback: number, min: number, max: number) => {
  const v = job.options[key];
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
};
const named = (stem: string, suffix: string, ext: string) => `${sanitizeFileName(stem)} (${suffix})${ext ? "." + ext : ""}`;

async function sha256(blob: Blob): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
}

export async function runFileTool(job: Job, onProgress: ProgressFn, signal: AbortSignal): Promise<File[]> {
  if (job.files.length === 0) throw new ConvertError("noFiles");
  throwIfAborted(signal);
  switch (job.operation) {
    case "gen.inspect": return inspect(job, onProgress, signal);
    case "gen.duplicates": return duplicates(job, onProgress, signal);
    case "txt.compare": return compare(job, onProgress, signal);
    case "txt.redact-pii": return redact(job, onProgress, signal);
    case "aud.waveform": return waveform(job, onProgress, signal);
  }
  throw new ConvertError("unsupported");
}

async function inspect(job: Job, onProgress: ProgressFn, signal: AbortSignal): Promise<File[]> {
  const file = job.files[0];
  const head = new Uint8Array(await file.slice(0, WINDOW_BYTES).arrayBuffer());
  const tail = file.size <= head.length ? head : new Uint8Array(await file.slice(Math.max(0, file.size - WINDOW_BYTES - 22)).arrayBuffer());
  const type = detect(head, tail, file.size);
  onProgress(0.2);
  const hash = await sha256(file);
  throwIfAborted(signal);
  onProgress(0.9);
  const language = reportLanguage(job.locale, job.options.language);
  const suggested = suggestExtension(type, extensionOfName(file.name));
  const out: File[] = [];
  let copyName: string | undefined;
  if (suggested !== null && bool(job, "fixExtension", false)) {
    copyName = named(stemOf(file.name), "fixed", suggested);
    out.push(new File([file], copyName, { type: type.mime }));
  }
  const report = buildReport({ fileName: file.name, size: file.size, type, sha256: hash, firstBytes: head.subarray(0, DUMP_BYTES), modified: new Date(file.lastModified) }, language, copyName);
  out.unshift(new File([report], named(stemOf(file.name), "inspection", "txt"), { type: TEXT }));
  onProgress(1);
  return out;
}

async function duplicates(job: Job, onProgress: ProgressFn, signal: AbortSignal): Promise<File[]> {
  const includeEmpty = bool(job, "includeEmpty", false);
  const pathOf = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
  const bySize = new Map<number, File[]>();
  let emptySkipped = 0;
  for (const f of job.files) {
    if (f.size === 0 && !includeEmpty) {
      emptySkipped++;
      continue;
    }
    bySize.set(f.size, [...(bySize.get(f.size) ?? []), f]);
  }
  const candidates = [...bySize.values()].filter((g) => g.length > 1);
  const total = candidates.reduce((n, g) => n + g.reduce((m, f) => m + f.size, 0), 0);
  let done = 0;
  const groups: DuplicateGroup[] = [];
  for (const same of candidates) {
    const byHash = new Map<string, string[]>();
    for (const f of same) {
      throwIfAborted(signal);
      const h = await sha256(f);
      byHash.set(h, [...(byHash.get(h) ?? []), pathOf(f)]);
      done += f.size;
      onProgress(total === 0 ? 0.9 : Math.min(0.95, (0.95 * done) / total));
    }
    for (const [h, paths] of byHash) if (paths.length > 1) groups.push({ size: same[0].size, sha256: h, paths });
  }
  const scan = {
    files: job.files.length,
    bytes: job.files.reduce((n, f) => n + f.size, 0),
    folders: 0,
    chosenFiles: job.files.length,
    groups: orderGroups(groups),
    unreadable: [],
    emptySkipped,
  };
  const language = reportLanguage(job.locale, job.options.language);
  onProgress(1);
  return [
    new File([duplicatesText(scan, language)], "duplicates (report).txt", { type: TEXT }),
    new File(["\ufeff" + duplicatesCsv(scan)], "duplicates (report).csv", { type: "text/csv;charset=utf-8" }),
  ];
}

async function readText(file: File): Promise<string> {
  const decoded = decodeTextFile(new Uint8Array(await file.arrayBuffer()));
  if (!decoded) throw new ConvertError("notText", { name: file.name });
  return decoded.text;
}

async function compare(job: Job, onProgress: ProgressFn, signal: AbortSignal): Promise<File[]> {
  if (job.files.length !== 2) throw new ConvertError("needExactlyTwo");
  const [a, b] = job.files;
  const [ta, tb] = [await readText(a), await readText(b)];
  throwIfAborted(signal);
  onProgress(0.2);
  const options = { ignoreWhitespace: bool(job, "ignoreWhitespace", false), ignoreCase: bool(job, "ignoreCase", false) };
  const c = compareTexts(ta, tb, options);
  throwIfAborted(signal);
  const language = reportLanguage(job.locale, job.options.language);
  const out = [new File([comparisonHtml(c, a.name, b.name, language, options)], named(stemOf(a.name), "comparison", "html"), { type: "text/html;charset=utf-8" })];
  if (!c.identical) out.push(new File([unifiedPatch(c, a.name, b.name)], named(stemOf(a.name), "comparison", "patch"), { type: TEXT }));
  onProgress(1);
  return out;
}

async function redact(job: Job, onProgress: ProgressFn, signal: AbortSignal): Promise<File[]> {
  const file = job.files[0];
  const decoded = decodeTextFile(new Uint8Array(await file.arrayBuffer()));
  if (!decoded) throw new ConvertError("notText", { name: file.name });
  throwIfAborted(signal);
  const kinds = new Set<PiiKind>(ALL_KINDS.filter((k) => bool(job, k, true)));
  if (kinds.size === 0) throw new ConvertError("noPiiKinds");
  const mask = str(job, "mask", "label") as MaskStyle;
  const spans = find(decoded.text, kinds);
  if (spans.length === 0) throw new ConvertError("noPii");
  onProgress(0.8);
  const redacted = applyMask(decoded.text, spans, mask === "stars" || mask === "partial" ? mask : "label");
  const ext = extensionOfName(file.name);
  const language = reportLanguage(job.locale, undefined);
  const summary = rs(language, "pii.title") + "\n" + rs(language, "note.pii.summary", ...counts(spans)) + "\n" + rs(language, "inspect.privacy") + "\n";
  onProgress(1);
  return [
    new File([decoded.encoding.bom ? "\ufeff" + redacted : redacted], named(stemOf(file.name), "redacted", ext), { type: mimeOfExt(ext) || TEXT }),
    new File([summary], named(stemOf(file.name), "redaction summary", "txt"), { type: TEXT }),
  ];
}

async function waveform(job: Job, onProgress: ProgressFn, signal: AbortSignal): Promise<File[]> {
  const file = job.files[0];
  const style = {
    width: num(job, "width", 1600, 200, 8000),
    height: num(job, "height", 400, 60, 4000),
    mirrored: str(job, "style", "mirrored") !== "bars",
    color: str(job, "color", "#6D4AFF").trim() || "#6D4AFF",
    background: str(job, "background", "#FBF9F6").trim() || "#FBF9F6",
    axis: bool(job, "axis", false),
  };
  if (!parseColor(style.color, false) || !parseColor(style.background, true)) throw new ConvertError("badColor");
  const Ctx = globalThis.OfflineAudioContext as typeof OfflineAudioContext | undefined;
  if (!Ctx) throw new ConvertError("decodeFailed");
  // the browser's own decoder; the sample rate only matters for its resampling
  const context = new Ctx(1, 1, 8000);
  let audio: AudioBuffer;
  try {
    audio = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new ConvertError("noAudio");
  }
  throwIfAborted(signal);
  onProgress(0.6);
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const pixels = renderWaveform(peaksOf(channels, barsFor(style.width)), style, audio.duration);
  const png = await encodePng(pixels, style.width, style.height);
  onProgress(1);
  return [new File([png as BlobPart], named(stemOf(file.name), "waveform", "png"), { type: "image/png" })];
}
