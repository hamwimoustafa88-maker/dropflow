// SPDX-License-Identifier: GPL-3.0-or-later
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SubpageShell } from "@/components/SubpageShell";
import { routing } from "@/i18n/routing";
import { pageMetadata } from "@/lib/seo";

// Local tools vs upload-based online tools: a neutral, generic comparison (no product or company is named). Static.

type Props = { params: Promise<{ locale: string }> };
type Compare = { rows: { k: string; local: string; cloud: string }[]; points: { t: string; d: string }[] };
const PATH = "/compare/local-vs-cloud";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "guides.compare" });
  const m = await getTranslations({ locale, namespace: "meta" });
  return pageMetadata({ locale, path: PATH, title: t("metaTitle"), description: t("metaDescription"), imageAlt: m("ogAlt") });
}

function Mark({ good }: { good: boolean }) {
  return good ? (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-ok" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M6 12h12" />
    </svg>
  );
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "guides.compare" });
  const c = ((await getMessages({ locale })) as { guides: { compare: Compare } }).guides.compare;

  return (
    <SubpageShell locale={locale}>
      <div aria-hidden="true" className="blobs" />
      <section className="relative mx-auto max-w-5xl px-4 pb-20 pt-12 sm:px-6 lg:pt-20" data-testid="compare-page">
        <h1 className="text-5xl font-bold tracking-tight sm:text-7xl">
          <span className="text-gradient">{t("title")}</span>
        </h1>
        <p className="mt-4 text-xl text-muted">{t("lead")}</p>

        <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {c.points.map((p) => (
            <li key={p.t} className="glass rounded-3xl p-5">
              <p className="text-lg font-bold">{p.t}</p>
              <p className="mt-1 text-sm text-muted">{p.d}</p>
            </li>
          ))}
        </ul>

        <div className="mt-10 overflow-x-auto rounded-4xl border border-border">
          <table className="w-full min-w-[34rem] border-collapse text-start" data-testid="compare-table">
            <thead>
              <tr className="bg-surface-2 text-sm">
                <th scope="col" className="p-4 text-start font-semibold text-muted">
                  <span className="sr-only">{t("cols.aspect")}</span>
                </th>
                <th scope="col" className="p-4 text-start font-bold text-primary">
                  {t("cols.local")}
                </th>
                <th scope="col" className="p-4 text-start font-bold">
                  {t("cols.cloud")}
                </th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.k} className="border-t border-border">
                  <th scope="row" className="p-4 text-start font-semibold">
                    {r.k}
                  </th>
                  <td className="p-4">
                    <span className="flex items-center gap-2">
                      <Mark good />
                      {r.local}
                    </span>
                  </td>
                  <td className="p-4 text-muted">
                    <span className="flex items-center gap-2">
                      <Mark good={false} />
                      {r.cloud}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="mt-8 rounded-4xl border border-border p-6" aria-labelledby="when-h">
          <h2 id="when-h" className="text-lg font-bold">
            {t("when.title")}
          </h2>
          <p className="mt-2 text-muted">{t("when.text")}</p>
        </section>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <a href={`/${locale}/app`} className="btn-primary inline-flex min-h-12 items-center rounded-full px-6 font-bold" data-testid="compare-cta">
            {t("cta")}
          </a>
          <a href={`/${locale}/guides/verify-no-upload`} className="inline-flex min-h-12 items-center rounded-full border border-border px-6 font-semibold hover:border-primary">
            {t("verify")}
          </a>
        </div>
      </section>
    </SubpageShell>
  );
}
