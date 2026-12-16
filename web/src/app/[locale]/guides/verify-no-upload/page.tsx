// SPDX-License-Identifier: GPL-3.0-or-later
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { GuideCards, NetworkIllustration } from "@/components/GuideSteps";
import { SubpageShell } from "@/components/SubpageShell";
import { routing } from "@/i18n/routing";
import { howToJsonLd, jsonLdString, pageMetadata } from "@/lib/seo";

// "See for yourself: nothing is uploaded": the Network tab, step by step, in Chrome/Edge, Firefox and Safari. Static.

type Props = { params: Promise<{ locale: string }> };
type Guide = { id: string; name: string; steps: string[] };
const PATH = "/guides/verify-no-upload";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "guides.verify" });
  const m = await getTranslations({ locale, namespace: "meta" });
  return pageMetadata({ locale, path: PATH, title: t("metaTitle"), description: t("metaDescription"), imageAlt: m("ogAlt") });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "guides.verify" });
  const browsers = ((await getMessages({ locale })) as { guides: { verify: { browsers: Guide[] } } }).guides.verify.browsers;

  return (
    <SubpageShell locale={locale}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(howToJsonLd(locale, PATH, browsers, t("metaDescription"))) }} />
      <div aria-hidden="true" className="blobs" />
      <section className="relative mx-auto max-w-6xl px-4 pb-20 pt-12 sm:px-6 lg:pt-20" data-testid="guide-verify">
        <div className="grid items-center gap-10 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">{t("title")}</h1>
            <p className="mt-4 text-xl text-muted">{t("lead")}</p>
            <a href={`/${locale}/app`} className="btn-primary mt-8 inline-flex min-h-12 items-center rounded-full px-6 font-bold" data-testid="guide-cta">
              {t("cta")}
            </a>
          </div>
          <NetworkIllustration />
        </div>

        <GuideCards groups={browsers} />

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {(["offline", "badge"] as const).map((k) => (
            <section key={k} className="rounded-4xl border border-border p-6">
              <h2 className="text-lg font-bold">{t(`${k}.title`)}</h2>
              <p className="mt-2 text-muted">{t(`${k}.text`)}</p>
            </section>
          ))}
        </div>
      </section>
    </SubpageShell>
  );
}
