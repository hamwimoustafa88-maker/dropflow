// SPDX-License-Identifier: GPL-3.0-or-later
// Guide text under a tool or a conversion: how it works, a worked example, its limits and common questions. Kept out of the
// next-intl messages so it is never shipped to the browser as data; pages render it on the server at build time.
import ar from "../../messages/page-guides/ar.json";
import en from "../../messages/page-guides/en.json";

export interface PageGuide {
  /** Search title of a tool page. Conversion pages keep their shared pattern. */
  title?: string;
  sections: { h: string; p: string[] }[];
  faq: { q: string; a: string }[];
}

export const PAGE_GUIDES: Record<string, Record<string, PageGuide>> = { ar, en };

/** The guide of a page ("/tools/zakat-calculator"), or undefined when it has none. */
export function pageGuide(locale: string, path: string): PageGuide | undefined {
  return PAGE_GUIDES[locale]?.[path];
}
