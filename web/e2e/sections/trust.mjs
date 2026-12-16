// Command palette (Ctrl+K), favourites + recent, Settings & privacy (theme, erase), the "0 bytes" badge, the universal drop on
// the landing page, and the guide / comparison pages. Arabic and English; nothing may go to another origin.
import { sleep } from "../cdp.mjs";
import { addFiles, check, section, waitResults } from "../helpers.mjs";

const CTRL = 2;
const foreign = (b, base, from) => b.requests.slice(from).map((r) => r.url).filter((u) => !u.startsWith(base) && !u.startsWith("data:") && !u.startsWith("blob:"));
const typeInto = (b, sel, text) =>
  b.ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(text)}); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const ctrlK = (b) => b.key("k", { code: "KeyK", vk: 75, modifiers: CTRL });

export async function trust({ b, base, files }) {
  // Earlier sections may leave a phone viewport or the light scheme behind: this section expects a dark desktop window.
  await b.setViewport(1280, 900, "dark", false);
  await section("palette: Ctrl+K opens a modal combobox, Arabic search, arrows + Enter open the page, Esc closes", async () => {
    const from = b.requests.length;
    for (const loc of ["ar", "en"]) {
      await b.goto(`${base}/${loc}`, 1500);
      await ctrlK(b);
      await b.waitFor("document.querySelectorAll('[data-testid=palette-option]').length > 0", 8000, "palette index loaded");
      const a = await b.ev(`(() => { const d = document.querySelector('[data-testid=palette]'); const i = document.querySelector('[data-testid=palette-input]');
        return { modal: d?.getAttribute('aria-modal'), role: d?.getAttribute('role'), focus: document.activeElement === i, combo: i?.getAttribute('role'), list: document.getElementById(i.getAttribute('aria-controls'))?.getAttribute('role'), dir: getComputedStyle(d).direction }; })()`);
      check(`/${loc}: Ctrl+K opens a modal dialog with a focused combobox controlling a listbox (${a.dir})`, a.modal === "true" && a.role === "dialog" && a.focus && a.combo === "combobox" && a.list === "listbox" && a.dir === (loc === "ar" ? "rtl" : "ltr"), JSON.stringify(a));
      // Tab stays inside the dialog (focus trap)
      for (let i = 0; i < 3; i++) await b.key("Tab", { code: "Tab", vk: 9 });
      const inside = await b.ev("!!document.activeElement.closest('[data-testid=palette]')");
      check(`/${loc}: Tab keeps focus inside the palette`, inside);
      await b.key("Escape", { code: "Escape", vk: 27 });
      await sleep(200);
      check(`/${loc}: Esc closes it`, !(await b.ev("!!document.querySelector('[data-testid=palette]')")));
    }
    // Arabic without hamza: "الاعدادات" finds Settings; Enter opens it.
    await b.goto(`${base}/ar/tools`, 1200);
    await b.click("[data-testid=palette-open]");
    await b.waitFor("document.querySelectorAll('[data-testid=palette-option]').length > 0", 8000, "palette");
    await typeInto(b, "[data-testid=palette-input]", "الاعدادات");
    await sleep(200);
    const first = await b.ev("document.querySelector('[data-testid=palette-option]')?.getAttribute('data-id')");
    check("Arabic 'الاعدادات' (no hamza) finds Settings first", first === "page:/settings", first);
    await b.key("Enter", { code: "Enter", vk: 13 });
    await b.waitFor("location.pathname === '/ar/settings'", 10000, "navigate to settings");
    check("Enter opens /ar/settings", true);
    // English: arrow down to the second result and open a utility
    await b.goto(`${base}/en`, 1200);
    await ctrlK(b);
    await b.waitFor("document.querySelectorAll('[data-testid=palette-option]').length > 0", 8000, "palette");
    await typeInto(b, "[data-testid=palette-input]", "uuid");
    await sleep(200);
    const sel = await b.ev("document.querySelector('[data-testid=palette-option][aria-selected=true]')?.getAttribute('data-id')");
    check("English 'uuid': the UUID generator is the selected option", sel === "util:uuid-generator", sel);
    await b.key("Enter", { code: "Enter", vk: 13 });
    await b.waitFor("location.pathname === '/en/tools/uuid-generator'", 10000, "open utility");
    check("Enter opens the utility page", true);
    check("the palette made no request to another origin", foreign(b, base, from).length === 0, JSON.stringify(foreign(b, base, from).slice(0, 3)));
    const idx = await b.ev("fetch('/en/palette.json').then(async r => ({ s: r.status, n: (await r.text()).length }))");
    check(`the palette index is a small static JSON (${idx.n} bytes)`, idx.s === 200 && idx.n < 48 * 1024, JSON.stringify(idx));
  });

  await section("palette -> web app: a tool picked in the palette waits for files, then runs on them", async () => {
    await b.goto(`${base}/en/app`, 1600);
    await ctrlK(b);
    await b.waitFor("document.querySelectorAll('[data-testid=palette-option]').length > 0", 8000, "palette");
    await typeInto(b, "[data-testid=palette-input]", "images to jpg");
    await sleep(200);
    const id = await b.ev("document.querySelector('[data-testid=palette-option][aria-selected=true]')?.getAttribute('data-id')");
    check("'images to jpg' selects the Images → JPG conversion", id === "conv:image:jpg", id);
    await b.key("Enter", { code: "Enter", vk: 13 });
    await sleep(400);
    const chosen = await b.ev("document.querySelector('[data-testid=chosen-name]')?.textContent");
    check("the app shows the chosen tool", /JPG/.test(chosen ?? ""), chosen);
    await addFiles(b, [files.png]);
    const names = await waitResults(b, 1, 30000);
    check("adding a PNG runs Images → JPG at once", names.some((n) => /\.jpg$/.test(n)), JSON.stringify(names));
    const badge = await b.ev("document.querySelector('[data-testid=net-badge]')?.getAttribute('data-foreign')");
    check("the 0-bytes badge still counts 0 requests to other sites after converting", badge === "0", badge);
    const text = await b.ev("document.querySelector('[data-testid=net-badge-text]').textContent");
    check("the badge says 0 bytes were sent", /^0 bytes/.test(text), text);
    await b.click("[data-testid=net-badge] summary");
    await sleep(150);
    const guide = await b.ev("document.querySelector('[data-testid=net-badge-guide]')?.getAttribute('href')");
    check("opening the badge links the verification guide", guide === "/en/guides/verify-no-upload", guide);
    // /app?tool=… link (what a favourite or the palette from another page opens)
    await b.goto(`${base}/ar/app?tool=img.compress`, 1600);
    const ar = await b.ev("({ n: document.querySelector('[data-testid=chosen-name]')?.textContent, url: location.search })");
    check("/ar/app?tool=img.compress shows the Arabic tool name and cleans the address", /^ضغط/.test(ar.n ?? "") && ar.url === "", JSON.stringify(ar));
  });

  await section("favourites + recent: star on a utility page and in the app, shown in /tools, the palette and /app", async () => {
    await b.goto(`${base}/en/tools/uuid-generator`, 1500);
    await b.click("[data-testid=fav-star]");
    await sleep(150);
    const pressed = await b.ev("document.querySelector('[data-testid=fav-star]').getAttribute('aria-pressed')");
    check("the star is a toggle button (aria-pressed=true)", pressed === "true", pressed);
    const ls = await b.ev("({ f: localStorage.getItem('dropflow.favorites'), r: localStorage.getItem('dropflow.recent') })");
    check("favourite and recent are kept in localStorage", /util:uuid-generator/.test(ls.f) && /util:uuid-generator/.test(ls.r) && /conv:image:jpg/.test(ls.r), JSON.stringify(ls));
    await b.goto(`${base}/en/tools`, 1500);
    await b.waitFor("!!document.querySelector('[data-testid=hub-recent] [data-id=\"conv:image:jpg\"]')", 8000, "recent in hub");
    const hub = await b.ev("({ fav: [...document.querySelectorAll('[data-testid=hub-favorites] [data-id]')].map(e => e.dataset.id), rec: [...document.querySelectorAll('[data-testid=hub-recent] [data-id]')].map(e => e.dataset.id) })");
    check("/tools shows Favourites and Recent at the top (a web-app conversion named from the index)", hub.fav.includes("util:uuid-generator") && hub.rec.includes("conv:image:jpg"), JSON.stringify(hub));
    await ctrlK(b);
    await b.waitFor("document.querySelectorAll('[data-testid=palette-option]').length > 0", 8000, "palette");
    const pal = await b.ev("[...document.querySelectorAll('[data-testid=palette-option]')].slice(0, 3).map(e => e.dataset.id)");
    check("the palette lists favourites first when empty", pal[0] === "util:uuid-generator", JSON.stringify(pal));
    await b.key("Escape", { code: "Escape", vk: 27 });
    await b.goto(`${base}/ar/app`, 1600);
    const app = await b.ev("[...document.querySelectorAll('[data-testid=app-recent] [data-id]')].map(e => [e.dataset.id, e.textContent])");
    check("/ar/app shows recently used web-app tools, in Arabic", app.some(([i, n]) => i === "conv:image:jpg" && /JPG/.test(n) && /الصور/.test(n)), JSON.stringify(app));
  });

  await section("settings: theme without flash, storage, clear recent, erase really empties storage", async () => {
    for (const loc of ["en", "ar"]) {
      await b.goto(`${base}/${loc}/settings`, 1500);
      await b.click("[data-testid=theme-light]");
      await sleep(150);
      const light = await b.ev("({ attr: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor, ls: localStorage.getItem('dropflow.theme') })");
      check(`/${loc}/settings: Light overrides the dark system theme`, light.attr === "light" && light.ls === "light" && light.bg === "rgb(248, 247, 243)", JSON.stringify(light));
      // A new page load is light from the first paint: the inline head script set the attribute before any React code.
      await b.goto(`${base}/${loc}/cli`, 1200);
      const early = await b.ev("({ attr: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })");
      check(`/${loc}/cli after reload keeps Light (the head script ran under the page's CSP)`, early.attr === "light" && early.bg === "rgb(248, 247, 243)", JSON.stringify(early));
      await b.goto(`${base}/${loc}/settings`, 1500);
      await b.click("[data-testid=theme-system]");
      await sleep(150);
      check(`/${loc}/settings: System goes back to the system (dark here)`, (await b.ev("getComputedStyle(document.body).backgroundColor")) === "rgb(15, 14, 22)");
    }
    await b.goto(`${base}/en/settings`, 1500);
    await b.waitFor("!/…/.test(document.querySelector('[data-testid=storage-used]').textContent)", 8000, "estimate");
    const used = await b.ev("document.querySelector('[data-testid=storage-used]').textContent");
    check("storage used is shown (navigator.storage.estimate)", /used by this site|does not report/.test(used), used);
    await b.click("[data-testid=clear-recent]");
    await sleep(150);
    check("Clear recent empties the recent list only", (await b.ev("localStorage.getItem('dropflow.recent')")) === null && !!(await b.ev("localStorage.getItem('dropflow.favorites')")));
    // Fill every kind of storage, then erase.
    await b.goto(`${base}/en/app`, 2500);
    await b.ev(`(async () => {
      localStorage.setItem('dropflow.theme', 'dark'); sessionStorage.setItem('x', '1');
      await new Promise((res) => { const r = indexedDB.open('dropflow-handoff', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => { r.result.close(); res(); }; });
      const c = await caches.open('dropflow-test'); await c.put('/en/tools', new Response('x'));
    })()`);
    await b.goto(`${base}/en/settings`, 1500);
    await b.click("[data-testid=erase-all]");
    await sleep(150);
    const focusCancel = await b.ev("document.activeElement?.dataset.testid");
    check("erase asks first (focus on Cancel)", focusCancel === "erase-no", focusCancel);
    await b.click("[data-testid=erase-yes]");
    await b.waitFor("document.querySelector('[data-testid=settings-status]').textContent.length > 0", 10000, "erase done");
    const after = await b.ev(`(async () => ({
      ls: localStorage.length, ss: sessionStorage.length,
      dbs: (await indexedDB.databases()).map(d => d.name), caches: await caches.keys(),
      sw: (await navigator.serviceWorker.getRegistrations()).length, theme: document.documentElement.dataset.theme ?? null,
      status: document.querySelector('[data-testid=settings-status]').textContent }))()`);
    check("erase empties localStorage, sessionStorage, IndexedDB, Cache Storage and unregisters the service worker", after.ls === 0 && after.ss === 0 && after.dbs.length === 0 && after.caches.length === 0 && after.sw === 0 && after.theme === null && /Erased/.test(after.status), JSON.stringify(after));
  });

  await section("landing: drop or paste a file anywhere, the web app opens with it (same tab, nothing uploaded)", async () => {
    const from = b.requests.length;
    await b.goto(`${base}/en`, 1500);
    const drop = await b.dropFiles([files.png], 0, { x: 640, y: 600, hold: 150 });
    const shown = await b.ev("!!document.querySelector('[data-testid=landing-drop]')");
    check("dragging a file over the landing page shows the drop overlay", shown);
    await drop();
    await b.waitFor("location.pathname === '/en/app' && document.querySelectorAll('[data-testid=file-chip]').length === 1", 15000, "file handed to the app");
    const st = await b.ev("({ url: location.search, chip: document.querySelector('[data-testid=file-chip] span').textContent })");
    check("the app opens with the dropped file, the address cleaned", st.url === "" && /\.png$/i.test(st.chip), JSON.stringify(st));
    const dbs = await b.ev("indexedDB.databases().then(d => d.map(x => x.name))");
    check("the hand-over database is deleted once the app has the file", !dbs.includes("dropflow-handoff"), JSON.stringify(dbs));
    const up = b.requests.slice(from).filter((r) => r.hasBody || r.method !== "GET");
    check("no request with a body during the hand-over", up.length === 0, JSON.stringify(up.slice(0, 2)));
    check("no request to another origin during the hand-over", foreign(b, base, from).length === 0);
    // Arabic: the overlay is in Arabic
    await b.goto(`${base}/ar`, 1500);
    const d2 = await b.dropFiles([files.png], 0, { x: 640, y: 600, hold: 150 });
    const arText = await b.ev("document.querySelector('[data-testid=landing-drop]')?.textContent ?? ''");
    check("/ar: the drop overlay speaks Arabic", /أفلت/.test(arText), arText);
    await d2();
    await b.waitFor("location.pathname === '/ar/app' && document.querySelectorAll('[data-testid=file-chip]').length === 1", 15000, "ar hand-over");
    check("/ar: the file reaches /ar/app", true);
  });

  await section("guides and comparison: content, HowTo JSON-LD, header Tools link, no names", async () => {
    for (const loc of ["ar", "en"]) {
      for (const [path, ld] of [["/guides/verify-no-upload", 3], ["/guides/install-offline", 3], ["/compare/local-vs-cloud", 0], ["/settings", 0]]) {
        await b.goto(`${base}/${loc}${path}`, 1000);
        const p = await b.ev(`(() => { const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap(s => JSON.parse(s.textContent)['@graph'] ?? []);
          return { h1: document.querySelector('h1')?.textContent ?? '', howto: ld.filter(n => n['@type'] === 'HowTo' && n.step.length >= 3).length, cards: document.querySelectorAll('[data-testid=guide-card] ol li').length,
            tools: document.querySelector('header [data-testid=nav-tools]')?.getAttribute('href'), rows: document.querySelectorAll('[data-testid=compare-table] tbody tr').length, text: document.querySelector('main').innerText }; })()`);
        check(`/${loc}${path}: heading, header Tools link${ld ? `, ${ld} HowTo blocks` : ""}`, p.h1.length > 4 && p.tools === `/${loc}/tools` && p.howto === ld && (!ld || p.cards >= 9) && (path !== "/compare/local-vs-cloud" || p.rows >= 5), JSON.stringify({ ...p, text: undefined }));
        check(`/${loc}${path}: no web address or "alternative to" in the text`, !/(\.com|\.io)\b|alternative to|بديل ل/i.test(p.text));
      }
    }
    await b.goto(`${base}/en`, 1000);
    check("the landing header links to /en/tools", (await b.ev("document.querySelector('header [data-testid=nav-tools]')?.getAttribute('href')")) === "/en/tools");
    await b.goto(`${base}/en/app`, 1500);
    check("the web app header links to /en/tools", (await b.ev("document.querySelector('header [data-testid=nav-tools]')?.getAttribute('href')")) === "/en/tools");
  });
}
