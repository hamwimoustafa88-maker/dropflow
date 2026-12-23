import type { Metadata } from "next";
import { routing } from "@/i18n/routing";
import { operatingSystems } from "./downloads";
import { PAIRS } from "./pairs";
import { UTILITIES } from "./utilities";
import indexedPages from "@/data/indexed-pages.json";
import sitePages from "@/data/site-pages.json";
import { GPL_URL, RELEASES_URL, REPO_URL, SCOUTHUB_SOCIAL, SCOUTHUB_URL, SITE_URL } from "./site";

// Search metadata shared by every page: canonical + hreflang (ar, en, x-default -> Arabic), Open Graph and Twitter card.
// Next merges metadata shallowly, so each page passes its own title/description and gets the whole set back.

/** Every page of the site, as the path after the locale ("" = landing). Search engines are offered only INDEXED_PAGES. */
export const PAGES: readonly string[] = ["", "/app", "/cli", "/privacy", "/terms", ...sitePages.pages, ...PAIRS.map((p) => `/convert/${p.slug}`), "/tools", ...UTILITIES.map((u) => `/tools/${u.slug}`)];
/** The pages offered to search engines (src/data/indexed-pages.json). The sitemap lists each one in every locale; the others say noindex. */
export const INDEXED_PAGES: readonly string[] = indexedPages.pages;
const indexed = new Set(INDEXED_PAGES);
export type PagePath = string;

/** Longest title that search results usually show in full. */
export const MAX_TITLE = 65;

const OG_LOCALE: Record<string, string> = { ar: "ar_AR", en: "en_US" };

/** hreflang map for a page; relative paths resolve against metadataBase. */
export function languages(path: PagePath, base = ""): Record<string, string> {
  return {
    ...Object.fromEntries(routing.locales.map((l) => [l, `${base}/${l}${path}`])),
    "x-default": `${base}/${routing.defaultLocale}${path}`,
  };
}

export function pageMetadata({ locale, path, title, description, imageAlt }: { locale: string; path: PagePath; title: string; description: string; imageAlt: string }): Metadata {
  const url = `/${locale}${path}`;
  // The share image is generated per locale by [locale]/opengraph-image.tsx; naming it explicitly keeps it on every page,
  // because a page that sets `openGraph` replaces the parent's object.
  const image = { url: `/${locale}/opengraph-image`, width: 1200, height: 630, alt: imageAlt };
  return {
    title,
    description,
    alternates: { canonical: url, languages: languages(path) },
    ...(indexed.has(path) ? {} : { robots: { index: false, follow: true } }),
    openGraph: {
      type: "website",
      siteName: "DropFlow",
      locale: OG_LOCALE[locale],
      alternateLocale: routing.locales.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
      url,
      title,
      description,
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/** Site-wide metadata set once in the locale layout. */
export const siteMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "DropFlow",
  authors: [{ name: "ScoutHub Lab" }],
  creator: "ScoutHub Lab",
  publisher: "ScoutHub Lab",
  category: "technology",
};

/** schema.org description of the product and its source code (rendered as JSON-LD on the landing page). */
export function softwareJsonLd(locale: string, description: string, faq: { q: string; a: string }[] = []) {
  const app = `${SITE_URL}/#software`;
  const scouthub = { "@id": `${SITE_URL}/#scouthub` };
  return {
    "@context": "https://schema.org",
    "@graph": [
      // Who runs the site: the ScoutHub platform (its own node, so search engines and AI assistants find the organisation, its
      // address and its logo). Made by the ScoutHub teams; the lead developer is named as a member, not as the author.
      {
        "@type": "Organization",
        ...scouthub,
        name: "ScoutHub Lab",
        url: SCOUTHUB_URL,
        logo: { "@type": "ImageObject", url: `${SITE_URL}/icons/scouthub.svg` },
        sameAs: SCOUTHUB_SOCIAL.map((s) => s.url),
        member: { "@type": "Person", name: "Moustafa Al-Hamwi", jobTitle: "Lead developer", address: { "@type": "PostalAddress", addressCountry: "LB" } },
      },
      {
        "@type": "SoftwareApplication",
        "@id": app,
        name: "DropFlow",
        url: `${SITE_URL}/${locale}`,
        description,
        operatingSystem: operatingSystems(),
        applicationCategory: "UtilitiesApplication",
        offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
        isAccessibleForFree: true,
        license: GPL_URL,
        downloadUrl: RELEASES_URL,
        inLanguage: ["ar", "en"],
        image: `${SITE_URL}/${locale}/opengraph-image`,
        author: scouthub,
        publisher: scouthub,
      },
      {
        "@type": "SoftwareSourceCode",
        "@id": `${SITE_URL}/#source`,
        name: "DropFlow",
        codeRepository: REPO_URL,
        programmingLanguage: ["C#", "TypeScript"],
        license: GPL_URL,
        targetProduct: { "@id": app },
        author: scouthub,
      },
      ...(faq.length
        ? [
            {
              "@type": "FAQPage",
              "@id": `${SITE_URL}/${locale}#faq`,
              inLanguage: locale,
              mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
            },
          ]
        : []),
    ],
  };
}

/** JSON.stringify for an inline <script type="application/ld+json">: `<` is escaped so no text can close the tag. */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** schema.org FAQPage for the questions shown on a page. */
export function faqJsonLd(locale: string, path: string, faq: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${SITE_URL}/${locale}${path}#faq`,
    inLanguage: locale,
    mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
}

/** schema.org HowTo graph for a guide page: one HowTo per browser / platform, each with its numbered steps. */
export function howToJsonLd(locale: string, path: string, guides: { id: string; name: string; steps: string[] }[], description: string) {
  const url = `${SITE_URL}/${locale}${path}`;
  return {
    "@context": "https://schema.org",
    "@graph": guides.map((g) => ({
      "@type": "HowTo",
      "@id": `${url}#${g.id}`,
      name: g.name,
      description,
      inLanguage: locale,
      url: `${url}#${g.id}`,
      step: g.steps.map((text, i) => ({ "@type": "HowToStep", position: i + 1, text })),
    })),
  };
}
