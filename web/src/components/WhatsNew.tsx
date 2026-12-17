import { useTranslations } from "next-intl";
import { LATEST_VERSION } from "@/lib/downloads";

// "What's new" in the released version: a few cards, one short line each. The list must only name what LATEST_VERSION ships.
export const NEWS = ["tools", "search", "encrypt", "inspect", "dxf", "settings"] as const;

const ICONS: Record<(typeof NEWS)[number], string> = {
  tools: "M4 4h7v7H4V4ZM13 4h7v7h-7V4ZM4 13h7v7H4v-7ZM13 13h7v7h-7v-7Z",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4",
  encrypt: "M6 11h12v9H6v-9ZM8 11V8a4 4 0 0 1 8 0v3",
  inspect: "M7 3h7l5 5v13H7V3ZM14 3v5h5M10 14h6M10 17h4",
  dxf: "M4 20 20 4M4 4h6M4 4v6M20 20h-6M20 20v-6",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
};

export function WhatsNew() {
  const t = useTranslations("news");
  return (
    <section id="new" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24" data-testid="whats-new">
      <h2 className="reveal text-4xl font-bold tracking-tight sm:text-6xl">
        {t("title")} <span className="text-gradient" dir="ltr">{LATEST_VERSION}</span>
      </h2>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {NEWS.map((n) => (
          <li key={n} className="reveal glass rounded-4xl p-6 transition-transform duration-300 hover:-translate-y-1">
            <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={ICONS[n]} />
              </svg>
            </span>
            <h3 className="mt-4 text-xl font-bold tracking-tight">{t(`${n}.title`)}</h3>
            <p className="mt-1 text-muted">{t(`${n}.text`)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
