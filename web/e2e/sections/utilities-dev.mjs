// Utilities of the "dev" group (developer, text, security): every page opens in Arabic and English without errors, and a
// representative set of tools produce the right values in a real browser, with no request to another origin.
import { readFileSync } from "node:fs";
import { sleep } from "../cdp.mjs";
import { check, q, section } from "../helpers.mjs";

const SLUGS = JSON.parse(readFileSync(new URL("../../src/data/utilities/dev.json", import.meta.url), "utf8")).map((u) => u.slug);

/** Sets a React-controlled input, textarea or select and fires the event React listens to. */
const setValue = (b, testid, value) =>
  b.ev(`(() => {
    const el = document.querySelector('[data-testid=${testid}]');
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${q(value)});
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  })()`);
const val = (b, testid) => b.ev(`document.querySelector('[data-testid=${testid}]')?.value ?? null`);
const text = (b, testid) => b.ev(`document.querySelector('[data-testid=${testid}]')?.textContent ?? null`);

async function open(b, base, locale, slug, ready) {
  await b.goto(`${base}/${locale}/tools/${slug}`, 900);
  await b.waitFor(`!!document.querySelector('[data-testid=${ready}]')`, 15000, `${slug} loaded`);
}

export async function utilitiesDev({ b, base }) {
  const before = b.requests.length;
  const errorsBefore = b.errors.length;

  await section("utilities (dev group): every page opens in Arabic and English", async () => {
    const broken = [];
    for (const locale of ["en", "ar"])
      for (const slug of SLUGS) {
        const e0 = b.errors.length;
        await b.goto(`${base}/${locale}/tools/${slug}`, 500);
        try {
          await b.waitFor("!!document.querySelector('[data-testid=utility-panel]')", 10000, slug);
        } catch {
          broken.push(`${locale}/${slug}: no panel`);
        }
        const dir = await b.ev("document.documentElement.dir");
        if (dir !== (locale === "ar" ? "rtl" : "ltr")) broken.push(`${locale}/${slug}: dir=${dir}`);
        if (b.errors.length > e0) broken.push(`${locale}/${slug}: ${b.errors.slice(e0).join(" | ")}`);
      }
    check(`${SLUGS.length} tools x 2 languages load with no error`, broken.length === 0, broken.slice(0, 5).join("\n"));
  });

  await section("utilities: JSON formatter finds the error line, then formats", async () => {
    await open(b, base, "en", "json-formatter", "json-input");
    await setValue(b, "json-input", '{\n  "a": 1,\n  "b" 2\n}');
    await sleep(150);
    const err = await text(b, "json-error");
    check("error names line 3, column 7", /line 3, column 7/.test(err ?? ""), err);
    await setValue(b, "json-input", '{"b":1,"a":[1,2.50]}');
    await setValue(b, "json-indent", "4");
    await sleep(150);
    check("formatted with 4 spaces, 2.50 kept", (await val(b, "json-output")) === '{\n    "b": 1,\n    "a": [\n        1,\n        2.50\n    ]\n}\n', await val(b, "json-output"));
  });

  await section("utilities: Base64 is UTF-8 safe (Arabic page)", async () => {
    await open(b, base, "ar", "base64", "b64-input");
    await setValue(b, "b64-input", "مرحبا");
    await sleep(150);
    check("مرحبا -> 2YXYsdit2KjYpw==", (await val(b, "b64-output")) === "2YXYsdit2KjYpw==", await val(b, "b64-output"));
    await setValue(b, "enc-dir", "decode");
    await setValue(b, "b64-input", "2YXYsdit2KjYpw");
    await sleep(150);
    check("decodes without padding", (await val(b, "b64-output")) === "مرحبا", await val(b, "b64-output"));
  });

  await section("utilities: hash generator matches FIPS/RFC vectors", async () => {
    await open(b, base, "en", "hash-generator", "hash-input");
    await setValue(b, "hash-input", "abc");
    await b.waitFor(`document.querySelector('[data-testid="hash-SHA-256"]')?.textContent === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'`, 5000, "sha256");
    check("SHA-256('abc')", true);
    check("MD5('abc')", (await text(b, "hash-MD5")) === "900150983cd24fb0d6963f7d28e17f72", await text(b, "hash-MD5"));
    await b.click("[data-testid=hash-hmac]");
    await setValue(b, "hash-key", "Jefe");
    await setValue(b, "hash-input", "what do ya want for nothing?");
    await b.waitFor(`document.querySelector('[data-testid="hash-SHA-256"]')?.textContent === '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'`, 5000, "hmac");
    check("HMAC-SHA-256 (RFC 4231 test 2)", true);
  });

  await section("utilities: TOTP shows a 6-digit code (Arabic page)", async () => {
    await open(b, base, "ar", "totp-generator", "totp-secret");
    await b.waitFor("/^\\d{6}$/.test(document.querySelector('[data-testid=totp-code]')?.textContent ?? '')", 5000, "code");
    check("6-digit code", true);
    check("otpauth link built", /^otpauth:\/\/totp\/DropFlow:me%40example\.com\?secret=JBSWY3DPEHPK3PXP&issuer=DropFlow$/.test(await val(b, "totp-uri")), await val(b, "totp-uri"));
    await setValue(b, "totp-secret", "not base32!");
    await sleep(150);
    check("bad secret refused in Arabic", /Base32/.test((await text(b, "totp-error")) ?? ""));
  });

  await section("utilities: password generator", async () => {
    await open(b, base, "en", "password-generator", "pw-generate");
    await b.click("[data-testid=pw-generate]");
    await sleep(200);
    const list = ((await val(b, "pw-output")) ?? "").split("\n");
    check("5 passwords of 20 characters with every set, no look-alikes", list.length === 5 && list.every((p) => p.length === 20 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && !/[Il1O0o]/.test(p)), list[0]);
    check("entropy shown", Number(await b.ev("document.querySelector('[data-testid=entropy]').dataset.bits")) > 100);
  });

  await section("utilities: regex tester runs in a worker (Arabic page)", async () => {
    await open(b, base, "ar", "regex-tester", "regex-pattern");
    await setValue(b, "regex-library", "email");
    await b.waitFor("document.querySelectorAll('[data-testid=regex-highlight] mark').length === 2", 5000, "two e-mails marked");
    check("library e-mail pattern marks 2 addresses (one Arabic)", true);
    await setValue(b, "regex-pattern", "(a+)+$");
    await setValue(b, "regex-text", "a".repeat(40) + "!");
    await b.waitFor("!!document.querySelector('[data-testid=regex-timeout]')", 8000, "timeout message");
    check("catastrophic pattern is stopped, page still responds", (await b.ev("1 + 1")) === 2);
  });

  await section("utilities: text diff and patch", async () => {
    await open(b, base, "en", "text-diff", "diff-a");
    await setValue(b, "diff-a", "one\ntwo\nthree\n");
    await setValue(b, "diff-b", "one\n2\nthree\nfour\n");
    await sleep(200);
    check("summary 2 added, 1 removed", /2 lines added, 1 removed/.test((await text(b, "diff-summary")) ?? ""), await text(b, "diff-summary"));
    check("removed line shown", (await b.ev("document.querySelectorAll('[data-testid=diff-view] [data-kind=del]').length")) === 1);
  });

  await section("utilities: word counter counts Arabic words (Arabic page)", async () => {
    await open(b, base, "ar", "word-counter", "wc-input");
    await setValue(b, "wc-input", "مرحبا بكم في دروب فلو. Hello world!");
    await sleep(200);
    const words = await b.ev("document.querySelector('[data-stat=words] dd').textContent");
    const arabic = await b.ev("document.querySelector('[data-stat=arabicWords] dd').textContent");
    check("7 words, 5 Arabic (Western or Arabic-Indic digits)", /^(7|\u0667)$/.test(words) && /^(5|\u0665)$/.test(arabic), `${words} ${arabic}`);
  });

  await section("utilities: Unix time and CIDR", async () => {
    await open(b, base, "en", "unix-timestamp", "ts-input");
    await setValue(b, "ts-input", "1700000000");
    await sleep(150);
    check("1700000000 -> 2023-11-14T22:13:20.000Z", ((await text(b, "ts-result")) ?? "").includes("2023-11-14T22:13:20.000Z"));
    await open(b, base, "ar", "cidr-calculator", "cidr-input");
    await setValue(b, "cidr-input", "192.168.1.10/24");
    await sleep(150);
    const r = (await text(b, "cidr-result")) ?? "";
    check("/24 broadcast and host count (Arabic page)", r.includes("192.168.1.255") && r.includes("254") && r.includes("خاص"), r.slice(0, 200));
  });

  await section("utilities: AES text encryption round-trip", async () => {
    await open(b, base, "en", "text-encryption", "aes-input");
    await setValue(b, "aes-input", "سر\u0651ي 🔒 secret");
    await setValue(b, "aes-password", "correct horse");
    await b.click("[data-testid=aes-run]");
    await b.waitFor("/^dfaes1\\.600000\\./.test(document.querySelector('[data-testid=aes-output]').value)", 15000, "ciphertext");
    const token = await val(b, "aes-output");
    await setValue(b, "aes-mode", "decrypt");
    await setValue(b, "aes-input", token);
    await setValue(b, "aes-password", "correct horse");
    await b.click("[data-testid=aes-run]");
    await b.waitFor("document.querySelector('[data-testid=aes-output]').value === 'سر\u0651ي 🔒 secret'", 15000, "plain text back");
    check("decrypts back to the same text", true);
    await setValue(b, "aes-password", "wrong");
    await b.click("[data-testid=aes-run]");
    await b.waitFor("!!document.querySelector('[data-testid=aes-error]')", 15000, "wrong password");
    check("wrong password refused", true);
  });

  await section("utilities: Markdown preview never runs HTML", async () => {
    await open(b, base, "en", "markdown-editor", "md-input");
    await setValue(b, "md-input", '# Hi\n\n<img src=x onerror="window.pw=1"><script>window.pw=1</script> [x](javascript:window.pw=1) **bold**');
    await sleep(300);
    const r = await b.ev(`(() => { const p = document.querySelector('[data-testid=md-preview]'); return { h1: p.querySelector('h1')?.textContent, img: p.querySelectorAll('img,script').length, js: p.querySelectorAll('a[href^="javascript"]').length, bold: p.querySelector('strong')?.textContent, pwned: !!window.pw }; })()`);
    check("heading and bold rendered, no img/script/javascript: link, nothing ran", r.h1 === "Hi" && r.bold === "bold" && r.img === 0 && r.js === 0 && !r.pwned, JSON.stringify(r));
  });

  await section("utilities: JWT decoder and key pair (Arabic page)", async () => {
    await open(b, base, "ar", "jwt-decoder", "jwt-input");
    check("sample payload decoded", ((await val(b, "jwt-payload")) ?? "").includes("John Doe"));
    await setValue(b, "jwt-secret", "your-256-bit-secret");
    await b.waitFor("!!document.querySelector('[data-testid=jwt-verified]')", 5000, "verified");
    check("HS256 signature verified with the secret", ((await text(b, "jwt-verified")) ?? "").includes("صحيح"), await text(b, "jwt-verified"));
    await open(b, base, "en", "key-pair-generator", "keys-generate");
    await sleep(300);
    const kind = await val(b, "keys-type");
    await b.click("[data-testid=keys-generate]");
    await b.waitFor("!!document.querySelector('[data-testid=keys-sshPublic]')", 30000, "keys");
    const pub = await val(b, "keys-sshPublic");
    check(`${kind} key: OpenSSH public line and PEM`, (kind === "ed25519" ? /^ssh-ed25519 AAAAC3NzaC1lZDI1NTE5/ : /^ssh-rsa AAAAB3NzaC1yc2E/).test(pub) && /BEGIN PRIVATE KEY/.test(await val(b, "keys-privatePem")), pub.slice(0, 40));
  });

  await section("utilities: PII redaction and Arabic sorting (Arabic pages)", async () => {
    await open(b, base, "ar", "pii-redactor", "pii-input");
    await setValue(b, "pii-input", "بطاقتي 4111 1111 1111 1111 وبريدي ali@x.com وهاتفي ٠٣١٢٣٤٥٦");
    await sleep(150);
    check("card, e-mail and Arabic-digit phone hidden", (await val(b, "pii-output")) === "بطاقتي [بطاقة] وبريدي [بريد] وهاتفي [هاتف]", await val(b, "pii-output"));
    await open(b, base, "ar", "sort-lines", "sort-input");
    await setValue(b, "sort-input", "ياسر\nأحمد\nباسم");
    await sleep(150);
    check("Arabic alphabetical order", (await val(b, "sort-output")) === "أحمد\nباسم\nياسر", await val(b, "sort-output"));
  });

  await section("utilities (dev group): nothing left the page", async () => {
    const foreign = b.requests.slice(before).map((r) => r.url).filter((u) => !u.startsWith(base) && !u.startsWith("data:") && !u.startsWith("blob:"));
    check("no request to another origin", foreign.length === 0, JSON.stringify(foreign.slice(0, 3)));
    const writes = b.requests.slice(before).filter((r) => r.method !== "GET" || r.hasBody);
    check("no request with a body", writes.length === 0, JSON.stringify(writes.slice(0, 3)));
    check("no console error in the dev group", b.errors.length === errorsBefore, b.errors.slice(errorsBefore, errorsBefore + 3).join("\n"));
  });
}
