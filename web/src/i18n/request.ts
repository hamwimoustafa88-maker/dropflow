import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "./routing";
import { MESSAGE_GROUPS } from "./groups";
import { SITE_MESSAGE_FILES } from "./site-files";
import { mergeMessages } from "./merge";
import { desktopWording } from "./desktop-wording";
import { DESKTOP_EXPORT } from "@/lib/desktop";

// messages/<locale>.json plus one file per group of utilities (messages/groups/<group>.<locale>.json), so work on different
// tools never edits the same file. Groups are deep-merged into the main messages (they add keys under "utilities").

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const base = (await import(`../../messages/${locale}.json`)).default;
  const groups = await Promise.all(MESSAGE_GROUPS.map(async (g) => (await import(`../../messages/groups/${g}.${locale}.json`)).default));
  const site = await Promise.all(SITE_MESSAGE_FILES.map(async (f) => (await import(`../../messages/site/${f}.${locale}.json`)).default));
  const messages = mergeMessages(base, ...groups, ...site);
  // In the Windows app's Tools window the utilities run on the computer, not "in your browser" (desktop-wording.ts).
  return { locale, messages: DESKTOP_EXPORT ? desktopWording(messages, locale) : messages };
});
