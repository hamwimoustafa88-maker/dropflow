// SPDX-License-Identifier: GPL-3.0-or-later
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SettingsPanel, type SettingsLabels } from "@/components/SettingsPanel";
import { SubpageShell } from "@/components/SubpageShell";
import { routing } from "@/i18n/routing";
import { pageMetadata } from "@/lib/seo";

// Settings & privacy: theme, what the site keeps in this browser, clear / erase. Static page; the panel is a client island that
// gets its strings as props (the message tree is not shipped).

type Props = { params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "settings" });
  const m = await getTranslations({ locale, namespace: "meta" });
  return pageMetadata({ locale, path: "/settings", title: t("metaTitle"), description: t("metaDescription"), imageAlt: m("ogAlt") });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "settings" });
  const raw = (await getMessages({ locale })).settings as Record<string, unknown>;
  const labels: SettingsLabels = {
    theme: raw.theme as SettingsLabels["theme"],
    storage: raw.storage as SettingsLabels["storage"],
    items: raw.items as SettingsLabels["items"],
    clearRecent: t("clearRecent"),
    recentCleared: t("recentCleared"),
    erase: raw.erase as SettingsLabels["erase"],
    verify: t("verify"),
    verifyHref: `/${locale}/guides/verify-no-upload`,
  };
  return (
    <SubpageShell locale={locale}>
      <section className="mx-auto max-w-3xl px-4 pb-20 pt-12 sm:px-6" data-testid="settings-page">
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">{t("title")}</h1>
        <p className="mt-3 text-lg text-muted">{t("lead")}</p>
        <SettingsPanel labels={labels} locale={locale} />
      </section>
    </SubpageShell>
  );
}
