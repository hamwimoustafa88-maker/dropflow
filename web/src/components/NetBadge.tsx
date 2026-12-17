"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// "0 bytes sent to any server": a live count of the requests this page made to OTHER sites, as the browser itself reports
// them (PerformanceObserver, resource entries). Opening it says how to check in the browser's developer tools.
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { foreignUrls } from "@/lib/net-count";

/** `plain`: the count only, without the "check in your browser's developer tools" note (the Windows app's Tools window has no
 *  developer tools, and its own request filter is what keeps pages offline there). */
export function NetBadge({ className = "", plain = false }: { className?: string; plain?: boolean }) {
  const t = useTranslations("ux.net");
  const locale = useLocale();
  const [foreign, setForeign] = useState(0);

  useEffect(() => {
    if (typeof PerformanceObserver === "undefined" || typeof performance === "undefined") return;
    const origin = window.location.origin;
    let n = 0;
    const add = (list: readonly { name: string }[]) => {
      const more = foreignUrls(list, origin).length;
      if (more) {
        n += more;
        setForeign(n);
      }
    };
    const po = new PerformanceObserver((list) => add(list.getEntries()));
    try {
      // buffered: entries recorded before this component mounted count too.
      po.observe({ type: "resource", buffered: true });
    } catch {
      add(performance.getEntriesByType("resource"));
    }
    return () => po.disconnect();
  }, []);

  const dot = <span aria-hidden="true" className={`size-2.5 rounded-full ${foreign === 0 ? "bg-ok" : "bg-warn"}`} />;
  const label = <span data-testid="net-badge-text">{foreign === 0 ? t("zero") : t("some", { count: foreign })}</span>;
  if (plain)
    return (
      <span className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-sm font-semibold ${className}`} data-testid="net-badge" data-foreign={foreign}>
        {dot}
        {label}
      </span>
    );

  return (
    <details className={`group relative ${className}`} data-testid="net-badge" data-foreign={foreign}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-sm font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className={`size-2.5 rounded-full ${foreign === 0 ? "bg-ok" : "bg-warn"}`} />
        <span data-testid="net-badge-text">{foreign === 0 ? t("zero") : t("some", { count: foreign })}</span>
      </summary>
      <div className="absolute end-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-surface p-4 text-sm shadow-soft">
        <p className="font-bold">{t("title")}</p>
        <p className="mt-1 text-muted">{t("body")}</p>
        <a href={`/${locale}/guides/verify-no-upload`} target="_blank" rel="noopener" className="mt-3 inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline" data-testid="net-badge-guide">
          {t("guide")} ↗
        </a>
      </div>
    </details>
  );
}
