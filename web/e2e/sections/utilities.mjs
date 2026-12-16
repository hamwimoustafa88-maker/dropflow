import { sleep } from "../cdp.mjs";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { check, decodeInBrowser, section, setDownloadDir } from "../helpers.mjs";
import { utilitiesDev } from "./utilities-dev.mjs";

// Utilities (/tools): the hub lists every tool and filters as you type; each tool page runs in the browser with no request
// to another origin. Groups add their own checks below (one function per tool or per group).
export async function utilities({ b, base, out }) {
  await section("utilities: hub lists the tools, filters by Arabic and English words", async () => {
    for (const loc of ["en", "ar"]) {
      await b.goto(`${base}/${loc}/tools`, 1200);
      const n = await b.ev(`document.querySelectorAll('[data-testid^=utility-card-]').length`);
      check(`/${loc}/tools lists the utilities (${n})`, n >= 1, String(n));
    }
    await b.ev(`(() => {
      const el = document.querySelector('[data-testid=utility-search]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'مولد');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(200);
    const hit = await b.ev(`!!document.querySelector('[data-testid=utility-card-uuid-generator]')`);
    check("Arabic search 'مولد' (no shadda) finds the UUID generator", hit);
  });

  await section("utilities: UUID generator makes valid v7 IDs, nothing leaves the page", async () => {
    const before = b.requests.length;
    await b.goto(`${base}/en/tools/uuid-generator`, 1500);
    await b.waitFor("!!document.querySelector('[data-testid=uuid-generate]')", 10000, "uuid tool loaded");
    await b.ev(`(() => {
      const s = document.querySelector('[data-testid=uuid-version]');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '7');
      s.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(100);
    await b.click("[data-testid=uuid-generate]");
    await sleep(200);
    const out = await b.ev(`document.querySelector('[data-testid=uuid-output]').value.split('\\n')`);
    check("5 v7 UUIDs", out.length === 5 && out.every((u) => /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u)), JSON.stringify(out.slice(0, 2)));
    const foreign = b.requests.slice(before).map((r) => r.url).filter((u) => !u.startsWith(base) && !u.startsWith("data:") && !u.startsWith("blob:"));
    check("no request to another origin from the tool page", foreign.length === 0, JSON.stringify(foreign.slice(0, 3)));
  });

  await utilitiesDev({ b, base });
  await studioUtilities({ b, base, out });
}

// ======================================================================================================================
// studio group (design, social, media, business, calculators, time) — src/utilities/studio. Kept in its own block.
// ======================================================================================================================

/** Sets a React-controlled input/select/textarea value and fires the event React listens to. */
const setValue = async (b, selector, value) => {
  await setValueNow(b, selector, value);
  await sleep(40); // a person never types faster than React renders
};
const setValueNow = (b, selector, value) =>
  b.ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("no element ${selector.replace(/"/g, "'")}");
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))});
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  })()`);
const text = (b, selector) => b.ev(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
const keyText = (b, scope, key) => b.ev(`document.querySelector('[data-testid=${scope}] [data-key="${key}"]')?.textContent ?? null`);

async function openTool(b, base, locale, slug, ready) {
  await b.goto(`${base}/${locale}/tools/${slug}`, 1200);
  await b.waitFor(`!!document.querySelector(${JSON.stringify(ready)})`, 15000, `${slug} loaded`);
}

async function nextDownload(dir, before, timeoutMs = 15000) {
  const t0 = Date.now();
  for (;;) {
    const files = (existsSync(dir) ? readdirSync(dir) : []).filter((f) => !before.has(f) && !f.endsWith(".crdownload") && !f.endsWith(".tmp"));
    if (files.length) {
      await sleep(200);
      return { name: files[0], bytes: readFileSync(join(dir, files[0])) };
    }
    if (Date.now() - t0 > timeoutMs) throw new Error("download did not arrive");
    await sleep(120);
  }
}
const listDir = (dir) => new Set(existsSync(dir) ? readdirSync(dir) : []);

async function studioUtilities({ b, base, out }) {
  const dl = join(out, "studio-downloads");
  const startRequests = b.requests.length;

  await section("studio: Hijri ↔ Gregorian (Umm al-Qura), Arabic and English", async () => {
    await openTool(b, base, "ar", "hijri-converter", "[data-testid=hijri-gregorian]");
    await setValue(b, "[data-testid=hijri-gregorian]", "2025-03-01");
    await sleep(150);
    check("ar: 2025-03-01 = 1/9/1446 (1 Ramadan)", (await keyText(b, "hijri-result", "hijri-numeric")) === "1/9/1446", await keyText(b, "hijri-result", "hijri-numeric"));
    check("ar: long Hijri date says رمضان", /رمضان/.test(await keyText(b, "hijri-result", "hijri")), await keyText(b, "hijri-result", "hijri"));
    await setValue(b, "[data-testid=hijri-day]", "1");
    await setValue(b, "[data-testid=hijri-month]", "1");
    await setValue(b, "[data-testid=hijri-year]", "1447");
    await sleep(150);
    check("ar: 1 Muharram 1447 = 2025-06-26", (await keyText(b, "hijri-back", "iso")) === "2025-06-26", await keyText(b, "hijri-back", "iso"));
    for (const [sel, v] of [["hijri-month", "9"], ["hijri-year", "1446"], ["hijri-day", "30"]]) {
      await setValue(b, `[data-testid=${sel}]`, v);
      await sleep(120);
    }
    check("ar: 30 Ramadan 1446 does not exist (29-day month)", await b.ev("!!document.querySelector('[data-testid=hijri-invalid]')"));
    await openTool(b, base, "en", "hijri-converter", "[data-testid=hijri-gregorian]");
    await setValue(b, "[data-testid=hijri-gregorian]", "2024-06-16");
    await sleep(150);
    check("en: 2024-06-16 = 10/12/1445 (Eid al-Adha)", (await keyText(b, "hijri-result", "hijri-numeric")) === "10/12/1445", await keyText(b, "hijri-result", "hijri-numeric"));
  });

  await section("studio: zakat — 2.5 % above the nisab, prices typed by the user", async () => {
    for (const loc of ["en", "ar"]) {
      await openTool(b, base, loc, "zakat-calculator", "[data-testid=zakat-cash]");
      await setValue(b, "[data-testid=zakat-goldPrice]", "100");
      await setValue(b, "[data-testid=zakat-silverPrice]", "1");
      await setValue(b, "[data-testid=zakat-cash]", "10000");
      await b.click("[data-testid=zakat-basis] [data-value=gold]");
      await sleep(150);
      const z = await keyText(b, "zakat-results", "zakat");
      check(`${loc}: 10,000 cash with gold nisab 8,500 -> zakat 250`, /^250(\.00)?$/.test((z ?? "").replace(/[,٬]/g, "")), z);
      await setValue(b, "[data-testid=zakat-debts]", "2000");
      await sleep(150);
      const n = await keyText(b, "zakat-results", "zakat");
      check(`${loc}: after 2,000 of debts it is below the nisab`, !/\d/.test(n ?? "1"), n);
      await b.ev("localStorage.removeItem('dropflow.tools.zakat')");
    }
  });

  await section("studio: prayer times match a published table (Beirut, MWL, 1 Sep 2025)", async () => {
    const want = { fajr: "04:45", sunrise: "06:12", dhuhr: "12:38", asr: "16:15", maghrib: "19:04", isha: "20:25" };
    const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
    for (const loc of ["en", "ar"]) {
      await openTool(b, base, loc, "prayer-times", "[data-testid=prayer-city]");
      await setValue(b, "[data-testid=prayer-city]", "beirut");
      await setValue(b, "[data-testid=prayer-method]", "mwl");
      await setValue(b, "[data-testid=prayer-date]", "2025-09-01");
      await sleep(200);
      const got = {};
      for (const k of Object.keys(want)) got[k] = await keyText(b, "prayer-times", k);
      const off = Object.keys(want).filter((k) => !got[k] || Math.abs(mins(got[k]) - mins(want[k])) > 2);
      check(`${loc}: six times within 2 minutes of the published table`, off.length === 0, JSON.stringify(got));
    }
    const name = await b.ev("document.querySelector('[data-testid=prayer-times] li p')?.textContent");
    check("ar: prayer names in Arabic", name === "الفجر", name);
  });

  await section("studio: invoice — RTL sheet, totals with tax, draft kept in the browser, print-only stylesheet", async () => {
    await openTool(b, base, "ar", "invoice-generator", "[data-testid=doc-sheet]");
    await b.ev("localStorage.removeItem('dropflow.tools.invoice')");
    await openTool(b, base, "ar", "invoice-generator", "[data-testid=doc-sheet]");
    await setValue(b, "[data-testid=doc-currency]", "USD");
    await setValue(b, "[data-testid=doc-seller]", "مطبعة الأرز");
    await setValue(b, "[data-testid=doc-desc-0]", "تصميم شعار");
    await setValue(b, "[data-testid=doc-qty-0]", "2");
    await setValue(b, "[data-testid=doc-price-0]", "50");
    await setValue(b, "[data-testid=doc-tax-0]", "11");
    await sleep(200);
    const total = await text(b, "[data-testid=doc-total]");
    check("ar: 2 × 50 + 11 % VAT = 111.00", /111\.00/.test((total ?? "").replace(/[٫]/g, ".")), total);
    check("ar: the sheet is right-to-left and titled فاتورة", (await b.ev("document.querySelector('[data-testid=doc-sheet]').dir")) === "rtl" && (await text(b, "[data-testid=doc-title]")) === "فاتورة");
    check("print stylesheet prints only the sheet", await b.ev("[...document.querySelectorAll('style')].some(s => /@media print/.test(s.textContent) && /data-print-root/.test(s.textContent))"));
    await sleep(300);
    await openTool(b, base, "ar", "invoice-generator", "[data-testid=doc-sheet]");
    await sleep(400);
    check("the draft survives a reload (localStorage)", (await b.ev("document.querySelector('[data-testid=doc-seller]').value")) === "مطبعة الأرز");
    await b.ev("localStorage.removeItem('dropflow.tools.invoice')");
    await openTool(b, base, "en", "receipt-generator", "[data-testid=doc-sheet]");
    await setValue(b, "[data-testid=doc-currency]", "KWD");
    await setValue(b, "[data-testid=doc-price-0]", "10");
    await setValue(b, "[data-testid=doc-paid]", "4");
    await sleep(200);
    const bal = await text(b, "[data-testid=doc-balance]");
    check("en receipt: KWD with 3 decimals, balance 6.000", /6\.000/.test(bal ?? ""), bal);
    await b.ev("localStorage.removeItem('dropflow.tools.receipt')");
  });

  await section("studio: social image — exact size PNG with an Arabic title", async () => {
    await setDownloadDir(b, dl);
    await openTool(b, base, "ar", "social-image-maker", "[data-testid=social-canvas]");
    await setValue(b, "[data-testid=social-preset]", "og");
    await setValue(b, "[data-testid=social-title]", "مرحبا بكم في دروب فلو");
    await sleep(500);
    const before = listDir(dl);
    await b.click("[data-testid=social-png]");
    const f = await nextDownload(dl, before);
    const img = await decodeInBrowser(b, f.bytes, "image/png", 600, 10);
    check("ar: PNG is 1200 × 630", img.w === 1200 && img.h === 630, `${f.name} ${img.w}x${img.h}`);
    const inked = await b.ev(`(() => { const c = document.querySelector('[data-testid=social-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let white = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i+1] > 240 && d[i+2] > 240) white++; return white; })()`);
    check("ar: the title was drawn (white text pixels on the gradient)", inked > 500, String(inked));
    await setValue(b, "[data-testid=social-preset]", "instagram-story");
    await sleep(300);
    check("story preset is 1080 × 1920", (await b.ev("[document.querySelector('[data-testid=social-canvas]').width, document.querySelector('[data-testid=social-canvas]').height].join('x')")) === "1080x1920");
  });

  await section("studio: tone generator writes a valid WAV", async () => {
    await setDownloadDir(b, dl);
    await openTool(b, base, "en", "tone-generator", "[data-testid=tone-wav]");
    await setValue(b, "[data-testid=tone-frequency]", "1000");
    await setValue(b, "[data-testid=tone-duration]", "2");
    await sleep(100);
    const before = listDir(dl);
    await b.click("[data-testid=tone-wav]");
    const f = await nextDownload(dl, before);
    const v = new DataView(f.bytes.buffer, f.bytes.byteOffset, f.bytes.byteLength);
    const str = (o) => f.bytes.subarray(o, o + 4).toString("latin1");
    check("RIFF/WAVE/fmt/data chunks", str(0) === "RIFF" && str(8) === "WAVE" && str(12) === "fmt " && str(36) === "data", f.name);
    check("PCM 16-bit mono 44100 Hz, 2 s of data", v.getUint16(20, true) === 1 && v.getUint16(22, true) === 1 && v.getUint32(24, true) === 44100 && v.getUint16(34, true) === 16 && v.getUint32(40, true) === 2 * 44100 * 2, `${v.getUint32(40, true)} bytes`);
    let crossings = 0;
    for (let i = 46; i < f.bytes.length; i += 2) if ((v.getInt16(i - 2, true) < 0) !== (v.getInt16(i, true) < 0)) crossings++;
    check("about 4000 zero crossings for 1 kHz over 2 s", Math.abs(crossings - 4000) < 20, String(crossings));
    await openTool(b, base, "ar", "tone-generator", "[data-testid=tone-play]");
    check("ar: tone page in Arabic", (await text(b, "[data-testid=tone-play]")) === "شغّل");
  });

  await section("studio: design tools (colour, contrast, gradient, placeholder)", async () => {
    await openTool(b, base, "en", "color-converter", "[data-testid=color-input]");
    await setValue(b, "[data-testid=color-input]", "rebeccapurple");
    await sleep(100);
    check("rebeccapurple -> #663399, hsl(270 50% 40%)", (await text(b, "[data-testid=color-out-hex]")) === "#663399" && (await text(b, "[data-testid=color-out-hsl]")) === "hsl(270 50% 40%)");
    await openTool(b, base, "ar", "contrast-checker", "[data-testid=contrast-fg]");
    await setValue(b, "[data-testid=contrast-fg]", "#767676");
    await setValue(b, "[data-testid=contrast-bg]", "#ffffff");
    await sleep(100);
    const ratio = await text(b, "[data-testid=contrast-ratio]");
    check("ar: #767676 on white = 4.54:1, AA passes, AAA fails", ratio === "4.54:1" && (await keyText(b, "contrast-table", "aa-normal")) === "ناجح" && (await keyText(b, "contrast-table", "aaa-normal")) === "راسب", ratio);
    await setDownloadDir(b, dl);
    await openTool(b, base, "en", "placeholder-image", "[data-testid=ph-png]");
    await setValue(b, "[data-testid=ph-width]", "320");
    await setValue(b, "[data-testid=ph-height]", "200");
    await setValue(b, "[data-testid=ph-text]", "صورة");
    await sleep(400);
    let before = listDir(dl);
    await b.click("[data-testid=ph-png]");
    let f = await nextDownload(dl, before);
    const img = await decodeInBrowser(b, f.bytes, "image/png", 0, 0);
    check("placeholder PNG is 320 × 200", img.w === 320 && img.h === 200, `${img.w}x${img.h}`);
    await openTool(b, base, "en", "gradient-generator", "[data-testid=gradient-png]");
    before = listDir(dl);
    await b.click("[data-testid=gradient-png]");
    f = await nextDownload(dl, before);
    const g = await decodeInBrowser(b, f.bytes, "image/png", 0, 0);
    check("gradient PNG 1920 × 1080", g.w === 1920 && g.h === 1080, `${g.w}x${g.h}`);
    check("gradient CSS", /linear-gradient\(135deg, #7a6ee6 0%, #18b088 100%\)/.test(await b.ev("document.querySelector('[data-testid=gradient-css]').value")));
  });

  await section("studio: calculators and time (units, loan CSV, thread splitter, time zones)", async () => {
    await openTool(b, base, "ar", "unit-converter", "[data-testid=unit-category]");
    await setValue(b, "[data-testid=unit-category]", "area");
    await setValue(b, "[data-testid=unit-from]", "dunam");
    await setValue(b, "[data-testid=unit-to]", "m2");
    await setValue(b, "[data-testid=unit-value]", "3");
    await sleep(100);
    check("ar: 3 dunam = 3000 m²", (await text(b, "[data-testid=unit-result]")) === "3000");
    await setDownloadDir(b, dl);
    await openTool(b, base, "en", "loan-calculator", "[data-testid=loan-csv]");
    await setValue(b, "[data-testid=loan-amount]", "200000");
    await setValue(b, "[data-testid=loan-rate]", "6");
    await setValue(b, "[data-testid=loan-years]", "30");
    await sleep(150);
    check("200,000 at 6 % for 30 years = 1,199.10 a month", (await b.ev("document.querySelector('[data-key=payment]').textContent")) === "1,199.1");
    const before = listDir(dl);
    await b.click("[data-testid=loan-csv]");
    const f = await nextDownload(dl, before);
    const lines = f.bytes.toString("utf8").replace(/^\uFEFF/, "").trim().split(/\r\n/);
    check("CSV: header + 360 rows, last balance 0.00", lines.length === 361 && lines[0] === "Month,Payment,Principal,Interest,Balance" && lines[360].endsWith(",0.00"), `${lines.length} ${lines[360]}`);
    await openTool(b, base, "ar", "thread-splitter", "[data-testid=thread-input]");
    const long = Array.from({ length: 40 }, (_, i) => `هذه الجملة رقم ${i + 1} في نص طويل عن تقسيم السلاسل.`).join(" ");
    await setValue(b, "[data-testid=thread-input]", long);
    await sleep(200);
    const posts = await b.ev("[...document.querySelectorAll('[data-testid=thread-post]')].map(p => p.textContent)");
    check("ar: long text -> numbered posts of at most 280 characters", posts.length >= 5 && posts.every((p, i) => [...p].length <= 280 && p.endsWith(` ${i + 1}/${posts.length}`)), `${posts.length} posts`);
    check("ar: posts end at sentence ends", posts.slice(0, -1).every((p) => /\.\s\d+\/\d+$/.test(p)));
    await openTool(b, base, "en", "timezone-converter", "[data-testid=tz-from]");
    await setValue(b, "[data-testid=tz-from]", "Asia/Beirut#beirut");
    await setValue(b, "[data-testid=tz-date]", "2025-07-15");
    await setValue(b, "[data-testid=tz-time]", "09:30");
    await sleep(150);
    check("09:30 Beirut (summer) = 10:30 Dubai, 02:30 New York", (await b.ev("document.querySelector('[data-key=\"Asia/Dubai\"]').textContent")) === "10:30 AM" && (await b.ev("document.querySelector('[data-key=\"America/New_York\"]').textContent")) === "02:30 AM");
  });

  await section("studio: device permissions and media CSP only where needed", async () => {
    const h = async (path) => (await fetch(`${base}${path}`)).headers;
    const rec = await h("/en/tools/audio-recorder");
    check("audio recorder may ask for the microphone", /microphone=\(self\)/.test(rec.get("permissions-policy") ?? ""), rec.get("permissions-policy"));
    const scr = await h("/ar/tools/screen-recorder");
    check("screen recorder may ask for display capture", /display-capture=\(self\)/.test(scr.get("permissions-policy") ?? ""));
    const cam = await h("/en/tools/webcam-snapshot");
    check("webcam page may ask for the camera only", /camera=\(self\)/.test(cam.get("permissions-policy") ?? "") && /microphone=\(\)/.test(cam.get("permissions-policy") ?? ""));
    const geo = await h("/ar/tools/prayer-times");
    check("prayer times may ask for the location", /geolocation=\(self\)/.test(geo.get("permissions-policy") ?? ""));
    const other = await h("/en/tools/color-converter");
    check("other tools keep camera, microphone and location off", /camera=\(\), microphone=\(\), geolocation=\(\)/.test(other.get("permissions-policy") ?? ""), other.get("permissions-policy"));
    const csp = rec.get("content-security-policy") ?? "";
    check("tool pages allow blob: media (recordings), nothing else added", !csp || (/media-src 'self' blob:/.test(csp) && /connect-src 'self'(;|$)/.test(csp)), csp.slice(0, 200));
    await openTool(b, base, "en", "audio-recorder", "[data-testid=recorder-start]");
    check("recorder does not touch the microphone before a click", await b.ev("!document.querySelector('[data-testid=recorder-audio]')"));
  });

  const foreign = b.requests.slice(startRequests).map((r) => r.url).filter((u) => !u.startsWith(base) && !u.startsWith("data:") && !u.startsWith("blob:"));
  check("studio tools: no request to another origin", foreign.length === 0, JSON.stringify(foreign.slice(0, 3)));
}
