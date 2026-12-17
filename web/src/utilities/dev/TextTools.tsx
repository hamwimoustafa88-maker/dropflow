"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Text pages (Arabic-aware): counter, case, cleaner, duplicates, sort, reverse, find & replace, extractor, PII redaction,
// lorem ipsum, slugs, Unicode inspector, digit sets and "fancy" letters.
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CopyButton, ToolPanel, saveBlob } from "../ui";
import { extract, PII_KINDS, redact, type ExtractKind, type PiiKind, type RedactStyle } from "./extract";
import { Action, Check, Choice, Facts, LineInput, NumberInput, Problem, Row, SecondaryAction, Stack, TextBox } from "./kit";
import { lorem, type LoremUnit } from "./lorem";
import { escapeRegex } from "./regex-run";
import {
  cleanText,
  convertCase,
  convertDigits,
  dedupeLines,
  FANCY_STYLES,
  fancyText,
  reverseText,
  slugify,
  sortLines,
  textStats,
  topWords,
  type CaseStyle,
  type CleanOptions,
  type DigitSet,
  type ReverseMode,
  type SortMode,
} from "./text-tools";
import { inspect } from "./unicode-info";
import { useRegex } from "./useRegex";

/** Input, output, copy and download: the frame most text pages share. */
function InOut(props: { input: string; setInput: (s: string) => void; output: string; prefix: string; children?: React.ReactNode; note?: string | null }) {
  const c = useTranslations("utilities.common");
  const { input, setInput, output, prefix, children, note } = props;
  return (
    <ToolPanel>
      <div className="flex flex-col gap-4">
        <TextBox label={c("input")} value={input} onChange={setInput} rows={8} testid={`${prefix}-input`} />
        {children}
        {note ? <p className="text-sm font-semibold" data-testid={`${prefix}-note`} aria-live="polite">{note}</p> : null}
        <TextBox label={c("output")} value={output} rows={8} testid={`${prefix}-output`} />
        <Row>
          <CopyButton text={output} />
          <SecondaryAction testid={`${prefix}-download`} disabled={!output} onClick={() => saveBlob(new Blob([output], { type: "text/plain;charset=utf-8" }), "text.txt")}>
            {c("download")}
          </SecondaryAction>
        </Row>
      </div>
    </ToolPanel>
  );
}

// ---- counter ----------------------------------------------------------------------------------------------------------------

export function WordCounter() {
  const t = useTranslations("utilities.word-counter");
  const c = useTranslations("utilities.common");
  const locale = useLocale();
  const [src, setSrc] = useState("DropFlow converts files on your own device. لا ي\u064Fرفع أي ملف إلى الإنترنت، وكل شيء يحدث على جهازك.");
  const s = useMemo(() => textStats(src, locale), [src, locale]);
  const top = useMemo(() => topWords(src, 8, 3, locale), [src, locale]);
  const nf = new Intl.NumberFormat(locale);
  const minutes = (m: number) => (m < 1 ? t("lessThanMinute") : t("minutes", { count: Math.round(m) }));
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={c("input")} value={src} onChange={setSrc} rows={10} testid="wc-input" />
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="wc-stats">
          {(
            [
              ["words", s.words],
              ["characters", s.characters],
              ["charactersNoSpaces", s.charactersNoSpaces],
              ["sentences", s.sentences],
              ["paragraphs", s.paragraphs],
              ["lines", s.lines],
              ["arabicWords", s.arabicWords],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-surface-2 p-3" data-stat={k}>
              <dt className="text-xs text-muted">{t(k)}</dt>
              <dd className="text-2xl font-bold">{nf.format(v)}</dd>
            </div>
          ))}
        </dl>
        <Facts code={false} testid="wc-time" rows={[[t("reading"), minutes(s.readingMinutes)], [t("speaking"), minutes(s.speakingMinutes)]]} />
        {top.length ? (
          <p className="text-sm" dir="auto">
            <span className="font-semibold">{t("top")}: </span>
            {top.map(([w, n]) => `${w} (${n})`).join(locale === "ar" ? "، " : ", ")}
          </p>
        ) : null}
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

// ---- case -------------------------------------------------------------------------------------------------------------------

const CASES: CaseStyle[] = ["upper", "lower", "title", "sentence", "camel", "pascal", "snake", "kebab", "constant", "dot", "alternating"];

export function CaseConverter() {
  const t = useTranslations("utilities.case-converter");
  const locale = useLocale();
  const [src, setSrc] = useState("convert THIS text to another case");
  const [style, setStyle] = useState<CaseStyle>("title");
  const [lang, setLang] = useState("en");
  return (
    <InOut input={src} setInput={setSrc} output={convertCase(src, style, lang)} prefix="case">
      <Row>
        <Choice label={t("style")} value={style} onChange={setStyle} testid="case-style" options={CASES.map((c) => ({ value: c, label: t(`styles.${c}`) }))} />
        <Choice label={t("rules")} value={lang} onChange={setLang} testid="case-lang" options={[{ value: "en", label: t("rulesDefault") }, { value: "tr", label: t("rulesTurkish") }, { value: locale, label: t("rulesPage") }].filter((o, i, a) => a.findIndex((x) => x.value === o.value) === i)} />
      </Row>
    </InOut>
  );
}

// ---- cleaner ----------------------------------------------------------------------------------------------------------------

const CLEAN_KEYS: (keyof CleanOptions)[] = ["trimLines", "collapseSpaces", "collapseEmptyLines", "removeEmptyLines", "smartQuotes", "invisible", "keepZwnj", "nbsp", "tabs", "tatweel", "diacritics", "lineBreaks"];

export function TextCleaner() {
  const t = useTranslations("utilities.text-cleaner");
  const [src, setSrc] = useState("  م\u064Eر\u0652ح\u064Eـــب\u064Bا   ب\u0650ك\u064Fم\u200B  “DropFlow”\n\n\n\nsecond   line\u00A0here  ");
  const [o, setO] = useState<CleanOptions>({ trimLines: true, collapseSpaces: true, collapseEmptyLines: true, removeEmptyLines: false, smartQuotes: true, invisible: true, keepZwnj: true, nbsp: true, tabs: true, tatweel: true, diacritics: false, lineBreaks: false });
  const r = cleanText(src, o);
  return (
    <InOut input={src} setInput={setSrc} output={r.text} prefix="clean" note={t("removed", { count: r.removed })}>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {CLEAN_KEYS.map((k) => (
          <Check key={k} label={t(`options.${k}`)} checked={o[k]} onChange={(v) => setO((x) => ({ ...x, [k]: v }))} testid={`clean-${k}`} />
        ))}
      </div>
    </InOut>
  );
}

// ---- lines ------------------------------------------------------------------------------------------------------------------

export function RemoveDuplicateLines() {
  const t = useTranslations("utilities.remove-duplicate-lines");
  const locale = useLocale();
  const [src, setSrc] = useState("apple\nبرتقال\nApple\napple \nبرتقال\nbanana");
  const [o, setO] = useState({ ignoreCase: true, trim: true, keepEmpty: false });
  const r = dedupeLines(src, o, locale);
  return (
    <InOut input={src} setInput={setSrc} output={r.text} prefix="dedupe" note={t("removed", { count: r.removed })}>
      <Row>
        {(["ignoreCase", "trim", "keepEmpty"] as const).map((k) => (
          <Check key={k} label={t(k)} checked={o[k]} onChange={(v) => setO((x) => ({ ...x, [k]: v }))} testid={`dedupe-${k}`} />
        ))}
      </Row>
    </InOut>
  );
}

export function SortLines() {
  const t = useTranslations("utilities.sort-lines");
  const locale = useLocale();
  const [src, setSrc] = useState("ياسر\nأحمد\nfile10\nباسم\nfile2\nZed\nalpha");
  const [mode, setMode] = useState<SortMode>("az");
  const [lang, setLang] = useState(locale);
  const [o, setO] = useState({ numeric: true, ignoreCase: true, removeEmpty: true });
  const [seed, setSeed] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- seed re-runs the shuffle on demand
  const out = useMemo(() => sortLines(src, mode, { locale: lang, ...o }), [src, mode, lang, o, seed]);
  return (
    <InOut input={src} setInput={setSrc} output={out} prefix="sort">
      <Row>
        <Choice label={t("mode")} value={mode} onChange={setMode} testid="sort-mode" options={(["az", "za", "length", "lengthDesc", "reverse", "shuffle"] as const).map((m) => ({ value: m, label: t(`modes.${m}`) }))} />
        <Choice label={t("language")} value={lang} onChange={setLang} testid="sort-lang" options={[{ value: "ar", label: t("arabic") }, { value: "en", label: t("english") }]} />
        {(["numeric", "ignoreCase", "removeEmpty"] as const).map((k) => (
          <Check key={k} label={t(k)} checked={o[k]} onChange={(v) => setO((x) => ({ ...x, [k]: v }))} />
        ))}
        {mode === "shuffle" ? (
          <Action testid="sort-shuffle" onClick={() => setSeed((s) => s + 1)}>
            {t("again")}
          </Action>
        ) : null}
      </Row>
    </InOut>
  );
}

export function ReverseText() {
  const t = useTranslations("utilities.reverse-text");
  const locale = useLocale();
  const [src, setSrc] = useState("DropFlow مرحبا\nsecond line");
  const [mode, setMode] = useState<ReverseMode>("characters");
  return (
    <InOut input={src} setInput={setSrc} output={reverseText(src, mode, locale)} prefix="reverse">
      <Choice label={t("mode")} value={mode} onChange={setMode} testid="reverse-mode" options={(["characters", "words", "lines", "eachLine"] as const).map((m) => ({ value: m, label: t(`modes.${m}`) }))} />
    </InOut>
  );
}

// ---- find & replace ---------------------------------------------------------------------------------------------------------

export function FindReplace() {
  const t = useTranslations("utilities.find-replace");
  const [src, setSrc] = useState("Color colour COLOR — اللون الألوان");
  const [find, setFind] = useState("colou?r");
  const [repl, setRepl] = useState("shade");
  const [o, setO] = useState({ regex: true, ignoreCase: true, wholeWord: false, all: true });
  let pattern = o.regex ? find : escapeRegex(find);
  if (o.wholeWord && pattern) pattern = `(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`;
  const flags = `${o.all ? "g" : ""}${o.ignoreCase ? "i" : ""}u`;
  // a literal replacement must not treat $& or $1 as special
  const replacement = o.regex ? repl : repl.replace(/\$/g, "$$$$");
  const state = useRegex(pattern, flags, src, replacement);
  const run = state.status === "done" ? state.run : null;
  const out = run && "replaced" in run ? (run.replaced ?? src) : src;
  const count = run && "matches" in run ? run.matches.length : 0;
  return (
    <InOut
      input={src}
      setInput={setSrc}
      output={out}
      prefix="fr"
      note={state.status === "timeout" ? t("timeout") : run && "error" in run ? t("bad", { message: run.error }) : t("count", { count })}
    >
      <Row>
        <LineInput label={t("find")} value={find} onChange={setFind} code={o.regex} testid="fr-find" />
        <LineInput label={t("replace")} value={repl} onChange={setRepl} testid="fr-replace" />
      </Row>
      <Row>
        {(["regex", "ignoreCase", "wholeWord", "all"] as const).map((k) => (
          <Check key={k} label={t(k)} checked={o[k]} onChange={(v) => setO((x) => ({ ...x, [k]: v }))} testid={`fr-${k}`} />
        ))}
      </Row>
    </InOut>
  );
}

// ---- extractor & PII --------------------------------------------------------------------------------------------------------

const EXTRACT_KINDS: ExtractKind[] = ["email", "url", "phone", "hashtag", "mention", "number"];

export function TextExtractor() {
  const t = useTranslations("utilities.text-extractor");
  const [src, setSrc] = useState("Write to info@dropflow.app or سامي@مثال.com, visit https://dropflow.scouthub.dev. Call +961 81 035 672 or ٠٣ ١٢٣ ٤٥٦. #DropFlow #تحويل_ملفات @dropflow");
  const [kind, setKind] = useState<ExtractKind>("email");
  const [unique, setUnique] = useState(true);
  const list = useMemo(() => extract(src, kind, unique), [src, kind, unique]);
  return (
    <InOut input={src} setInput={setSrc} output={list.join("\n")} prefix="extract" note={t("found", { count: list.length })}>
      <Row>
        <Choice label={t("kind")} value={kind} onChange={setKind} testid="extract-kind" options={EXTRACT_KINDS.map((k) => ({ value: k, label: t(`kinds.${k}`) }))} />
        <Check label={t("unique")} checked={unique} onChange={setUnique} />
      </Row>
    </InOut>
  );
}

export function PiiRedactor() {
  const t = useTranslations("utilities.pii-redactor");
  const [src, setSrc] = useState("Sami, sami@example.com, +961 3 123 456, ٠٥٥١٢٣٤٥٦٧, card 4111 1111 1111 1111, IBAN LB62 0999 0000 0001 0019 0122 9114, Emirates ID 784-1990-1234567-1, server 10.0.0.12");
  const [kinds, setKinds] = useState<PiiKind[]>([...PII_KINDS]);
  const [style, setStyle] = useState<RedactStyle>("label");
  const labels = Object.fromEntries(PII_KINDS.map((k) => [k, t(`labels.${k}`)])) as Record<PiiKind, string>;
  const r = redact(src, kinds, style, labels);
  const total = Object.values(r.counts).reduce((a, b) => a + b, 0);
  return (
    <InOut input={src} setInput={setSrc} output={r.text} prefix="pii" note={t("hidden", { count: total })}>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {PII_KINDS.map((k) => (
          <Check key={k} label={`${t(`kinds.${k}`)}${r.counts[k] ? ` (${r.counts[k]})` : ""}`} checked={kinds.includes(k)} onChange={(v) => setKinds((x) => (v ? [...x, k] : x.filter((y) => y !== k)))} testid={`pii-${k}`} />
        ))}
      </div>
      <Choice label={t("style")} value={style} onChange={setStyle} testid="pii-style" options={(["label", "mask", "partial"] as const).map((s) => ({ value: s, label: t(`styles.${s}`) }))} />
      <p className="text-xs text-muted">{t("note")}</p>
    </InOut>
  );
}

// ---- lorem ------------------------------------------------------------------------------------------------------------------

export function LoremIpsum() {
  const t = useTranslations("utilities.lorem-ipsum");
  const locale = useLocale();
  const [lang, setLang] = useState<"latin" | "arabic">(locale === "ar" ? "arabic" : "latin");
  const [unit, setUnit] = useState<LoremUnit>("paragraphs");
  const [count, setCount] = useState(3);
  const [classic, setClassic] = useState(true);
  const [text, setText] = useState("");
  return (
    <ToolPanel>
      <Stack>
        <Row>
          <Choice label={t("language")} value={lang} onChange={setLang} testid="lorem-lang" options={[{ value: "latin", label: t("latin") }, { value: "arabic", label: t("arabic") }]} />
          <Choice label={t("unit")} value={unit} onChange={setUnit} testid="lorem-unit" options={(["words", "sentences", "paragraphs"] as const).map((u) => ({ value: u, label: t(`units.${u}`) }))} />
          <NumberInput label={t("count")} value={count} onChange={setCount} min={1} max={500} testid="lorem-count" />
          {lang === "latin" ? <Check label={t("classic")} checked={classic} onChange={setClassic} /> : null}
          <Action testid="lorem-generate" onClick={() => setText(lorem(unit, count, lang, classic))}>
            {t("generate")}
          </Action>
        </Row>
        <TextBox label={t("result")} value={text} rows={12} testid="lorem-output" />
        <CopyButton text={text} />
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

// ---- slug -------------------------------------------------------------------------------------------------------------------

export function SlugGenerator() {
  const t = useTranslations("utilities.slug-generator");
  const [src, setSrc] = useState("محو\u0651ل الملفات المحلي — Café & PDF 2026!");
  const [o, setO] = useState({ separator: "-" as "-" | "_", transliterate: true, keepUnicode: false, maxLength: 80, lower: true });
  const out = src.split("\n").map((l) => slugify(l, o)).join("\n");
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={t("titles")} value={src} onChange={setSrc} rows={4} testid="slug-input" />
        <Row>
          <Choice label={t("separator")} value={o.separator} onChange={(v) => setO((x) => ({ ...x, separator: v }))} testid="slug-sep" options={[{ value: "-", label: "-" }, { value: "_", label: "_" }]} />
          <NumberInput label={t("maxLength")} value={o.maxLength} onChange={(v) => setO((x) => ({ ...x, maxLength: v }))} min={0} max={500} testid="slug-max" />
          <Check label={t("transliterate")} checked={o.transliterate} onChange={(v) => setO((x) => ({ ...x, transliterate: v, keepUnicode: v ? false : x.keepUnicode }))} testid="slug-translit" />
          <Check label={t("keepUnicode")} checked={o.keepUnicode} onChange={(v) => setO((x) => ({ ...x, keepUnicode: v, transliterate: v ? false : x.transliterate }))} testid="slug-unicode" />
          <Check label={t("lower")} checked={o.lower} onChange={(v) => setO((x) => ({ ...x, lower: v }))} />
        </Row>
        <TextBox label={t("slugs")} value={out} rows={4} code testid="slug-output" />
        <CopyButton text={out} />
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

// ---- Unicode inspector ------------------------------------------------------------------------------------------------------

export function UnicodeInspector() {
  const t = useTranslations("utilities.unicode-inspector");
  const [src, setSrc] = useState("مرحبا\u200F A 😀");
  const rows = useMemo(() => inspect(src, 500), [src]);
  const invisible = rows.filter((r) => r.invisible).length;
  return (
    <ToolPanel>
      <Stack>
        <TextBox label={t("text")} value={src} onChange={setSrc} rows={3} testid="uni-input" />
        <p className="text-sm font-semibold" data-testid="uni-summary">
          {t("summary", { count: rows.length, invisible })}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="uni-table">
            <thead>
              <tr className="text-muted">
                {(["char", "code", "name", "category", "script", "bidi", "utf8", "utf16"] as const).map((h) => (
                  <th key={h} className="p-1 text-start">{t(`cols.${h}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={`border-t border-border ${r.invisible ? "bg-warn-soft" : ""}`} data-cp={r.hex}>
                  <td className="p-1 text-lg">{r.invisible ? "⍽" : r.char}</td>
                  <td className="p-1 font-mono" dir="ltr">{r.hex}</td>
                  <td className="p-1 font-mono text-xs" dir="ltr">{r.name ?? `(${r.block})`}</td>
                  <td className="p-1 font-mono" title={t(`cats.${r.category[0]}`)}>{r.category}</td>
                  <td className="p-1">{r.script}</td>
                  <td className="p-1 font-mono">{r.bidi}</td>
                  <td className="p-1 font-mono text-xs" dir="ltr">{r.utf8}</td>
                  <td className="p-1 font-mono text-xs" dir="ltr">{r.utf16}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <CopyButton text={rows.map((r) => `${r.hex}\t${r.name ?? ""}\t${r.category}\t${r.bidi}`).join("\n")} label={t("copyTable")} />
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}

// ---- digits & fancy ---------------------------------------------------------------------------------------------------------

export function ArabicNumerals() {
  const t = useTranslations("utilities.arabic-numerals");
  const [src, setSrc] = useState("Invoice 2026/12, total 1,250.75 — الهاتف ٠٣١٢٣٤٥٦ — ۱۴۰۵");
  const [to, setTo] = useState<DigitSet>("arabic");
  const [seps, setSeps] = useState(true);
  return (
    <InOut input={src} setInput={setSrc} output={convertDigits(src, to, seps)} prefix="digits">
      <Row>
        <Choice label={t("to")} value={to} onChange={setTo} testid="digits-to" options={(["western", "arabic", "persian"] as const).map((d) => ({ value: d, label: t(`sets.${d}`) }))} />
        <Check label={t("separators")} checked={seps} onChange={setSeps} testid="digits-seps" />
      </Row>
    </InOut>
  );
}

export function FancyText() {
  const t = useTranslations("utilities.fancy-text");
  const [src, setSrc] = useState("DropFlow 2026");
  return (
    <ToolPanel>
      <Stack>
        <LineInput label={t("text")} value={src} onChange={setSrc} testid="fancy-input" />
        <Problem text={/[^ -~\s]/.test(src) ? t("asciiOnly") : null} testid="fancy-note" />
        <ul className="flex flex-col gap-2" data-testid="fancy-list">
          {FANCY_STYLES.map((s) => {
            const out = fancyText(src, s);
            return (
              <li key={s} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border p-3" data-style={s}>
                <span className="text-xs text-muted">{t(`styles.${s}`)}</span>
                <span className="text-lg" dir="ltr">{out}</span>
                <CopyButton text={out} />
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted">{t("note")}</p>
      </Stack>
    </ToolPanel>
  );
}
