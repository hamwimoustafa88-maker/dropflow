// SPDX-License-Identifier: GPL-3.0-or-later
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PaletteButton } from "./CommandPalette";

// Shared header pieces: "Tools", the search button (Ctrl+K) and Settings. Used by the landing header and the sub-page frame;
// the web app's header has its own copy with plain links (its pages load with their own security policy).

export function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </svg>
  );
}

export const iconButton =
  "min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-surface text-muted transition-colors duration-200 hover:border-primary hover:text-fg";

/** "Tools" as a text link (hidden on very small screens, where the search button reaches everything). */
export function ToolsLink({ className = "" }: { className?: string }) {
  const t = useTranslations("ux");
  return (
    <Link href="/tools" prefetch={false} data-testid="nav-tools" className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-muted transition-colors duration-200 hover:text-fg ${className}`}>
      {t("tools")}
    </Link>
  );
}

/** Settings (gear). Hidden on phones, where the header has no room; the search (Ctrl+K) lists it. */
export function SettingsLink() {
  const t = useTranslations("ux");
  return (
    <Link href="/settings" prefetch={false} aria-label={t("settings")} title={t("settings")} data-testid="nav-settings" className={`${iconButton} hidden sm:inline-flex`}>
      <GearIcon />
    </Link>
  );
}

export function HeaderTools() {
  return (
    <>
      <PaletteButton />
      <SettingsLink />
    </>
  );
}
