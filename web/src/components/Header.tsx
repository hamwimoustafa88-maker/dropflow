import { useTranslations } from "next-intl";
import { GitHubLink } from "./GitHubLink";
import { Logo } from "./Logo";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { HeaderTools, ToolsLink } from "./HeaderExtras";

const links = ["how", "features", "formats", "developers"] as const;

export function Header() {
  const t = useTranslations("nav");
  const tc = useTranslations("common");
  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-bg/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <a href="#top" aria-label="DropFlow">
          <Logo compact />
        </a>
        <div className="flex items-center gap-2 lg:gap-4">
          <nav aria-label={tc("mainNav")} className="flex items-center gap-5 text-sm font-medium text-muted">
            {links.map((l) => (
              <a key={l} href={`#${l}`} className="hidden rounded-md py-2 transition-colors duration-200 hover:text-fg lg:inline">
                {t(l)}
              </a>
            ))}
            <ToolsLink className="hidden px-0 sm:inline-flex" />
          </nav>
          <HeaderTools />
          <GitHubLink />
          <LocaleSwitcher />
        </div>
      </div>
    </header>
  );
}
