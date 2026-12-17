// SPDX-License-Identifier: GPL-3.0-or-later
// Inside the Windows app (the offline Tools window, built with DROPFLOW_DESKTOP_EXPORT=1) the utilities do not run "in your
// browser": they run on the user's computer, inside the app. This rewrites the utilities' wording for that build only; the
// website keeps its own text. Strings that are really about browsers (the user-agent parser, a CSS support note) stay as they are.

type Tree = { [key: string]: unknown };

/** Whole strings that get their own wording in the app. */
const EXACT: Record<string, Record<string, string>> = {
  ar: {
    "common.localOnly": "يعمل على جهازك. لا يُرفع شيء.",
    "hub.title": "أدوات مجانية تعمل على جهازك",
  },
  en: {
    "common.localOnly": "Runs on your computer. Nothing is uploaded.",
    "hub.title": "Free tools that run on your computer",
  },
};

/** Phrase replacements, longest first so a short phrase never cuts into a longer one. */
const PHRASES: Record<string, [RegExp, string][]> = {
  ar: [
    [/المدمج في متصفحك/g, "المدمج في البرنامج"],
    [/من مصدر العشوائية الآمن في متصفحك/g, "من مصدر العشوائية الآمن في جهازك"],
    [/في هذا المتصفح/g, "على هذا الجهاز"],
    [/من هذا المتصفح/g, "من هذا الجهاز"],
    [/من متصفحك/g, "من البرنامج"],
    [/في متصفحك/g, "على جهازك"],
    [/هذا المتصفح/g, "هذا البرنامج"],
    [/يطلب المتصفح/g, "يطلب البرنامج"],
    [/يسألك المتصفح/g, "يسألك البرنامج"],
    [/يستخدم المتصفح/g, "يستخدم البرنامج"],
    [/لم يستطع المتصفح/g, "لم يستطع البرنامج"],
    [/في المتصفح/g, "في البرنامج"],
    [/بانتظار المتصفح/g, "بانتظار البرنامج"],
  ],
  en: [
    [/built into your browser/g, "built into the app"],
    [/your browser's secure random source/g, "your computer's secure random source"],
    [/in this browser/g, "on this computer"],
    [/from this browser/g, "from this computer"],
    [/from your browser/g, "from the app"],
    [/in your browser/g, "on your computer"],
    [/Your browser asks/g, "The app asks"],
    [/This browser/g, "This app"],
    [/The browser/g, "The app"],
    [/the browser's/g, "the app's"],
    [/the browser/g, "the app"],
  ],
};

/** Utilities (or single keys) whose browser wording is about browsers themselves. */
const KEEP = new Set(["user-agent-parser", "glassmorphism-builder.note"]);

export function desktopWording(messages: Tree, locale: string): Tree {
  const utilities = messages.utilities as Tree | undefined;
  if (!utilities) return messages;
  const exact = EXACT[locale] ?? {};
  const phrases = PHRASES[locale] ?? [];
  const rewrite = (node: unknown, path: string): unknown => {
    if (KEEP.has(path) || KEEP.has(path.split(".")[0])) return node;
    if (typeof node === "string") {
      if (path in exact) return exact[path];
      return phrases.reduce((text, [from, to]) => text.replace(from, to), node);
    }
    if (typeof node === "object" && node !== null && !Array.isArray(node))
      return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, rewrite(v, path ? `${path}.${k}` : k)]));
    return node;
  };
  return { ...messages, utilities: rewrite(utilities, "") };
}
