"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Security pages: passwords, passphrases, strength, hashes/HMAC, TOTP/HOTP, key pairs, text encryption, random picks.
// Everything uses the browser's Web Crypto and random source; nothing is sent anywhere.
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { CopyButton, ToolPanel, saveBlob } from "../ui";
import { AesError, decryptText, encryptText, PBKDF2_ITERATIONS } from "./aes";
import { fromBase32, fromHex, utf8 } from "./codec";
import { digest, encodeDigest, HASHES, hmac, type HashEncoding, type HashName } from "./hash";
import { ed25519Supported, generateKeyPair, type KeyKind, type KeyPairText } from "./keys";
import { Action, Check, Choice, Facts, LineInput, NumberInput, Problem, Row, SecondaryAction, Stack, TextBox } from "./kit";
import { buildOtpAuth, hotp, newSecret, parseOtpAuth, totp, type OtpAlgorithm } from "./otp";
import {
  checkStrength,
  generatePassphrase,
  generatePassword,
  humanDuration,
  passphraseEntropy,
  passwordEntropy,
  wordList,
  type PasswordOptions,
  type SetName,
} from "./password";
import { pickFrom, randomInts, rollDice } from "./random";

function Bits({ bits, t }: { bits: number; t: (k: string, v?: Record<string, string | number>) => string }) {
  const level = bits < 40 ? "weak" : bits < 60 ? "fair" : bits < 80 ? "good" : "strong";
  return (
    <p className="text-sm font-semibold" data-testid="entropy" data-bits={Math.round(bits)}>
      {t("entropy", { bits: Math.round(bits) })} · {t(`levels.${level}`)}
    </p>
  );
}

// ---- password ---------------------------------------------------------------------------------------------------------------

export function PasswordGenerator() {
  const t = useTranslations("utilities.password-generator");
  const [o, setO] = useState<PasswordOptions>({ length: 20, sets: ["lower", "upper", "digits", "symbols"], excludeLookAlikes: true, exclude: "", eachSet: true });
  const [count, setCount] = useState(5);
  const [list, setList] = useState<string[]>([]);
  const ok = o.sets.length > 0;
  const text = list.join("\n");
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <NumberInput label={t("length")} value={o.length} onChange={(v) => setO((x) => ({ ...x, length: v }))} min={4} max={128} testid="pw-length" />
          <NumberInput label={t("count")} value={count} onChange={setCount} min={1} max={50} testid="pw-count" />
        </Row>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {(["lower", "upper", "digits", "symbols"] as SetName[]).map((s) => (
            <Check key={s} label={t(`sets.${s}`)} checked={o.sets.includes(s)} testid={`pw-${s}`} onChange={(v) => setO((x) => ({ ...x, sets: v ? [...x.sets, s] : x.sets.filter((y) => y !== s) }))} />
          ))}
          <Check label={t("lookAlikes")} checked={o.excludeLookAlikes} onChange={(v) => setO((x) => ({ ...x, excludeLookAlikes: v }))} testid="pw-lookalikes" />
          <Check label={t("eachSet")} checked={o.eachSet} onChange={(v) => setO((x) => ({ ...x, eachSet: v }))} />
        </div>
        <LineInput label={t("exclude")} value={o.exclude} onChange={(v) => setO((x) => ({ ...x, exclude: v }))} code testid="pw-exclude" />
        <Bits bits={passwordEntropy(o)} t={t} />
        <Row>
          <Action testid="pw-generate" disabled={!ok} onClick={() => setList(Array.from({ length: count }, () => generatePassword(o)))}>
            {t("generate")}
          </Action>
        </Row>
        <Problem text={ok ? null : t("noSets")} testid="pw-error" />
        <TextBox label={t("passwords")} value={text} rows={Math.min(12, Math.max(4, list.length))} code testid="pw-output" />
        <CopyButton text={text} />
      </Stack>
    </ToolPanel>
  );
}

export function PassphraseGenerator() {
  const t = useTranslations("utilities.passphrase-generator");
  const locale = useLocale();
  const [o, setO] = useState({ words: 6, language: (locale === "ar" ? "ar" : "en") as "en" | "ar", separator: "-", capitalize: true, addNumber: false });
  const [list, setList] = useState<string[]>([]);
  const text = list.join("\n");
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <NumberInput label={t("words")} value={o.words} onChange={(v) => setO((x) => ({ ...x, words: v }))} min={3} max={16} testid="pp-words" />
          <Choice label={t("language")} value={o.language} onChange={(v) => setO((x) => ({ ...x, language: v }))} testid="pp-lang" options={[{ value: "en", label: t("english") }, { value: "ar", label: t("arabic") }]} />
          <Choice label={t("separator")} value={o.separator} onChange={(v) => setO((x) => ({ ...x, separator: v }))} testid="pp-sep" options={[{ value: "-", label: "-" }, { value: " ", label: t("space") }, { value: ".", label: "." }, { value: "_", label: "_" }]} />
          {o.language === "en" ? <Check label={t("capitalize")} checked={o.capitalize} onChange={(v) => setO((x) => ({ ...x, capitalize: v }))} /> : null}
          <Check label={t("number")} checked={o.addNumber} onChange={(v) => setO((x) => ({ ...x, addNumber: v }))} />
        </Row>
        <p className="text-sm text-muted" data-testid="pp-list-size">{t("listSize", { count: wordList(o.language).length, bits: Math.log2(wordList(o.language).length).toFixed(1) })}</p>
        <Bits bits={passphraseEntropy(o)} t={t} />
        <Action testid="pp-generate" onClick={() => setList(Array.from({ length: 5 }, () => generatePassphrase(o)))}>
          {t("generate")}
        </Action>
        <TextBox label={t("passphrases")} value={text} rows={6} testid="pp-output" />
        <CopyButton text={text} />
      </Stack>
    </ToolPanel>
  );
}

export function PasswordStrength() {
  const t = useTranslations("utilities.password-strength");
  const locale = useLocale();
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const s = useMemo(() => checkStrength(pw), [pw]);
  const nf = new Intl.NumberFormat(locale);
  const time = (sec: number) => {
    const [n, u] = humanDuration(sec);
    return u === "instant" ? t("time.instant") : t(`time.${u}`, { count: n, n: nf.format(n) });
  };
  return (
    <ToolPanel>
      <Stack>
        <LineInput label={t("password")} value={pw} onChange={setPw} type={show ? "text" : "password"} code testid="ps-input" />
        <Check label={t("show")} checked={show} onChange={setShow} />
        {pw ? (
          <>
            <div className="h-3 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <div className={`h-full ${s.score < 2 ? "bg-warn" : s.score < 4 ? "bg-primary" : "bg-ok"}`} style={{ width: `${(s.score + 1) * 20}%` }} />
            </div>
            <p className="text-lg font-bold" data-testid="ps-score" data-score={s.score}>
              {t(`scores.${s.score}`)}
            </p>
            <Facts
              code={false}
              testid="ps-facts"
              rows={[
                [t("bits"), String(Math.round(s.bits))],
                [t("offline"), time(s.offlineSeconds)],
                [t("online"), time(s.onlineSeconds)],
              ]}
            />
            {s.findings.length ? (
              <ul className="list-disc ps-6 text-sm" data-testid="ps-findings">
                {s.findings.map((f) => (
                  <li key={f} data-finding={f}>{t(`findings.${f}`)}</li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

// ---- hashes -----------------------------------------------------------------------------------------------------------------

export function HashGenerator() {
  const t = useTranslations("utilities.hash-generator");
  const c = useTranslations("utilities.common");
  const [src, setSrc] = useState("DropFlow");
  const [useHmac, setUseHmac] = useState(false);
  const [key, setKey] = useState("");
  const [keyForm, setKeyForm] = useState<"text" | "hex">("text");
  const [enc, setEnc] = useState<HashEncoding>("hex");
  const [out, setOut] = useState<Partial<Record<HashName, Uint8Array>>>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let keyBytes: Uint8Array | undefined;
    if (useHmac) {
      try {
        keyBytes = keyForm === "hex" ? fromHex(key) : utf8(key);
      } catch {
        keyBytes = undefined;
      }
    }
    const bad = useHmac && !keyBytes;
    const data = utf8(src);
    Promise.all(HASHES.map(async (h) => [h, bad ? new Uint8Array(0) : keyBytes ? await hmac(h, keyBytes, data) : await digest(h, data)] as const)).then((e) => {
      if (!live) return;
      setError(bad ? t("badKey") : null);
      setOut(bad ? {} : Object.fromEntries(e));
    });
    return () => {
      live = false;
    };
  }, [src, useHmac, key, keyForm, t]);
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={5} testid="hash-input" />
        <Row>
          <Check label={t("hmac")} checked={useHmac} onChange={setUseHmac} testid="hash-hmac" />
          <Choice label={t("encoding")} value={enc} onChange={setEnc} testid="hash-enc" options={[{ value: "hex", label: "hex" }, { value: "HEX", label: "HEX" }, { value: "base64", label: "Base64" }]} />
        </Row>
        {useHmac ? (
          <Row>
            <LineInput label={t("key")} value={key} onChange={setKey} code testid="hash-key" />
            <Choice label={t("keyForm")} value={keyForm} onChange={setKeyForm} testid="hash-keyform" options={[{ value: "text", label: t("keyText") }, { value: "hex", label: "hex" }]} />
          </Row>
        ) : null}
        <Problem text={error} testid="hash-error" />
        <ul className="flex flex-col gap-2" data-testid="hash-list">
          {HASHES.map((h) => {
            const v = out[h] ? encodeDigest(out[h]!, enc) : "";
            return (
              <li key={h} className="rounded-2xl border border-border p-3" data-hash={h}>
                <p className="text-xs font-semibold text-muted">{useHmac ? `HMAC-${h}` : h}{h === "MD5" || h === "SHA-1" ? ` · ${t("weak")}` : ""}</p>
                <p className="break-all font-mono text-sm" dir="ltr" data-testid={`hash-${h}`}>{v}</p>
                <CopyButton text={v} />
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

// ---- TOTP -------------------------------------------------------------------------------------------------------------------

export function TotpGenerator() {
  const t = useTranslations("utilities.totp-generator");
  const [secret, setSecret] = useState("JBSWY3DPEHPK3PXP");
  const [type, setType] = useState<"totp" | "hotp">("totp");
  const [alg, setAlg] = useState<OtpAlgorithm>("SHA-1");
  const [digits, setDigits] = useState(6);
  const [period, setPeriod] = useState(30);
  const [counter, setCounter] = useState(0);
  const [label, setLabel] = useState("me@example.com");
  const [issuer, setIssuer] = useState("DropFlow");
  const [uri, setUri] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [codes, setCodes] = useState<{ prev: string; cur: string; next: string } | null>(null);
  const key = useMemo(() => {
    try {
      const k = fromBase32(secret);
      return k.length ? k : null;
    } catch {
      return null;
    }
  }, [secret]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const step = type === "totp" ? Math.floor(now / 1000 / period) : counter;
  useEffect(() => {
    let live = true;
    if (!key) return;
    const at = (n: number) => (type === "totp" ? totp(key, n * period, { digits, period, algorithm: alg }) : hotp(key, n, digits, alg));
    Promise.all([at(step - 1), at(step), at(step + 1)]).then(([prev, cur, next]) => live && setCodes({ prev, cur, next }));
    return () => {
      live = false;
    };
  }, [key, step, type, digits, period, alg]);
  const left = period - (Math.floor(now / 1000) % period);
  const link = key ? buildOtpAuth({ type, secret, label, issuer, algorithm: alg, digits, period, counter }) : "";
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <LineInput label={t("secret")} value={secret} onChange={setSecret} code testid="totp-secret" hint={t("secretHint")} />
          <SecondaryAction testid="totp-new" onClick={() => setSecret(newSecret())}>
            {t("newSecret")}
          </SecondaryAction>
        </Row>
        <Problem text={key ? null : t("badSecret")} testid="totp-error" />
        <Row>
          <Choice label={t("type")} value={type} onChange={setType} testid="totp-type" options={[{ value: "totp", label: t("totp") }, { value: "hotp", label: t("hotp") }]} />
          <Choice label={t("algorithm")} value={alg} onChange={setAlg} testid="totp-alg" options={(["SHA-1", "SHA-256", "SHA-512"] as const).map((a) => ({ value: a, label: a }))} />
          <Choice label={t("digits")} value={String(digits)} onChange={(v) => setDigits(Number(v))} testid="totp-digits" options={["6", "7", "8"].map((d) => ({ value: d, label: d }))} />
          {type === "totp" ? (
            <NumberInput label={t("period")} value={period} onChange={setPeriod} min={10} max={300} testid="totp-period" />
          ) : (
            <NumberInput label={t("counter")} value={counter} onChange={setCounter} min={0} max={2 ** 31} testid="totp-counter" />
          )}
        </Row>
        {key && codes ? (
          <div className="rounded-2xl bg-surface-2 p-4 text-center">
            <p className="font-mono text-4xl font-bold tracking-widest" dir="ltr" data-testid="totp-code">{codes.cur}</p>
            {type === "totp" ? <p className="text-sm text-muted" data-testid="totp-left">{t("left", { seconds: left })}</p> : null}
            <p className="mt-1 text-xs text-muted" dir="ltr">
              {t("prev")}: {codes.prev} · {t("next")}: {codes.next}
            </p>
            <div className="mt-2 flex justify-center">
              <CopyButton text={codes.cur} />
            </div>
          </div>
        ) : null}
        <h2 className="text-lg font-semibold">{t("link")}</h2>
        <Row>
          <LineInput label={t("label")} value={label} onChange={setLabel} testid="totp-label" />
          <LineInput label={t("issuer")} value={issuer} onChange={setIssuer} testid="totp-issuer" />
        </Row>
        <TextBox label="otpauth://" value={link} rows={2} code testid="totp-uri" />
        <CopyButton text={link} />
        <Row>
          <LineInput label={t("readLink")} value={uri} onChange={setUri} code testid="totp-read" />
          <SecondaryAction
            testid="totp-read-apply"
            disabled={!uri}
            onClick={() => {
              try {
                const o = parseOtpAuth(uri);
                setSecret(o.secret);
                setType(o.type);
                setAlg(o.algorithm);
                setDigits(o.digits);
                setPeriod(o.period);
                setCounter(o.counter);
                setLabel(o.label);
                setIssuer(o.issuer);
              } catch {
                setUri("");
              }
            }}
          >
            {t("apply")}
          </SecondaryAction>
        </Row>
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

// ---- key pairs --------------------------------------------------------------------------------------------------------------

export function KeyPairGenerator() {
  const t = useTranslations("utilities.key-pair-generator");
  const [kind, setKind] = useState<KeyKind>("ed25519");
  const [comment, setComment] = useState("");
  const [edOk, setEdOk] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [keys, setKeys] = useState<KeyPairText | null>(null);
  useEffect(() => {
    let live = true;
    ed25519Supported().then((ok) => {
      if (!live) return;
      setEdOk(ok);
      if (!ok) setKind((k) => (k === "ed25519" ? "rsa-3072" : k));
    });
    return () => {
      live = false;
    };
  }, []);
  const files: [string, string, string][] = keys
    ? [
        ["sshPublic", keys.sshPublic, kind === "ed25519" ? "id_ed25519.pub" : "id_rsa.pub"],
        ["sshPrivate", keys.sshPrivate, kind === "ed25519" ? "id_ed25519" : "id_rsa"],
        ["publicPem", keys.publicPem, "public.pem"],
        ["privatePem", keys.privatePem, "private.pem"],
      ]
    : [];
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <Choice
            label={t("type")}
            value={kind}
            onChange={setKind}
            testid="keys-type"
            options={[
              ...(edOk !== false ? [{ value: "ed25519" as KeyKind, label: "Ed25519" }] : []),
              { value: "rsa-2048", label: "RSA 2048" },
              { value: "rsa-3072", label: "RSA 3072" },
              { value: "rsa-4096", label: "RSA 4096" },
            ]}
          />
          <LineInput label={t("comment")} value={comment} onChange={setComment} code testid="keys-comment" />
          <Action
            testid="keys-generate"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                setKeys(await generateKeyPair(kind, comment.trim()));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? t("working") : t("generate")}
          </Action>
        </Row>
        {edOk === false ? <p className="text-sm text-muted" data-testid="keys-no-ed25519">{t("noEd25519")}</p> : null}
        {keys ? (
          <>
            <Facts testid="keys-fingerprint" rows={[[t("fingerprint"), keys.fingerprint]]} />
            {files.map(([id, text, file]) => (
              <div key={id} className="flex flex-col gap-1">
                <TextBox label={t(`files.${id}`)} value={text} rows={id.startsWith("private") || id === "sshPrivate" ? 6 : 3} code testid={`keys-${id}`} />
                <Row>
                  <CopyButton text={text} />
                  <SecondaryAction testid={`keys-save-${id}`} onClick={() => saveBlob(new Blob([text], { type: "text/plain" }), file)}>
                    {t("save", { file })}
                  </SecondaryAction>
                </Row>
              </div>
            ))}
          </>
        ) : null}
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

// ---- text encryption --------------------------------------------------------------------------------------------------------

export function TextEncryption() {
  const t = useTranslations("utilities.text-encryption");
  const [mode, setMode] = useState<"encrypt" | "decrypt">("encrypt");
  const [src, setSrc] = useState("");
  const [pw, setPw] = useState("");
  const [out, setOut] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <ToolPanel>
      <Stack>
        <Choice label={t("mode")} value={mode} onChange={(m) => (setMode(m), setOut(""), setError(null))} testid="aes-mode" options={[{ value: "encrypt", label: t("encrypt") }, { value: "decrypt", label: t("decrypt") }]} />
        <TextBox label={mode === "encrypt" ? t("plain") : t("cipher")} value={src} onChange={setSrc} rows={6} code={mode === "decrypt"} testid="aes-input" />
        <LineInput label={t("password")} value={pw} onChange={setPw} type="password" testid="aes-password" />
        <Action
          testid="aes-run"
          disabled={busy || !pw || !src}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              setOut(mode === "encrypt" ? await encryptText(src, pw) : await decryptText(src, pw));
            } catch (e) {
              setOut("");
              setError(e instanceof AesError && e.message === "format" ? t("badFormat") : t("badPassword"));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? t("working") : mode === "encrypt" ? t("encrypt") : t("decrypt")}
        </Action>
        <Problem text={error} testid="aes-error" />
        <TextBox label={mode === "encrypt" ? t("cipher") : t("plain")} value={out} rows={6} code={mode === "encrypt"} testid="aes-output" />
        <CopyButton text={out} />
        <p className="text-xs text-muted">{t("format", { iterations: PBKDF2_ITERATIONS })}</p>
      </Stack>
    </ToolPanel>
  );
}

// ---- random -----------------------------------------------------------------------------------------------------------------

export function RandomPicker() {
  const t = useTranslations("utilities.random-picker");
  const [mode, setMode] = useState<"number" | "list" | "dice" | "coin">("number");
  const [min, setMin] = useState(1);
  const [max, setMax] = useState(100);
  const [count, setCount] = useState(1);
  const [unique, setUnique] = useState(true);
  const [items, setItems] = useState("سامي\nLina\nOmar\nمريم\nKarim");
  const [dice, setDice] = useState("2d6");
  const [result, setResult] = useState("");
  const [error, setError] = useState<string | null>(null);
  const go = () => {
    setError(null);
    try {
      if (mode === "number") setResult(randomInts(Math.min(min, max), Math.max(min, max), count, unique).join(", "));
      else if (mode === "list") {
        const list = items.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        setResult(pickFrom(list, count, !unique).join("\n"));
      } else if (mode === "dice") {
        const r = rollDice(dice);
        setResult(`${r.notation}: ${r.rolls.join(" + ")}${r.modifier ? ` ${r.modifier > 0 ? "+" : "−"} ${Math.abs(r.modifier)}` : ""} = ${r.total}`);
      } else setResult(t(pickFrom(["heads", "tails"], 1, false)[0]));
    } catch (e) {
      setResult("");
      setError(t(`errors.${e instanceof Error ? e.message : "range"}`));
    }
  };
  return (
    <ToolPanel>
      <Stack>
        <Choice label={t("mode")} value={mode} onChange={(m) => (setMode(m), setResult(""))} testid="rnd-mode" options={(["number", "list", "dice", "coin"] as const).map((m) => ({ value: m, label: t(`modes.${m}`) }))} />
        {mode === "number" ? (
          <Row>
            <NumberInput label={t("min")} value={min} onChange={setMin} min={-1e9} max={1e9} testid="rnd-min" />
            <NumberInput label={t("max")} value={max} onChange={setMax} min={-1e9} max={1e9} testid="rnd-max" />
            <NumberInput label={t("count")} value={count} onChange={setCount} min={1} max={1000} testid="rnd-count" />
            <Check label={t("unique")} checked={unique} onChange={setUnique} />
          </Row>
        ) : mode === "list" ? (
          <>
            <TextBox label={t("items")} value={items} onChange={setItems} rows={6} testid="rnd-items" />
            <Row>
              <NumberInput label={t("count")} value={count} onChange={setCount} min={1} max={1000} testid="rnd-count" />
              <Check label={t("unique")} checked={unique} onChange={setUnique} />
            </Row>
          </>
        ) : mode === "dice" ? (
          <LineInput label={t("dice")} value={dice} onChange={setDice} code testid="rnd-dice" hint={t("diceHint")} />
        ) : null}
        <Action testid="rnd-go" onClick={go}>
          {t("go")}
        </Action>
        <Problem text={error} testid="rnd-error" />
        <output className="block min-h-12 whitespace-pre-wrap rounded-2xl bg-surface-2 p-4 text-2xl font-bold" dir="auto" data-testid="rnd-result" aria-live="polite">
          {result}
        </output>
        <CopyButton text={result} />
      </Stack>
    </ToolPanel>
  );
}
