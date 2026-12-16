import { describe, expect, it } from "vitest";
import { subnet, formatIPv6, parseIPv6, groupBig } from "../cidr";
import { nextRuns, parseCron, ranges, CronError } from "../cron";
import { buildCurl, quoteArg, type CurlSpec } from "../curl";
import { HTTP_STATUS, statusClass } from "../http-status";
import { decodeJwt, jwtStatus, signHs256, timeClaims, verifyHmac } from "../jwt";
import { htmlDocument, parseMarkdown, safeHref, toHtml } from "../markdown";
import { detectUnit, parseLocalDateTime, relativeTime, timestampToDate } from "../time";
import { parseUserAgent } from "../user-agent";

const JWT_IO = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

describe("JWT", () => {
  it("decodes the jwt.io example and verifies HS256 only with the right secret", async () => {
    const p = decodeJwt(`Bearer ${JWT_IO}`);
    expect(p.header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(p.payload).toEqual({ sub: "1234567890", name: "John Doe", iat: 1516239022 });
    expect(await verifyHmac(p, "your-256-bit-secret")).toBe(true);
    expect(await verifyHmac(p, "wrong")).toBe(false);
    expect(await verifyHmac({ ...p, header: { alg: "RS256" } }, "x")).toBeNull();
    expect(await signHs256({ alg: "HS256", typ: "JWT" }, { sub: "1234567890", name: "John Doe", iat: 1516239022 }, "your-256-bit-secret")).toBe(JWT_IO);
  });
  it("explains time claims and refuses broken tokens", () => {
    expect(timeClaims({ exp: 2000000000, iat: 1 }).map((c) => c.claim)).toEqual(["iat", "exp"]);
    expect(jwtStatus({ exp: 10 }, 20_000)).toBe("expired");
    expect(jwtStatus({ exp: 30 }, 20_000)).toBe("valid");
    expect(jwtStatus({ nbf: 30, exp: 40 }, 20_000)).toBe("notYet");
    expect(jwtStatus({}, 0)).toBe("noExpiry");
    expect(() => decodeJwt("a.b")).toThrow(/parts/);
    expect(() => decodeJwt("a.b.c.d.e")).toThrow(/jwe/);
    expect(() => decodeJwt("bm90IGpzb24.e30.")).toThrow(/header/);
  });
});

describe("Unix time", () => {
  it("detects seconds, ms, us, ns", () => {
    expect(detectUnit(1700000000)).toBe("s");
    expect(detectUnit(1700000000000)).toBe("ms");
    expect(detectUnit(1700000000000000)).toBe("us");
    expect(detectUnit(1700000000000000000)).toBe("ns");
    expect(timestampToDate("1700000000").date.toISOString()).toBe("2023-11-14T22:13:20.000Z");
    expect(timestampToDate("1700000000123", "auto").date.toISOString()).toBe("2023-11-14T22:13:20.123Z");
    expect(() => timestampToDate("abc")).toThrow();
  });
  it("reads dates in UTC and rejects impossible ones", () => {
    expect(parseLocalDateTime("2026-12-16T10:30", true).getTime() / 1000).toBe(1797417000);
    expect(() => parseLocalDateTime("2026-02-31", true)).toThrow();
    expect(relativeTime(new Date(0), "en", 86400_000 * 3)).toBe("3 days ago");
    expect(relativeTime(new Date(7200_000), "ar", 0)).toMatch(/ساعت/);
  });
});

describe("cron", () => {
  const utc = (s: string) => new Date(s + "Z");
  it("parses lists, ranges, steps, names, 7 = Sunday and macros", () => {
    const c = parseCron("*/15 9-17 * JAN,jul mon-fri");
    expect(c.minute.values).toEqual([0, 15, 30, 45]);
    expect(c.minute.step).toBe(15);
    expect(c.month.values).toEqual([1, 7]);
    expect(c.dow.values).toEqual([1, 2, 3, 4, 5]);
    expect(parseCron("0 0 * * 7").dow.values).toEqual([0]);
    expect(parseCron("@weekly").dow.values).toEqual([0]);
    expect(ranges([0, 1, 2, 5])).toEqual([[0, 2], [5, 5]]);
    expect(() => parseCron("60 * * * *")).toThrow(CronError);
    expect(() => parseCron("* * *")).toThrow(/count/);
  });
  it("computes the next runs (weekdays, leap days, day-of-month OR day-of-week)", () => {
    const runs = nextRuns(parseCron("*/15 9-17 * * 1-5"), utc("2026-12-18T16:50:00"), 5, true).map((d) => d.toISOString());
    expect(runs).toEqual(["2026-12-18T17:00:00.000Z", "2026-12-18T17:15:00.000Z", "2026-12-18T17:30:00.000Z", "2026-12-18T17:45:00.000Z", "2026-12-21T09:00:00.000Z"]);
    expect(nextRuns(parseCron("0 0 29 2 *"), utc("2026-01-01T00:00:00"), 1, true)[0].toISOString()).toBe("2028-02-29T00:00:00.000Z");
    expect(nextRuns(parseCron("0 0 13 * 5"), utc("2026-12-16T00:00:00"), 2, true).map((d) => d.toISOString())).toEqual(["2026-12-18T00:00:00.000Z", "2026-12-25T00:00:00.000Z"]);
    expect(nextRuns(parseCron("0 0 31 2 *"), utc("2026-01-01T00:00:00"), 1, true)).toEqual([]);
  });
});

describe("curl builder", () => {
  const base: CurlSpec = { method: "GET", url: "https://api.example.com/items?q=a b", headers: "", body: "", bodyType: "none", auth: { kind: "none" }, followRedirects: false, includeHeaders: false, compressed: false, insecure: false, timeout: 0 };
  it("quotes for POSIX shells and PowerShell", () => {
    expect(quoteArg("it's", "posix")).toBe(`'it'\\''s'`);
    expect(quoteArg("it's", "powershell")).toBe(`'it''s'`);
    expect(quoteArg("plain", "posix")).toBe("plain");
  });
  it("builds GET, JSON POST with bearer auth, form posts and HEAD", () => {
    expect(buildCurl(base, "posix", false)).toBe("curl 'https://api.example.com/items?q=a b'");
    const post = buildCurl({ ...base, method: "POST", body: '{"a":1}', bodyType: "json", auth: { kind: "bearer", token: "t0k" }, followRedirects: true }, "posix");
    expect(post).toBe(`curl \\\n  -H 'Content-Type: application/json' \\\n  -H 'Authorization: Bearer t0k' \\\n  --data-raw '{"a":1}' \\\n  -L \\\n  'https://api.example.com/items?q=a b'`);
    expect(buildCurl({ ...base, method: "PUT", body: "a=1\nb=x y", bodyType: "form", auth: { kind: "basic", user: "u", password: "p" } }, "powershell", false)).toBe(
      "curl.exe -X PUT -u u:p --data-urlencode a=1 --data-urlencode 'b=x y' 'https://api.example.com/items?q=a b'",
    );
    expect(buildCurl({ ...base, method: "HEAD" }, "posix", false)).toBe("curl -I 'https://api.example.com/items?q=a b'");
  });
});

describe("HTTP status codes", () => {
  it("are unique, sorted and classed", () => {
    const codes = HTTP_STATUS.map((s) => s[0]);
    expect(new Set(codes).size).toBe(codes.length);
    expect([...codes].sort((a, b) => a - b)).toEqual(codes);
    expect(statusClass(404)).toBe("4");
  });
});

describe("CIDR", () => {
  it("IPv4 networks, /31 and masks", () => {
    const s = subnet("192.168.1.10/24");
    expect([s.network, s.last, s.firstHost, s.lastHost, s.mask, s.wildcard, s.hosts, s.kind]).toEqual(["192.168.1.0", "192.168.1.255", "192.168.1.1", "192.168.1.254", "255.255.255.0", "0.0.0.255", BigInt(254), "private"]);
    expect(subnet("10.0.0.0/31").hosts).toBe(BigInt(2));
    expect(subnet("8.8.8.8 255.255.240.0").prefix).toBe(20);
    expect(subnet("8.8.8.8").kind).toBe("public");
    expect(() => subnet("1.2.3.4/33")).toThrow();
    expect(() => subnet("1.2.3.256/8")).toThrow();
    expect(() => subnet("1.2.3.4 255.0.255.0")).toThrow();
  });
  it("IPv6 with RFC 5952 text", () => {
    const s = subnet("2001:db8::1/48");
    expect([s.network, s.last, s.kind]).toEqual(["2001:db8::", "2001:db8:0:ffff:ffff:ffff:ffff:ffff", "documentation"]);
    expect(s.total).toBe(BigInt(2) ** BigInt(80));
    expect(formatIPv6(parseIPv6("2001:0db8:0000:0000:0001:0000:0000:0001"))).toBe("2001:db8::1:0:0:1");
    expect(formatIPv6(parseIPv6("2001:db8:0:1:1:1:1:1"))).toBe("2001:db8:0:1:1:1:1:1");
    expect(formatIPv6(parseIPv6("::ffff:192.0.2.1"))).toBe("::ffff:c000:201");
    expect(subnet("fe80::1%eth0").kind).toBe("linkLocal");
    expect(() => parseIPv6("1::2::3")).toThrow();
    expect(groupBig(BigInt(1234567))).toBe("1,234,567");
  });
});

describe("user-agent parser", () => {
  it("tells Edge, Chrome, Firefox, Safari, Samsung and bots apart", () => {
    const edge = parseUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.86");
    expect([edge.browser, edge.browserVersion, edge.engine, edge.os, edge.osVersion, edge.device, edge.cpu]).toEqual(["Microsoft Edge", "131.0.2903.86", "Blink", "Windows", "10 / 11", "desktop", "x64"]);
    const iphone = parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1");
    expect([iphone.browser, iphone.engine, iphone.os, iphone.osVersion, iphone.device]).toEqual(["Chrome", "WebKit", "iOS", "17.5", "mobile"]);
    const ff = parseUserAgent("Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0");
    expect([ff.browser, ff.engine, ff.os]).toEqual(["Firefox", "Gecko", "Ubuntu"]);
    const safari = parseUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15");
    expect([safari.browser, safari.browserVersion, safari.os]).toEqual(["Safari", "17.4", "macOS"]);
    const tab = parseUserAgent("Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Safari/537.36");
    expect([tab.browser, tab.os, tab.device]).toEqual(["Samsung Internet", "Android", "tablet"]);
    expect(parseUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)").bot).toBe("Googlebot");
    expect(parseUserAgent("curl/8.5.0").device).toBe("bot");
  });
});

describe("Markdown", () => {
  const html = (s: string) => toHtml(parseMarkdown(s));
  it("renders the common syntax", () => {
    expect(html("# Title\n\nSome **bold**, *em*, ~~old~~ and `code`.\n\n- a\n- [x] done\n\n1. one\n2. two\n\n> quote\n\n---\n\n```js\nlet a = 1 < 2;\n```")).toBe(
      [
        "<h1>Title</h1>",
        "<p>Some <strong>bold</strong>, <em>em</em>, <del>old</del> and <code>code</code>.</p>",
        "<ul>\n<li>a</li>\n<li><input type=\"checkbox\" disabled checked> done</li>\n</ul>",
        "<ol>\n<li>one</li>\n<li>two</li>\n</ol>",
        "<blockquote>\n<p>quote</p>\n</blockquote>",
        "<hr>",
        '<pre><code class="language-js">let a = 1 &lt; 2;</code></pre>',
      ].join("\n"),
    );
    expect(html("| a | b |\n|:--|--:|\n| 1 | 2 |")).toBe('<table>\n<thead><tr><th style="text-align:left">a</th><th style="text-align:right">b</th></tr></thead>\n<tbody>\n<tr><td style="text-align:left">1</td><td style="text-align:right">2</td></tr>\n</tbody>\n</table>');
    expect(html("مرحبا **بالعالم**")).toBe("<p>مرحبا <strong>بالعالم</strong></p>");
    expect(html("snake_case_name")).toBe("<p>snake_case_name</p>");
  });
  it("never lets HTML or script links through", () => {
    expect(html('<script>alert(1)</script> <img src=x onerror="alert(1)">')).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt; &lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>");
    expect(html("[x](javascript:alert(1)) [y](https://a.test/?q=1 \"t\") [z](data:text/html,hi)")).toBe('<p>x <a href="https://a.test/?q=1" title="t" rel="noopener noreferrer nofollow">y</a> z</p>');
    expect(safeHref("JaVaScRiPt:alert(1)")).toBeNull();
    expect(safeHref("#top")).toBe("#top");
    expect(html("![logo](https://x.test/a.png)")).toBe('<p><img src="https://x.test/a.png" alt="logo"></p>');
    expect(htmlDocument("<t>", "<p>x</p>", "ar", "rtl")).toContain('<title>&lt;t&gt;</title>');
  });
});
