// Shared fixtures with the Windows app (fixtures/file-tools/*): the website must give the same answers byte for byte.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import catalog from "../../data/catalog.json";
import { fileToolsConverter } from "../converters/filetools";
import { DUMP_BYTES, buildReport, hexDump } from "../lib/inspect/report";
import { WINDOW_BYTES, detect, extensionOfName, suggestExtension } from "../lib/inspect/signatures";
import { decodeTextFile } from "../lib/inspect/text-sniff";
import { duplicatesCsv, duplicatesText, orderGroups } from "../lib/duplicates";
import { ALL_KINDS, applyMask, find, ibanValid, luhn } from "../lib/pii";
import { grouped, human } from "../lib/report-text";
import { compareTexts, comparisonHtml, unifiedPatch } from "../lib/text-compare";
import { sequenceDiff } from "../lib/text-diff";
import { renderWaveform, timeLabel } from "../lib/waveform";
import { checkDigit, encodeBarcode, barcodeSvg } from "../lib/barcode";
import { padRect, SOCIAL_SIZES } from "../lib/social-sizes";
import { registry } from "../registry";
import { buildWheels } from "../wheel";
import { ConvertError, type Job, type OptionValues } from "../types";

const fx = (name: string) => readFileSync(new URL(`./fixtures/file-tools/${name}`, import.meta.url), "utf8");
const json = <T>(name: string) => JSON.parse(fx(name)) as T;
const hex = (h: string) => new Uint8Array(h.match(/../g)?.map((x) => parseInt(x, 16)) ?? []);

interface SigCase { name: string; hex: string; expect: { format: string; kind: string; ext: string; suggested: string | null; encoding?: string | null } }

describe("gen.inspect signatures (shared with Windows)", () => {
  for (const c of json<SigCase[]>("inspect-signatures.json")) {
    it(c.name, () => {
      const bytes = hex(c.hex);
      const head = bytes.subarray(0, Math.min(bytes.length, WINDOW_BYTES));
      const tail = bytes.subarray(Math.max(0, bytes.length - WINDOW_BYTES - 22));
      const t = detect(head, tail, bytes.length);
      expect([t.format, t.kind, t.ext]).toEqual([c.expect.format, c.expect.kind, c.expect.ext]);
      expect(suggestExtension(t, extensionOfName(c.name))).toBe(c.expect.suggested);
      if (c.expect.encoding) expect(t.encoding?.name).toBe(c.expect.encoding);
    });
  }

  it("writes the report with the same lines as Windows, in both languages", () => {
    const png = hex(json<SigCase[]>("inspect-signatures.json").find((c) => c.name === "photo.jpg")!.hex);
    const type = detect(png, png, png.length);
    const report = buildReport({ fileName: "photo.jpg", size: png.length, type, sha256: "ab".repeat(32), firstBytes: png.subarray(0, DUMP_BYTES) }, "en", "photo (fixed).png");
    expect(report).toContain("Real type: PNG (image)\n");
    expect(report).toContain("Extension: .jpg — does NOT match the content: this .jpg file is really PNG (image). The right extension is .png\n");
    expect(report).toContain("A copy with the right extension was saved: photo (fixed).png\n");
    expect(report).toContain("00000000  89 50 4e 47 0d 0a 1a 0a  00 00 00 0d 49 48 44 52  |.PNG........IHDR|\n");
    const ar = buildReport({ fileName: "photo.jpg", size: png.length, type, sha256: "ab".repeat(32), firstBytes: png }, "ar");
    expect(ar).toContain("النوع الحقيقي: PNG (صورة)");
    expect(hexDump(new TextEncoder().encode("Hello, DropFlow!\n"))).toBe(
      "00000000  48 65 6c 6c 6f 2c 20 44  72 6f 70 46 6c 6f 77 21  |Hello, DropFlow!|\n00000010  0a                                                |.|\n",
    );
    expect(grouped(1234567)).toBe("1,234,567");
    expect(human(12345)).toBe("12.1 KB");
  });

  it("decodes Windows-1256 Arabic text", () => {
    const bytes = hex(json<SigCase[]>("inspect-signatures.json").find((c) => c.name === "old-arabic.txt")!.hex);
    expect(decodeTextFile(bytes)?.text.trim()).toBe("هذا نص عربي قديم مكتوب بترميز ويندوز");
  });
});

interface CompareCase { id: string; a: string; b: string; ignoreWhitespace: boolean; ignoreCase: boolean }

describe("txt.compare (golden files written by the Windows code)", () => {
  for (const c of json<CompareCase[]>("compare-cases.json")) {
    it(c.id, () => {
      const o = { ignoreWhitespace: c.ignoreWhitespace, ignoreCase: c.ignoreCase };
      const cmp = compareTexts(c.a, c.b, o);
      expect(unifiedPatch(cmp, "a.txt", "b.txt")).toBe(fx(`compare-${c.id}.patch`));
      expect(comparisonHtml(cmp, "a.txt", "b.txt", "en", o)).toBe(fx(`compare-${c.id}.en.html`));
      expect(comparisonHtml(cmp, "a.txt", "b.txt", "ar", o)).toBe(fx(`compare-${c.id}.ar.html`));
    });
  }

  it("finds a minimal diff and falls back under a tiny budget", () => {
    const runs = sequenceDiff([1, 2, 3, 1, 2, 2, 1], [3, 2, 1, 2, 1, 3]);
    expect(runs.filter((r) => r.kind !== "equal").reduce((n, r) => n + r.aEnd - r.aStart + r.bEnd - r.bStart, 0)).toBe(5);
    expect(sequenceDiff([1, 2, 3, 4, 5, 6], [1, 9, 8, 7, 6], 1).map((r) => r.kind)).toEqual(["equal", "delete", "insert", "equal"]);
  });
});

describe("txt.redact-pii (shared with Windows)", () => {
  for (const c of json<{ id: string; text: string; label: string; stars: string; partial: string }[]>("pii-cases.json")) {
    it(c.id, () => {
      const spans = find(c.text, new Set(ALL_KINDS));
      expect(applyMask(c.text, spans, "label")).toBe(c.label);
      expect(applyMask(c.text, spans, "stars")).toBe(c.stars);
      expect(applyMask(c.text, spans, "partial")).toBe(c.partial);
    });
  }
  it("checks IBAN and Luhn", () => {
    expect(ibanValid("LB62099900000001001901229114")).toBe(true);
    expect(ibanValid("GB82WEST12345698765433")).toBe(false);
    expect(luhn("4111111111111111")).toBe(true);
  });
});

describe("gen.duplicates report (shared with Windows)", () => {
  it("writes the same text and CSV", () => {
    const f = json<{ files: number; bytes: number; folders: number; chosenFiles: number; emptySkipped: number; groups: { size: number; sha256: string; paths: string[] }[]; unreadable: string[] }>("duplicates-case.json");
    const scan = { ...f, groups: orderGroups(f.groups) };
    expect(duplicatesText(scan, "en")).toBe(fx("duplicates.en.txt"));
    expect(duplicatesText(scan, "ar")).toBe(fx("duplicates.ar.txt"));
    expect(duplicatesCsv(scan)).toBe(fx("duplicates.csv"));
  });
});

describe("aud.waveform picture (shared with Windows)", () => {
  for (const c of json<{ id: string; peaks: number[]; duration: number; style: { width: number; height: number; mirrored: boolean; color: string; background: string; axis: boolean }; sha256: string }[]>("waveform-render.json")) {
    it(c.id, () => {
      const px = renderWaveform(c.peaks, c.style, c.duration);
      expect(createHash("sha256").update(px).digest("hex")).toBe(c.sha256);
    });
  }
  it("labels times", () => {
    expect(timeLabel(65, false)).toBe("1:05");
    expect(timeLabel(3665, true)).toBe("1:01:05");
  });
});

describe("barcodes (own encoders)", () => {
  it("EAN-13 matches the published example and adds the check digit", () => {
    expect(checkDigit("590123412345")).toBe("7");
    const { content, modules } = encodeBarcode("ean13", "590123412345");
    expect(content).toBe("5901234123457");
    expect(modules.length).toBe(95);
    const fixture = json<{ symbology: string; text: string; content: string; modules: string }[]>("barcode-cases.json");
    for (const c of fixture) {
      const r = encodeBarcode(c.symbology as "ean13" | "code128", c.text);
      expect(r.content).toBe(c.content);
      expect(r.modules.map((m) => (m ? "1" : "0")).join("")).toBe(c.modules);
    }
  });
  it("refuses a wrong check digit and non-ASCII Code 128", () => {
    expect(() => encodeBarcode("ean13", "5901234123458")).toThrow(ConvertError);
    expect(() => encodeBarcode("code128", "مرحبا")).toThrow(ConvertError);
  });
  it("draws an SVG with the digits under the bars", () => {
    const svg = barcodeSvg("ean13", "590123412345", "#000", "#fff", 600, true);
    expect(svg).toContain(">5901234123457</text>");
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
  });
});

describe("social sizes", () => {
  it("are the same list as the Windows presets", () => {
    expect(SOCIAL_SIZES.map((s) => `${s.id}:${s.width}x${s.height}`)).toEqual([
      "youtube-thumbnail:1280x720", "open-graph:1200x630", "instagram-post:1080x1080", "instagram-portrait:1080x1350",
      "instagram-story:1080x1920", "x-header:1500x500", "linkedin-banner:1584x396", "whatsapp-status:1080x1920",
    ]);
    expect(padRect(1000, 500, 1080, 1080)).toEqual({ x: 0, y: 270, width: 1080, height: 540 });
  });
});

const job = (operation: string, files: File[], options: OptionValues = {}, locale = "en"): Job => ({ id: "j", operation, files, options, locale });
const run = (j: Job) => fileToolsConverter.run(j, () => {}, new AbortController().signal);

describe("file tools converter", () => {
  it("is in the catalog for the web and offered where it applies", () => {
    for (const id of ["gen.inspect", "gen.duplicates", "txt.compare", "txt.redact-pii", "aud.waveform"]) {
      expect(catalog.tools.find((t) => t.id === id)?.platforms).toContain("web");
    }
    const caps = { hasResults: false, canShare: false, hasText: false };
    const tools = (names: string[]) => buildWheels(names.map((name) => ({ name, size: 1 })), registry, caps).tools.map((w) => w.operation);
    expect(tools(["photo.jpg"])).toContain("gen.inspect");
    expect(tools(["a.txt", "b.md"])).toContain("txt.compare");
    expect(tools(["a.txt", "b.md", "c.txt"])).not.toContain("txt.compare");
    expect(tools(["a.txt"])).toContain("txt.redact-pii");
    expect(tools(["a.jpg", "b.jpg"])).toContain("gen.duplicates");
    expect(tools(["a.jpg"])).not.toContain("gen.duplicates");
    expect(tools(["song.mp3"])).toContain("aud.waveform");
  });

  it("inspects a PNG named .jpg and offers a fixed copy", async () => {
    const png = hex(json<SigCase[]>("inspect-signatures.json").find((c) => c.name === "photo.jpg")!.hex);
    const out = await run(job("gen.inspect", [new File([png], "صورة.jpg")], { fixExtension: true }, "ar"));
    expect(out.map((f) => f.name)).toEqual(["صورة (inspection).txt", "صورة (fixed).png"]);
    expect(await out[0].text()).toContain("النوع الحقيقي: PNG (صورة)");
    expect(new Uint8Array(await out[1].arrayBuffer())).toEqual(png);
  });

  it("compares two texts into html + patch", async () => {
    const out = await run(job("txt.compare", [new File(["one\ntwo\n"], "a.txt"), new File(["one\n2\n"], "b.txt")]));
    expect(out.map((f) => f.name)).toEqual(["a (comparison).html", "a (comparison).patch"]);
    expect(await out[1].text()).toBe("--- a/a.txt\n+++ b/b.txt\n@@ -1,2 +1,2 @@\n one\n-two\n+2\n");
    await expect(run(job("txt.compare", [new File(["x"], "a.txt")]))).rejects.toThrow(ConvertError);
  });

  it("hides personal data and writes a summary", async () => {
    const out = await run(job("txt.redact-pii", [new File(["mail sami@example.com, call ٠٣ ١٢٣ ٤٥٦\n"], "notes.txt")]));
    expect(out.map((f) => f.name)).toEqual(["notes (redacted).txt", "notes (redaction summary).txt"]);
    expect(await out[0].text()).toBe("mail [EMAIL], call [PHONE]\n");
    expect(await out[1].text()).toContain("e-mails: 1, phones: 1");
    await expect(run(job("txt.redact-pii", [new File(["nothing here"], "clean.txt")]))).rejects.toThrow(/noPii/);
  });

  it("finds duplicates among selected files and never touches them", async () => {
    const a = new File(["same"], "a.txt");
    const b = new File(["same"], "b.txt");
    const c = new File(["diff"], "c.txt");
    const out = await run(job("gen.duplicates", [a, b, c]));
    expect(out.map((f) => f.name)).toEqual(["duplicates (report).txt", "duplicates (report).csv"]);
    const text = await out[0].text();
    expect(text).toContain("Groups of identical files: 1 (2 files in them)");
    expect(text).toContain("DropFlow did not delete, move or change any file.");
  });
});
