// SPDX-License-Identifier: GPL-3.0-or-later
// User-agent reader with its own rules (order matters: Edge and Opera also say "Chrome", Chrome also says "Safari").
// Since 2021 browsers freeze parts of the string (Windows 11 still says "Windows NT 10.0", macOS stays at 10_15_7),
// so the version of the system is a best guess; the page says so.

export type UaInfo = {
  browser?: string;
  browserVersion?: string;
  engine?: string;
  os?: string;
  osVersion?: string;
  device: "desktop" | "mobile" | "tablet" | "bot" | "unknown";
  bot?: string;
  cpu?: string;
};

const BOTS: [RegExp, string][] = [
  [/Googlebot|Google-InspectionTool|AdsBot-Google/i, "Googlebot"],
  [/bingbot|BingPreview/i, "Bingbot"],
  [/YandexBot/i, "YandexBot"],
  [/DuckDuckBot/i, "DuckDuckBot"],
  [/Baiduspider/i, "Baiduspider"],
  [/facebookexternalhit|Facebot/i, "Facebook"],
  [/Twitterbot/i, "Twitterbot"],
  [/LinkedInBot/i, "LinkedInBot"],
  [/Slackbot/i, "Slackbot"],
  [/WhatsApp/i, "WhatsApp"],
  [/TelegramBot/i, "TelegramBot"],
  [/Applebot/i, "Applebot"],
  [/GPTBot|ChatGPT-User|OAI-SearchBot/i, "OpenAI"],
  [/ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai/i, "Anthropic"],
  [/PerplexityBot/i, "PerplexityBot"],
  [/AhrefsBot|SemrushBot|MJ12bot|DotBot/i, "SEO crawler"],
  [/curl\//i, "curl"],
  [/Wget\//i, "Wget"],
  [/python-requests|aiohttp|httpx/i, "Python"],
  [/node-fetch|undici|axios/i, "Node.js"],
  [/\b(bot|crawler|spider|crawl)\b/i, "Bot"],
];

const BROWSERS: [RegExp, string][] = [
  [/EdgA?\/([\d.]+)/, "Microsoft Edge"],
  [/EdgiOS\/([\d.]+)/, "Microsoft Edge"],
  [/OPR\/([\d.]+)|Opera\/.*Version\/([\d.]+)/, "Opera"],
  [/SamsungBrowser\/([\d.]+)/, "Samsung Internet"],
  [/YaBrowser\/([\d.]+)/, "Yandex Browser"],
  [/Vivaldi\/([\d.]+)/, "Vivaldi"],
  [/UCBrowser\/([\d.]+)/, "UC Browser"],
  [/Brave\/([\d.]+)/, "Brave"],
  [/FxiOS\/([\d.]+)/, "Firefox"],
  [/CriOS\/([\d.]+)/, "Chrome"],
  [/Firefox\/([\d.]+)/, "Firefox"],
  [/Chrome\/([\d.]+)/, "Chrome"],
  [/Version\/([\d.]+).*Safari\//, "Safari"],
  [/MSIE ([\d.]+)|Trident\/.*rv:([\d.]+)/, "Internet Explorer"],
];

const WINDOWS: Record<string, string> = { "10.0": "10 / 11", "6.3": "8.1", "6.2": "8", "6.1": "7", "6.0": "Vista", "5.1": "XP", "5.2": "XP x64" };

export function parseUserAgent(ua: string): UaInfo {
  const out: UaInfo = { device: "unknown" };
  const bot = BOTS.find(([re]) => re.test(ua));
  if (bot) {
    out.bot = bot[1];
    out.device = "bot";
  }
  for (const [re, name] of BROWSERS) {
    const m = re.exec(ua);
    if (m) {
      out.browser = name;
      out.browserVersion = m.slice(1).find(Boolean);
      break;
    }
  }
  if (/iPhone|iPad|iPod/.test(ua) && out.browser && out.browser !== "Safari") out.engine = "WebKit"; // every iOS browser
  else if (/Gecko\/\d/.test(ua) && /Firefox|FxiOS/.test(ua)) out.engine = "Gecko";
  else if (/Chrome\/|Chromium|EdgA?\//.test(ua)) out.engine = "Blink";
  else if (/AppleWebKit/.test(ua)) out.engine = "WebKit";
  else if (/Trident/.test(ua)) out.engine = "Trident";

  let m: RegExpExecArray | null;
  if ((m = /Windows NT ([\d.]+)/.exec(ua))) {
    out.os = "Windows";
    out.osVersion = WINDOWS[m[1]] ?? m[1];
  } else if ((m = /(?:iPhone|CPU) OS ([\d_]+)/.exec(ua))) {
    out.os = /iPad/.test(ua) ? "iPadOS" : "iOS";
    out.osVersion = m[1].replace(/_/g, ".");
  } else if ((m = /Android ([\d.]+)/.exec(ua)) || /Android/.test(ua)) {
    out.os = "Android";
    out.osVersion = m?.[1];
  } else if ((m = /Mac OS X ([\d_.]+)/.exec(ua))) {
    out.os = "macOS";
    out.osVersion = m[1].replace(/_/g, ".");
  } else if (/CrOS/.test(ua)) out.os = "ChromeOS";
  else if (/Linux/.test(ua)) out.os = /Ubuntu/.test(ua) ? "Ubuntu" : "Linux";

  if ((m = /\b(x86_64|x64|Win64|WOW64|amd64)\b/i.exec(ua))) out.cpu = "x64";
  else if (/\b(arm64|aarch64)\b/i.test(ua)) out.cpu = "ARM64";
  else if (/\barm/i.test(ua)) out.cpu = "ARM";

  if (out.device !== "bot") {
    if (/iPad|Tablet|PlayBook|Silk/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) out.device = "tablet";
    else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/.test(ua)) out.device = "mobile";
    else if (out.os) out.device = "desktop";
  }
  return out;
}
