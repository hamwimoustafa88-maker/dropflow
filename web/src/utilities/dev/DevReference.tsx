"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Developer pages: Unix time, cron, curl builder, HTTP status codes, CIDR calculator, user-agent reader.
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { normalizeSearch } from "@/lib/search";
import { CopyButton, ToolPanel } from "../ui";
import { groupBig, subnet } from "./cidr";
import { CronError, FIELDS, nextRuns, parseCron, ranges, type CronField, type ParsedField } from "./cron";
import { buildCurl, type CurlShell, type CurlSpec } from "./curl";
import { HTTP_STATUS, statusClass } from "./http-status";
import { Action, Check, Choice, Facts, LineInput, NumberInput, Problem, Row, Stack, TextBox, useMounted } from "./kit";
import { parseLocalDateTime, relativeTime, timestampToDate, toDateTimeInput, type TimeUnit } from "./time";
import { parseUserAgent } from "./user-agent";

// ---- Unix timestamp ---------------------------------------------------------------------------------------------------------

export function UnixTimestamp() {
  const t = useTranslations("utilities.unix-timestamp");
  const locale = useLocale();
  const [src, setSrc] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [unit, setUnit] = useState<TimeUnit | "auto">("auto");
  const [utc, setUtc] = useState(false);
  const [dt, setDt] = useState(() => toDateTimeInput(new Date(), false));
  const [now] = useState(() => Date.now());
  const r = useMemo(() => {
    try {
      return timestampToDate(src, unit);
    } catch {
      return null;
    }
  }, [src, unit]);
  const back = useMemo(() => {
    try {
      return parseLocalDateTime(dt, utc);
    } catch {
      return null;
    }
  }, [dt, utc]);
  const mounted = useMounted();
  const full = (d: Date, tz?: string) => new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "long", timeZone: tz }).format(d);
  if (!mounted) return <ToolPanel>{null}</ToolPanel>; // depends on the clock and the time zone
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <LineInput label={t("timestamp")} value={src} onChange={setSrc} code testid="ts-input" />
          <Choice label={t("unit")} value={unit} onChange={setUnit} testid="ts-unit" options={(["auto", "s", "ms", "us", "ns"] as const).map((u) => ({ value: u, label: t(`units.${u}`) }))} />
          <Action testid="ts-now" onClick={() => setSrc(String(Math.floor(Date.now() / 1000)))}>
            {t("now")}
          </Action>
        </Row>
        <Problem text={r ? null : t("invalid")} testid="ts-error" />
        {r ? (
          <Facts
            testid="ts-result"
            rows={[
              [t("detected"), t(`units.${r.unit}`)],
              ["ISO 8601 (UTC)", r.date.toISOString()],
              [t("utc"), full(r.date, "UTC")],
              [t("local"), full(r.date)],
              [t("relative"), relativeTime(r.date, locale, now)],
              [t("seconds"), String(Math.floor(r.date.getTime() / 1000))],
              [t("milliseconds"), String(r.date.getTime())],
            ]}
          />
        ) : null}
        <h2 className="mt-4 text-lg font-semibold">{t("toTimestamp")}</h2>
        <Row>
          <LineInput label={t("date")} type="datetime-local" value={dt} onChange={setDt} testid="ts-date" />
          <Check label={t("asUtc")} checked={utc} onChange={setUtc} testid="ts-asutc" />
        </Row>
        {back ? (
          <Facts
            testid="ts-back"
            rows={[
              [t("seconds"), <span key="s" className="flex items-center gap-2">{Math.floor(back.getTime() / 1000)}<CopyButton text={String(Math.floor(back.getTime() / 1000))} /></span>],
              [t("milliseconds"), String(back.getTime())],
              ["ISO 8601 (UTC)", back.toISOString()],
            ]}
          />
        ) : (
          <Problem text={t("invalidDate")} testid="ts-date-error" />
        )}
      </Stack>
    </ToolPanel>
  );
}

// ---- cron -------------------------------------------------------------------------------------------------------------------

export function CronExplainer() {
  const t = useTranslations("utilities.cron-explainer");
  const locale = useLocale();
  const [expr, setExpr] = useState("*/15 9-17 * * 1-5");
  const [utc, setUtc] = useState(false);
  const parsed = useMemo(() => {
    try {
      return { cron: parseCron(expr) };
    } catch (e) {
      return { error: e instanceof CronError ? (e.field === "count" ? t("errorCount", { count: Number(e.part) }) : t("errorField", { field: t(`fields.${e.field}`), part: e.part })) : t("invalid") };
    }
  }, [expr, t]);
  const monthName = (m: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2024, m - 1, 1));
  const dayName = (d: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2024, 0, 7 + d)); // 2024-01-07 was a Sunday
  const label = (f: CronField, v: number) => (f === "month" ? monthName(v) : f === "dow" ? dayName(v) : f === "minute" || f === "hour" ? String(v).padStart(2, "0") : String(v));
  const describe = (f: CronField, p: ParsedField) => {
    if (p.all) return t(`every.${f}`);
    const list = ranges(p.values)
      .map(([a, b]) => (a === b ? label(f, a) : t("range", { from: label(f, a), to: label(f, b) })))
      .join(locale === "ar" ? "، " : ", ");
    return p.step ? t("step", { n: p.step, unit: t(`units.${f}`), list }) : list;
  };
  const mounted = useMounted();
  const [now] = useState(() => Date.now());
  const runs = mounted && "cron" in parsed && parsed.cron ? nextRuns(parsed.cron, new Date(now), 10, utc) : [];
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short", timeZone: utc ? "UTC" : undefined });
  if (!mounted) return <ToolPanel>{null}</ToolPanel>; // next runs depend on the clock and the time zone
  return (
    <ToolPanel>
      <Stack>
        <LineInput label={t("expression")} value={expr} onChange={setExpr} code testid="cron-input" hint={t("syntax")} />
        <Row>
          {["0 * * * *", "0 9 * * 1-5", "*/5 * * * *", "0 0 1 * *", "@weekly"].map((x) => (
            <button key={x} type="button" className="min-h-11 rounded-full border border-border px-3 font-mono text-sm hover:border-primary" dir="ltr" onClick={() => setExpr(x)}>
              {x}
            </button>
          ))}
        </Row>
        <Problem text={"error" in parsed ? parsed.error : null} testid="cron-error" />
        {"cron" in parsed && parsed.cron ? (
          <Facts testid="cron-fields" code={false} rows={FIELDS.map((f) => [t(`fields.${f}`), describe(f, parsed.cron![f])] as const)} />
        ) : null}
        {"cron" in parsed && parsed.cron && parsed.cron.dom.source[0] !== "*" && parsed.cron.dow.source[0] !== "*" ? <p className="text-sm text-muted">{t("orRule")}</p> : null}
        <Check label={t("utc")} checked={utc} onChange={setUtc} />
        <h2 className="text-lg font-semibold">{t("next")}</h2>
        <ol className="list-decimal ps-6 text-sm" data-testid="cron-next">
          {runs.map((d) => (
            <li key={d.getTime()} data-iso={d.toISOString()}>{fmt.format(d)}</li>
          ))}
        </ol>
        {"cron" in parsed && !runs.length ? <p className="text-sm text-muted">{t("never")}</p> : null}
      </Stack>
    </ToolPanel>
  );
}

// ---- curl -------------------------------------------------------------------------------------------------------------------

export function CurlBuilder() {
  const t = useTranslations("utilities.curl-builder");
  const [spec, setSpec] = useState<CurlSpec>({
    method: "GET",
    url: "https://api.example.com/v1/files",
    headers: "Accept: application/json",
    body: '{"name":"report.pdf"}',
    bodyType: "none",
    auth: { kind: "bearer", token: "YOUR_TOKEN" },
    followRedirects: true,
    includeHeaders: false,
    compressed: false,
    insecure: false,
    timeout: 30,
  });
  const [shell, setShell] = useState<CurlShell>("posix");
  const set = <K extends keyof CurlSpec>(k: K, v: CurlSpec[K]) => setSpec((s) => ({ ...s, [k]: v }));
  const cmd = buildCurl(spec, shell);
  const auth = spec.auth;
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <Choice label={t("method")} value={spec.method} onChange={(v) => set("method", v)} testid="curl-method" options={["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].map((m) => ({ value: m, label: m }))} />
          <LineInput label={t("url")} value={spec.url} onChange={(v) => set("url", v)} code testid="curl-url" className="min-w-72" />
        </Row>
        <TextBox label={t("headers")} value={spec.headers} onChange={(v) => set("headers", v)} rows={3} code testid="curl-headers" hint={t("headersHint")} />
        <Row>
          <Choice label={t("bodyType")} value={spec.bodyType} onChange={(v) => set("bodyType", v)} testid="curl-bodytype" options={(["none", "json", "form", "raw"] as const).map((b) => ({ value: b, label: t(`bodyTypes.${b}`) }))} />
          <Choice
            label={t("auth")}
            value={auth.kind}
            testid="curl-auth"
            onChange={(k) => set("auth", k === "basic" ? { kind: "basic", user: "", password: "" } : k === "bearer" ? { kind: "bearer", token: "" } : { kind: "none" })}
            options={(["none", "basic", "bearer"] as const).map((a) => ({ value: a, label: t(`auths.${a}`) }))}
          />
        </Row>
        {spec.bodyType !== "none" ? <TextBox label={t("body")} value={spec.body} onChange={(v) => set("body", v)} rows={4} code testid="curl-body" hint={spec.bodyType === "form" ? t("formHint") : undefined} /> : null}
        {auth.kind === "basic" ? (
          <Row>
            <LineInput label={t("user")} value={auth.user} onChange={(v) => set("auth", { ...auth, user: v })} code testid="curl-user" />
            <LineInput label={t("password")} value={auth.password} onChange={(v) => set("auth", { ...auth, password: v })} code testid="curl-password" />
          </Row>
        ) : auth.kind === "bearer" ? (
          <LineInput label={t("token")} value={auth.token} onChange={(v) => set("auth", { ...auth, token: v })} code testid="curl-token" />
        ) : null}
        <Row>
          <Check label={t("follow")} checked={spec.followRedirects} onChange={(v) => set("followRedirects", v)} />
          <Check label={t("include")} checked={spec.includeHeaders} onChange={(v) => set("includeHeaders", v)} />
          <Check label={t("compressed")} checked={spec.compressed} onChange={(v) => set("compressed", v)} />
          <Check label={t("insecure")} checked={spec.insecure} onChange={(v) => set("insecure", v)} />
          <NumberInput label={t("timeout")} value={spec.timeout} onChange={(v) => set("timeout", v)} min={0} max={3600} testid="curl-timeout" />
        </Row>
        <Choice label={t("shell")} value={shell} onChange={setShell} testid="curl-shell" options={[{ value: "posix", label: t("posix") }, { value: "powershell", label: "PowerShell" }]} />
        <TextBox label={t("command")} value={cmd} rows={8} code testid="curl-output" />
        <CopyButton text={cmd} />
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

const found = (text: string, q: string) => {
  const hay = normalizeSearch(text);
  return normalizeSearch(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
};

// ---- HTTP status codes ------------------------------------------------------------------------------------------------------

export function HttpStatusCodes() {
  const t = useTranslations("utilities.http-status-codes");
  const [q, setQ] = useState("");
  const list = HTTP_STATUS.filter(([code, phrase]) => found(`${code} ${phrase} ${t(`c${code}`)}`, q));
  return (
    <ToolPanel>
      <Stack>
        <LineInput label={t("search")} value={q} onChange={setQ} testid="http-search" />
        {(["1", "2", "3", "4", "5"] as const).map((cls) => {
          const rows = list.filter(([c]) => statusClass(c) === cls);
          if (!rows.length) return null;
          return (
            <section key={cls}>
              <h2 className="mb-2 text-lg font-semibold">{t(`classes.${cls}`)}</h2>
              <ul className="flex flex-col gap-2">
                {rows.map(([code, phrase]) => (
                  <li key={code} className="rounded-2xl border border-border p-3" data-testid={`http-${code}`}>
                    <p className="font-semibold">
                      <span className="font-mono text-primary" dir="ltr">{code}</span> <span dir="ltr">{phrase}</span>
                    </p>
                    <p className="text-sm text-muted">{t(`c${code}`)}</p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {!list.length ? <p className="text-sm text-muted">{t("none")}</p> : null}
      </Stack>
    </ToolPanel>
  );
}

// ---- CIDR -------------------------------------------------------------------------------------------------------------------

export function CidrCalculator() {
  const t = useTranslations("utilities.cidr-calculator");
  const [src, setSrc] = useState("192.168.10.42/26");
  const r = useMemo(() => {
    try {
      return subnet(src);
    } catch {
      return null;
    }
  }, [src]);
  return (
    <ToolPanel>
      <Stack>
        <LineInput label={t("input")} value={src} onChange={setSrc} code testid="cidr-input" hint={t("hint")} />
        <Problem text={r ? null : t("invalid")} testid="cidr-error" />
        {r ? (
          <Facts
            testid="cidr-result"
            rows={[
              [t("version"), `IPv${r.version} \u00B7 /${r.prefix}`],
              [t("kind"), t(`kinds.${r.kind}`)],
              [t("network"), `${r.network}/${r.prefix}`],
              [r.version === 4 ? t("broadcast") : t("last"), r.last],
              [t("firstHost"), r.firstHost],
              [t("lastHost"), r.lastHost],
              [t("hosts"), groupBig(r.hosts)],
              [t("total"), r.prefix < r.version * 8 - 64 ? `2^${r.version === 4 ? 32 - r.prefix : 128 - r.prefix}` : groupBig(r.total)],
              ...(r.version === 4 ? ([[t("mask"), r.mask], [t("wildcard"), r.wildcard!]] as const) : ([[t("expanded"), r.expanded!]] as const)),
            ]}
          />
        ) : null}
      </Stack>
    </ToolPanel>
  );
}

// ---- user agent -------------------------------------------------------------------------------------------------------------

export function UserAgentParser() {
  const t = useTranslations("utilities.user-agent-parser");
  const [ua, setUa] = useState(() => (typeof navigator === "undefined" ? "" : navigator.userAgent));
  const r = parseUserAgent(ua);
  const mounted = useMounted();
  const dash = "\u2014";
  if (!mounted) return <ToolPanel>{null}</ToolPanel>; // the default is this browser's own user agent
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={t("ua")} value={ua} onChange={setUa} rows={3} code testid="ua-input" />
        <Row>
          <Action testid="ua-mine" onClick={() => setUa(navigator.userAgent)}>
            {t("mine")}
          </Action>
        </Row>
        <Facts
          testid="ua-result"
          rows={[
            [t("browser"), r.browser ? `${r.browser} ${r.browserVersion ?? ""}` : dash],
            [t("engine"), r.engine ?? dash],
            [t("os"), r.os ? `${r.os} ${r.osVersion ?? ""}` : dash],
            [t("device"), t(`devices.${r.device}`)],
            [t("cpu"), r.cpu ?? dash],
            ...(r.bot ? ([[t("bot"), r.bot]] as const) : []),
          ]}
        />
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}
