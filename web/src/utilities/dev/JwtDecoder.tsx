"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// JWT decoder: header and payload, time claims as dates, optional HMAC check with a secret typed here.
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import { toHex } from "./codec";
import { decodeJwt, jwtStatus, timeClaims, verifyHmac } from "./jwt";
import { Facts, LineInput, Problem, Stack, TextBox, useMounted } from "./kit";
import { relativeTime } from "./time";

const SAMPLE = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

export default function JwtDecoder() {
  const t = useTranslations("utilities.jwt-decoder");
  const locale = useLocale();
  const [token, setToken] = useState(SAMPLE);
  const [secret, setSecret] = useState("");
  const [verified, setVerified] = useState<boolean | null | "idle">("idle");
  const parsed = useMemo(() => {
    try {
      return { parts: decodeJwt(token) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "parts" };
    }
  }, [token]);
  const parts = "parts" in parsed ? parsed.parts! : null;
  useEffect(() => {
    let live = true;
    if (!parts || !secret) {
      Promise.resolve().then(() => live && setVerified("idle"));
    } else verifyHmac(parts, secret).then((v) => live && setVerified(v));
    return () => {
      live = false;
    };
  }, [parts, secret]);
  const [now] = useState(() => Date.now());
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "long" });
  const mounted = useMounted(); // expiry and dates depend on the clock and the time zone
  const header = parts ? JSON.stringify(parts.header, null, 2) : "";
  const payload = parts ? JSON.stringify(parts.payload, null, 2) : "";
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={t("token")} value={token} onChange={setToken} rows={5} code testid="jwt-input" />
        <Problem text={"error" in parsed ? t(`errors.${parsed.error}`) : null} testid="jwt-error" />
        {parts && mounted ? (
          <>
            <p className="text-sm font-semibold" data-testid="jwt-status">
              {t(`status.${jwtStatus(parts.payload, now)}`)} · {t("alg", { alg: String(parts.header.alg ?? "?") })}
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              <TextBox label={t("header")} value={header} rows={6} code testid="jwt-header" />
              <TextBox label={t("payload")} value={payload} rows={6} code testid="jwt-payload" />
            </div>
            <Facts
              testid="jwt-claims"
              code={false}
              rows={timeClaims(parts.payload).map((c) => [t(`claims.${c.claim}`), `${fmt.format(c.date)} (${relativeTime(c.date, locale, now)})`] as const)}
            />
            <Facts testid="jwt-signature" rows={[[t("signature"), `${toHex(parts.signature).slice(0, 64)}${parts.signature.length > 32 ? "\u2026" : ""} (${parts.signature.length} B)`]]} />
            <LineInput label={t("secret")} value={secret} onChange={setSecret} code type="password" testid="jwt-secret" hint={t("secretHint")} />
            {verified !== "idle" ? (
              <p className="text-sm font-semibold" data-testid="jwt-verified">
                {verified === null ? t("verifyUnsupported") : verified ? t("verifyOk") : t("verifyBad")}
              </p>
            ) : null}
            <CopyButton text={payload} label={t("copyPayload")} />
          </>
        ) : null}
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}
