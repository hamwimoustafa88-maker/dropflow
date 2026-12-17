import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SubpageShell } from "@/components/SubpageShell";
import { UtilityHub, type HubItem } from "@/components/UtilityHub";
import { routing } from "@/i18n/routing";
import { DESKTOP_EXPORT } from "@/lib/desktop";
import { pageMetadata } from "@/lib/seo";
import { UTILITIES, UTILITY_CATEGORIES } from "@/lib/utilities";

// The utilities hub: every tool that needs no file, by category, with a filter. Static; the filter is a small client island
// that gets the names as props (the full message tree is never sent to the browser).

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "utilities.hub" });
  const m = await getTranslations({ locale, namespace: "meta" });
  return pageMetadata({ locale, path: "/tools", title: t("metaTitle"), description: t("metaDescription"), imageAlt: m("ogAlt") });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "utilities" });
  const items: HubItem[] = UTILITIES.map((u) => ({
    slug: u.slug,
    category: u.category,
    name: t(`${u.slug}.name`),
    description: t(`${u.slug}.description`),
    keywords: u.keywords ?? [],
  }));
  const categories = UTILITY_CATEGORIES.filter((c) => items.some((i) => i.category === c)).map((c) => ({ id: c, name: t(`categories.${c}`) }));

  return (
    <SubpageShell locale={locale}>
      <section className="mx-auto max-w-6xl px-4 pb-20 pt-12 sm:px-6" data-testid="utility-hub">
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">{t("hub.title")}</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted">{t("hub.lead")}</p>
        <UtilityHub
          items={items}
          categories={categories}
          showFiles={!DESKTOP_EXPORT}
          labels={{ search: t("hub.search"), hint: t("hub.searchHint"), none: t("hub.none"), files: t("hub.files"), localOnly: t("common.localOnly") }}
        />
      </section>
    </SubpageShell>
  );
}
