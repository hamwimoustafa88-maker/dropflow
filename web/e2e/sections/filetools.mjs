// File tools of the jellykit round, checked for real in the browser: values and files produced, read back, Arabic and English, and no
// request to another origin while they run.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  addFiles, allWedgeIds, check, clickWedge, decodeInBrowser, downloadResult, freshApp, isPng, runPanel, section, selectTab, setDownloadDir, setOption, waitResults,
} from "../helpers.mjs";

export async function fileTools({ b, base, out, files }) {
  const dl = join(out, "dl-filetools");
  await setDownloadDir(b, dl);
  const origin = new URL(base).origin;
  const before = b.requests.length;

  await section("gen.inspect: a PNG named .jpg is called out, a fixed copy is made, the original untouched", async () => {
    const png = readFileSync(files.png);
    const fake = join(out, "صورة مزيفة.jpg");
    writeFileSync(fake, png);
    await freshApp(b, base, "ar");
    await addFiles(b, [fake]);
    await selectTab(b, "tools");
    await clickWedge(b, "gen.inspect");
    await setOption(b, "fixExtension", true);
    await runPanel(b);
    const names = await waitResults(b, 2);
    check("ar: `صورة مزيفة (inspection).txt` + `صورة مزيفة (fixed).png`", names.join(",") === "صورة مزيفة (inspection).txt,صورة مزيفة (fixed).png", names.join(","));
    const report = (await downloadResult(b, dl, 0)).bytes.toString("utf8");
    check("Arabic report: real type PNG, wrong extension named, SHA-256 right", report.includes("النوع الحقيقي: PNG (صورة)") && report.includes("لا يطابق المحتوى") && report.includes(createHash("sha256").update(png).digest("hex")), report.slice(0, 300));
    check("hex dump of the first bytes", report.includes("00000000  89 50 4e 47 0d 0a 1a 0a"));
    const copy = (await downloadResult(b, dl, 1)).bytes;
    check("the fixed copy is byte-identical to the original", Buffer.compare(copy, png) === 0);

    await freshApp(b, base, "en");
    await addFiles(b, [files.txt]);
    await selectTab(b, "tools");
    await clickWedge(b, "gen.inspect");
    await runPanel(b);
    await waitResults(b, 1);
    const en = (await downloadResult(b, dl, 0)).bytes.toString("utf8");
    check("en: a text file is plain ASCII text with a matching extension", en.includes("Real type: text") && en.includes("Text encoding: ASCII") && en.includes(".txt — matches the content"), en.slice(0, 300));
  });

  await section("txt.compare: two texts -> side-by-side HTML (RTL in Arabic, no scripts) + unified patch", async () => {
    const a = join(out, "قديم.txt");
    const c = join(out, "new.txt");
    writeFileSync(a, "السلام عليكم\nline two\nthree\n");
    writeFileSync(c, "السلام عليكم ورحمة الله\nline two\nthree\nfour\n");
    await freshApp(b, base, "ar");
    await addFiles(b, [a, c]);
    await selectTab(b, "tools");
    await clickWedge(b, "txt.compare");
    await runPanel(b);
    const names = await waitResults(b, 2);
    check("`قديم (comparison).html` and `.patch`", names.join(",") === "قديم (comparison).html,قديم (comparison).patch", names.join(","));
    const html = (await downloadResult(b, dl, 0)).bytes.toString("utf8");
    check("page is Arabic RTL, highlights the added words, has no script", html.includes('<html lang="ar" dir="rtl">') && html.includes("<ins> ورحمة الله</ins>") && !/<script/i.test(html));
    const patch = (await downloadResult(b, dl, 1)).bytes.toString("utf8");
    check("patch is a unified diff", patch === "--- a/قديم.txt\n+++ b/new.txt\n@@ -1,3 +1,4 @@\n-السلام عليكم\n+السلام عليكم ورحمة الله\n line two\n three\n+four\n", JSON.stringify(patch));
  });

  await section("txt.redact-pii: e-mail, Lebanese phone in Arabic-Indic digits, card and IBAN are hidden", async () => {
    const csv = join(out, "عملاء.csv");
    writeFileSync(csv, "name,email,phone,card,iban\nسامي,sami@example.com,٠٣ ١٢٣ ٤٥٦,4111 1111 1111 1111,LB62 0999 0000 0001 0019 0122 9114\n");
    await freshApp(b, base, "en");
    await addFiles(b, [csv]);
    await selectTab(b, "tools");
    await clickWedge(b, "txt.redact-pii");
    await runPanel(b);
    const names = await waitResults(b, 2);
    check("`عملاء (redacted).csv` + summary", names[0] === "عملاء (redacted).csv", names.join(","));
    const redacted = (await downloadResult(b, dl, 0)).bytes.toString("utf8");
    check("all four hidden, the rest kept", redacted === "name,email,phone,card,iban\nسامي,[EMAIL],[PHONE],[CARD],[IBAN]\n", JSON.stringify(redacted));
    const summary = (await downloadResult(b, dl, 1)).bytes.toString("utf8");
    check("summary counts them", summary.includes("e-mails: 1, phones: 1, IBANs: 1, cards: 1"), summary);
  });

  await section("gen.duplicates: identical files grouped, nothing deleted", async () => {
    const copy = join(out, "photo copy.png");
    writeFileSync(copy, readFileSync(files.png));
    await freshApp(b, base, "en");
    await addFiles(b, [files.png, copy, files.png2]);
    await selectTab(b, "tools");
    await clickWedge(b, "gen.duplicates");
    await runPanel(b);
    const names = await waitResults(b, 2);
    check("`duplicates (report).txt` and `.csv`", names.join(",") === "duplicates (report).txt,duplicates (report).csv", names.join(","));
    const text = (await downloadResult(b, dl, 0)).bytes.toString("utf8");
    check("one group with both copies; says nothing was deleted", text.includes("Groups of identical files: 1 (2 files in them)") && text.includes("photo copy.png") && text.includes("did not delete"), text.slice(0, 400));
  });

  await section("aud.waveform: a PNG of the sound at the chosen size", async () => {
    await freshApp(b, base, "en");
    await addFiles(b, [files.wav]);
    await b.waitFor("document.querySelector('[data-wheel=tools]') && !document.querySelector('[data-wheel=tools]').disabled", 90000, "wheels after the media engine probe");
    await selectTab(b, "tools");
    const ids = await allWedgeIds(b);
    check("a sound offers the waveform picture", ids.includes("aud.waveform"), ids.join(","));
    await clickWedge(b, "aud.waveform");
    await setOption(b, "width", 800);
    await setOption(b, "height", 200);
    await setOption(b, "axis", true);
    await runPanel(b);
    const names = await waitResults(b, 1, 60000);
    check("`tone (waveform).png`", names[0] === "tone (waveform).png", names.join(","));
    const png = (await downloadResult(b, dl, 0)).bytes;
    writeFileSync(join(out, "waveform-e2e.png"), png);
    const d = await decodeInBrowser(b, png, "image/png", 0, 0);
    check("valid PNG, 800 x 200, paper background in the corner", isPng(png) && d.w === 800 && d.h === 200 && d.px.join(",") === "251,249,246,255", JSON.stringify(d));
  });

  await section("social sizes and barcodes on the image tools", async () => {
    await freshApp(b, base, "en");
    await addFiles(b, [files.png]);
    await selectTab(b, "tools");
    await clickWedge(b, "img.resize");
    await setOption(b, "preset", "youtube-thumbnail");
    await runPanel(b);
    await waitResults(b, 1);
    const jpg = (await downloadResult(b, dl, 0)).bytes;
    const d = await decodeInBrowser(b, jpg, "image/jpeg");
    check("YouTube thumbnail preset: 1280 x 720 JPG", d.w === 1280 && d.h === 720 && jpg[0] === 0xff && jpg[1] === 0xd8, JSON.stringify(d));

    await clickWedge(b, "img.qr");
    await setOption(b, "mode", "Make barcode");
    await setOption(b, "symbology", "EAN-13");
    await setOption(b, "text", "590123412345");
    await setOption(b, "format", "SVG");
    await runPanel(b);
    await waitResults(b, 2);
    const svg = (await downloadResult(b, dl, 1)).bytes.toString("utf8");
    check("EAN-13 SVG with the check digit added", svg.startsWith("<svg") && svg.includes(">5901234123457</text>"), svg.slice(0, 120));
  });

  const foreign = b.requests.slice(before).filter((r) => {
    try {
      const u = new URL(r.url);
      return !["blob:", "data:", "about:"].includes(u.protocol) && u.origin !== origin;
    } catch {
      return true;
    }
  });
  check("file tools: no request to another origin", foreign.length === 0, foreign.slice(0, 3).map((r) => r.url).join(" | "));
}
