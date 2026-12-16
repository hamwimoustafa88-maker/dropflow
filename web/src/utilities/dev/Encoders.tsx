"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Encoder pages: Base64, URL encoding, URL parser, HTML entities, hex/binary/text and number bases.
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CopyButton, ToolPanel } from "../ui";
import {
  decodeEntities,
  encodeEntities,
  fromBase64,
  fromBinary,
  fromDecimalBytes,
  fromHex,
  fromUtf8,
  toBase64,
  toBinary,
  toDecimalBytes,
  toHex,
  urlDecode,
  urlEncode,
  utf8,
  type EntityMode,
  type UrlMode,
} from "./codec";
import { Check, Choice, Facts, LineInput, Problem, Row, Stack, TextBox } from "./kit";
import { COMMON_BASES, formatBig, groupDigits, parseBig } from "./numbase";

type Dir = "encode" | "decode";

function DirChoice({ value, onChange, t }: { value: Dir; onChange: (d: Dir) => void; t: (k: string) => string }) {
  return <Choice label={t("direction")} value={value} onChange={onChange} testid="enc-dir" options={[{ value: "encode", label: t("encode") }, { value: "decode", label: t("decode") }]} />;
}

function Output({ text, testid }: { text: string; testid: string }) {
  const c = useTranslations("utilities.common");
  return (
    <>
      <TextBox label={c("output")} value={text} rows={6} code testid={testid} />
      <CopyButton text={text} />
    </>
  );
}

export function Base64Tool() {
  const t = useTranslations("utilities.base64");
  const c = useTranslations("utilities.common");
  const [dir, setDir] = useState<Dir>("encode");
  const [url, setUrl] = useState(false);
  const [src, setSrc] = useState("DropFlow — مرحبا 👋");
  const r = useMemo(() => {
    if (dir === "encode") return { text: toBase64(utf8(src), url) };
    try {
      const bytes = fromBase64(src);
      try {
        return { text: fromUtf8(bytes) };
      } catch {
        return { text: toHex(bytes, " "), note: t("binary", { bytes: bytes.length }) };
      }
    } catch {
      return { error: t("invalid") };
    }
  }, [dir, url, src, t]);
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <DirChoice value={dir} onChange={setDir} t={t} />
          {dir === "encode" ? <Check label={t("urlSafe")} checked={url} onChange={setUrl} testid="b64-url" /> : null}
        </Row>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={6} code={dir === "decode"} testid="b64-input" />
        <Problem text={r.error} testid="b64-error" />
        {r.note ? <p className="text-sm text-muted">{r.note}</p> : null}
        <Output text={r.text ?? ""} testid="b64-output" />
      </Stack>
    </ToolPanel>
  );
}

export function UrlEncoder() {
  const t = useTranslations("utilities.url-encoder");
  const c = useTranslations("utilities.common");
  const [dir, setDir] = useState<Dir>("encode");
  const [mode, setMode] = useState<UrlMode>("component");
  const [src, setSrc] = useState("بيروت & dubai/2026?q=a b");
  const r = useMemo(() => {
    try {
      return { text: dir === "encode" ? urlEncode(src, mode) : urlDecode(src, mode) };
    } catch {
      return { error: t("invalid") };
    }
  }, [dir, mode, src, t]);
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <DirChoice value={dir} onChange={setDir} t={t} />
          <Choice label={t("mode")} value={mode} onChange={setMode} testid="url-mode" options={(["component", "uri", "form"] as const).map((m) => ({ value: m, label: t(`modes.${m}`) }))} />
        </Row>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={5} code testid="url-input" />
        <Problem text={r.error} testid="url-error" />
        <Output text={r.text ?? ""} testid="url-output" />
      </Stack>
    </ToolPanel>
  );
}

export function UrlParser() {
  const t = useTranslations("utilities.url-parser");
  const [src, setSrc] = useState("https://user@dropflow.scouthub.dev:8443/ar/tools/base64?q=%D9%85%D9%84%D9%81&lang=ar&lang=en#top");
  const u = useMemo(() => {
    try {
      return new URL(src.trim());
    } catch {
      return null;
    }
  }, [src]);
  const params = u ? [...u.searchParams] : [];
  return (
    <ToolPanel>
      <Stack>
        <LineInput label={t("url")} value={src} onChange={setSrc} code testid="urlp-input" />
        <Problem text={u ? null : t("invalid")} testid="urlp-error" />
        {u ? (
          <>
            <Facts
              testid="urlp-parts"
              rows={[
                [t("protocol"), u.protocol],
                [t("username"), u.username || "\u2014"],
                [t("host"), u.hostname],
                [t("port"), u.port || t("defaultPort")],
                [t("path"), decodeURIComponent(u.pathname)],
                [t("query"), u.search || "\u2014"],
                [t("hash"), u.hash || "\u2014"],
                [t("origin"), u.origin],
              ]}
            />
            <h2 className="text-sm font-semibold">{t("params", { count: params.length })}</h2>
            <table className="w-full text-sm" data-testid="urlp-params">
              <tbody className="font-mono" dir="ltr">
                {params.map(([k, v], i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="p-1 font-semibold">{k}</td>
                    <td className="p-1 break-all" dir="auto">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <CopyButton text={JSON.stringify(Object.fromEntries(params), null, 2)} label={t("copyJson")} />
          </>
        ) : null}
      </Stack>
    </ToolPanel>
  );
}

export function HtmlEntities() {
  const t = useTranslations("utilities.html-entities");
  const c = useTranslations("utilities.common");
  const [dir, setDir] = useState<Dir>("encode");
  const [mode, setMode] = useState<EntityMode>("minimal");
  const [src, setSrc] = useState('<p class="x">Café & «مرحبا» © 2026</p>');
  const out = dir === "encode" ? encodeEntities(src, mode) : decodeEntities(src);
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <DirChoice value={dir} onChange={setDir} t={t} />
          {dir === "encode" ? (
            <Choice label={t("mode")} value={mode} onChange={setMode} testid="ent-mode" options={(["minimal", "named", "nonAscii"] as const).map((m) => ({ value: m, label: t(`modes.${m}`) }))} />
          ) : null}
        </Row>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={5} code testid="ent-input" />
        <Output text={out} testid="ent-output" />
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

type ByteForm = "text" | "hex" | "binary" | "decimal" | "base64";

export function HexBinary() {
  const t = useTranslations("utilities.hex-binary");
  const [from, setFrom] = useState<ByteForm>("text");
  const [src, setSrc] = useState("Hi مرحبا");
  const r = useMemo(() => {
    try {
      const bytes = from === "text" ? utf8(src) : from === "hex" ? fromHex(src) : from === "binary" ? fromBinary(src) : from === "decimal" ? fromDecimalBytes(src) : fromBase64(src);
      let text: string;
      try {
        text = fromUtf8(bytes);
      } catch {
        text = t("notText");
      }
      return { bytes, text };
    } catch {
      return { error: t("invalid") };
    }
  }, [from, src, t]);
  const forms: [string, string, string][] = r.bytes
    ? [
        ["text", t("forms.text"), r.text!],
        ["hex", t("forms.hex"), toHex(r.bytes, " ")],
        ["binary", t("forms.binary"), toBinary(r.bytes)],
        ["decimal", t("forms.decimal"), toDecimalBytes(r.bytes)],
        ["base64", t("forms.base64"), toBase64(r.bytes)],
      ]
    : [];
  return (
    <ToolPanel>
      <Stack>
        <Choice label={t("from")} value={from} onChange={setFrom} testid="hex-from" options={(["text", "hex", "binary", "decimal", "base64"] as const).map((f) => ({ value: f, label: t(`forms.${f}`) }))} />
        <TextBox label={t("input")} value={src} onChange={setSrc} rows={4} code={from !== "text"} testid="hex-input" />
        <Problem text={r.error} testid="hex-error" />
        {r.bytes ? <p className="text-sm text-muted">{t("bytes", { count: r.bytes.length })}</p> : null}
        {forms
          .filter(([id]) => id !== from)
          .map(([id, label, value]) => (
            <div key={id} className="flex flex-col gap-1">
              <TextBox label={label} value={value} rows={2} code={id !== "text"} testid={`hex-out-${id}`} />
              <CopyButton text={value} />
            </div>
          ))}
      </Stack>
    </ToolPanel>
  );
}

export function NumberBase() {
  const t = useTranslations("utilities.number-base");
  const [base, setBase] = useState(10);
  const [src, setSrc] = useState("2026");
  const [custom, setCustom] = useState(7);
  const [upper, setUpper] = useState(true);
  const r = useMemo(() => {
    if (!src.trim()) return {};
    try {
      return { n: parseBig(src, base) };
    } catch (e) {
      const d = /digit:(.)/.exec(e instanceof Error ? e.message : "")?.[1];
      return { error: d ? t("badDigit", { digit: d, base }) : t("invalid") };
    }
  }, [src, base, t]);
  const name = (b: number) => ((COMMON_BASES as readonly number[]).includes(b) ? t(`names.${b}`) : t("baseN", { base: b }));
  const bases = [...COMMON_BASES, custom].filter((b, i, a) => a.indexOf(b) === i);
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <LineInput label={t("number")} value={src} onChange={setSrc} code testid="nb-input" />
          <Choice
            label={t("base")}
            value={String(base)}
            onChange={(v) => setBase(Number(v))}
            testid="nb-base"
            options={Array.from({ length: 35 }, (_, i) => i + 2).map((b) => ({ value: String(b), label: name(b) }))}
          />
        </Row>
        <Problem text={r.error} testid="nb-error" />
        <Row>
          <Choice label={t("extra")} value={String(custom)} onChange={(v) => setCustom(Number(v))} testid="nb-custom" options={Array.from({ length: 35 }, (_, i) => i + 2).map((b) => ({ value: String(b), label: String(b) }))} />
          <Check label={t("upper")} checked={upper} onChange={setUpper} />
        </Row>
        {r.n !== undefined ? (
          <Facts
            testid="nb-results"
            rows={bases.map((b) => {
              const s = formatBig(r.n!, b, upper);
              return [name(b), <span key={b} className="flex flex-wrap items-center gap-2" data-base={b}>{b === 2 || b === 16 ? groupDigits(s, 4) : b === 10 ? groupDigits(s, 3) : s}<CopyButton text={s} /></span>] as const;
            })}
          />
        ) : null}
      </Stack>
    </ToolPanel>
  );
}
