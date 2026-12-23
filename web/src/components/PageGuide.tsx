// SPDX-License-Identifier: GPL-3.0-or-later
import { pageGuide } from "@/lib/page-guides";
import { faqJsonLd, jsonLdString } from "@/lib/seo";

// The guide text of a tool or conversion page (messages/page-guides) with its questions as FAQPage JSON-LD. Server component:
// plain HTML, no script. Renders nothing for a page without a guide.
export function PageGuide({ locale, path, faqTitle }: { locale: string; path: string; faqTitle: string }) {
  const guide = pageGuide(locale, path);
  if (!guide) return null;
  return (
    <div className="mt-16 max-w-3xl border-t border-border pt-10" data-testid="page-guide">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(faqJsonLd(locale, path, guide.faq)) }} />
      {guide.sections.map((s) => (
        <section key={s.h} className="mb-10">
          <h2 className="text-2xl font-bold tracking-tight">{s.h}</h2>
          {s.p.map((text) => (
            <p key={text} className="mt-3 text-lg leading-relaxed text-muted">
              {text}
            </p>
          ))}
        </section>
      ))}
      <section>
        <h2 className="text-2xl font-bold tracking-tight">{faqTitle}</h2>
        {guide.faq.map(({ q, a }) => (
          <div key={q} className="mt-6">
            <h3 className="text-lg font-semibold">{q}</h3>
            <p className="mt-1 text-lg leading-relaxed text-muted">{a}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
