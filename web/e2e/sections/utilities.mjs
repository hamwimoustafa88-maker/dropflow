import { sleep } from "../cdp.mjs";
import { check, section } from "../helpers.mjs";
import { utilitiesDev } from "./utilities-dev.mjs";

// Utilities (/tools): the hub lists every tool and filters as you type; each tool page runs in the browser with no request
// to another origin. Groups add their own checks below (one function per tool or per group).
export async function utilities({ b, base }) {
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
}
