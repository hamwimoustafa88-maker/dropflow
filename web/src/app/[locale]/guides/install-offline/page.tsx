// SPDX-License-Identifier: GPL-3.0-or-later
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { GuideCards } from "@/components/GuideSteps";
import { SubpageShell } from "@/components/SubpageShell";
import { routing } from "@/i18n/routing";
import { howToJsonLd, jsonLdString, pageMetadata } from "@/lib/seo";

// Install the web app (iPhone/iPad Safari, Android Chrome, desktop Chrome/Edge) and what works offline. Static.

type Props = { params: Promise<{ locale: string }> };
type Guide = { id: string; name: string; steps: string[] };
const PATH = "/guides/install-offline";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "guides.install" });
  const m = await getTranslations({ locale, namespace: "meta" });
  return pageMetadata({ locale, path: PATH, title: t("metaTitle"), description: t("metaDescription"), imageAlt: m("ogAlt") });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "guides.install" });
  const install = ((await getMessages({ locale })) as { guides: { install: { platforms: Guide[]; offline: { items: string[] } } } }).guides.install;

  return (
    <SubpageShell locale={locale}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(howToJsonLd(locale, PATH, install.platforms, t("metaDescription"))) }} />
      <div aria-hidden="true" className="blobs" />
      <section className="relative mx-auto max-w-6xl px-4 pb-20 pt-12 sm:px-6 lg:pt-20" data-testid="guide-install">
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">{t("title")}</h1>
        <p className="mt-4 max-w-2xl text-xl text-muted">{t("lead")}</p>
        <a href={`/${locale}/app`} className="btn-primary mt-8 inline-flex min-h-12 items-center rounded-full px-6 font-bold" data-testid="guide-cta">
          {t("cta")}
        </a>

        <GuideCards groups={install.platforms} />

        <section className="mt-6 rounded-4xl border border-border p-6" aria-labelledby="offline-h">
          <h2 id="offline-h" className="text-lg font-bold">
            {t("offline.title")}
          </h2>
          <ul className="mt-3 grid gap-2">
            {install.offline.items.map((item) => (
              <li key={item} className="flex gap-3">
                <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-full bg-accent" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </section>
    </SubpageShell>
  );
}
