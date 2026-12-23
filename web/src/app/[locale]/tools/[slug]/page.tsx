import type { Metadata } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { FavoriteStar, RecordRecent } from "@/components/FavoriteStar";
import { NetBadge } from "@/components/NetBadge";
import { PageGuide } from "@/components/PageGuide";
import { SubpageShell } from "@/components/SubpageShell";
import { UtilityHost } from "@/components/UtilityHost";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { pageGuide } from "@/lib/page-guides";
import { MAX_TITLE, pageMetadata } from "@/lib/seo";
import { DESKTOP_EXPORT } from "@/lib/desktop";
import { UTILITIES, utilitiesIn, utilityBySlug } from "@/lib/utilities";

// One utility: a static page per tool and locale. Its component is loaded in the browser; it gets only its own strings.

type Props = { params: Promise<{ locale: string; slug: string }> };

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => UTILITIES.map((u) => ({ locale, slug: u.slug })));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const tool = utilityBySlug(slug);
  if (!hasLocale(routing.locales, locale) || !tool) return {};
  const t = await getTranslations({ locale, namespace: "utilities" });
  const m = await getTranslations({ locale, namespace: "meta" });
  const name = t(`${slug}.name`);
  const title = t("hub.pageMetaTitle", { name });
  return pageMetadata({
    locale,
    path: `/tools/${slug}`,
    title: pageGuide(locale, `/tools/${slug}`)?.title ?? (title.length > MAX_TITLE ? `${name} | DropFlow` : title),
    description: t(`${slug}.description`),
    imageAlt: m("ogAlt"),
  });
}

export default async function Page({ params }: Props) {
  const { locale, slug } = await params;
  const tool = utilityBySlug(slug);
  if (!hasLocale(routing.locales, locale) || !tool) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "utilities" });
  const all = (await getMessages({ locale })).utilities as Record<string, unknown>;
  const related = utilitiesIn(tool.category).filter((u) => u.slug !== slug).slice(0, 6);

  return (
    <SubpageShell locale={locale}>
      <article className="mx-auto max-w-4xl px-4 pb-20 pt-10 sm:px-6" data-testid="utility-page">
        <Link href="/tools" className="text-sm font-semibold text-primary" data-testid="utility-back">
          ← {t("hub.back")}
        </Link>
        <p className="mt-6 text-sm font-semibold text-muted">{t(`categories.${tool.category}`)}</p>
        <div className="mt-1 flex items-start justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{t(`${slug}.name`)}</h1>
          <FavoriteStar id={`util:${slug}`} name={t(`${slug}.name`)} className="mt-1" />
        </div>
        <RecordRecent id={`util:${slug}`} />
        <p className="mt-3 text-lg text-muted">{t(`${slug}.description`)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <NetBadge plain={DESKTOP_EXPORT} />
          <p className="text-sm text-muted">{t("common.localOnly")}</p>
        </div>
        <div className="mt-8">
          <NextIntlClientProvider locale={locale} messages={{ utilities: { common: all.common, [slug]: all[slug] } }}>
            <UtilityHost slug={slug} />
          </NextIntlClientProvider>
        </div>
        {/* The Windows app's offline Tools window shows the tool alone. */}
        {DESKTOP_EXPORT ? null : <PageGuide locale={locale} path={`/tools/${slug}`} faqTitle={t("hub.faq")} />}
        {related.length > 0 ? (
          <nav className="mt-12" aria-label={t(`categories.${tool.category}`)}>
            <ul className="flex flex-wrap gap-2">
              {related.map((u) => (
                <li key={u.slug}>
                  <Link href={`/tools/${u.slug}`} prefetch={false} className="inline-flex min-h-11 items-center rounded-full border border-border px-3.5 text-sm font-medium hover:border-primary hover:text-primary">
                    {t(`${u.slug}.name`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </article>
    </SubpageShell>
  );
}
