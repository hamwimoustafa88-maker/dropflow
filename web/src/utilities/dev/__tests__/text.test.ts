import { describe, expect, it } from "vitest";
import { extract, ibanValid, luhn, redact, PII_KINDS, type PiiKind } from "../extract";
import { ARABIC_FILLER, LATIN, lorem } from "../lorem";
import {
  cleanText,
  convertCase,
  convertDigits,
  dedupeLines,
  fancyText,
  reverseText,
  slugify,
  sortLines,
  textStats,
  topWords,
} from "../text-tools";
import { bidiClass, category, charName, inspect, script } from "../unicode-info";

describe("text stats", () => {
  it("counts words, characters, sentences in English and Arabic", () => {
    const s = textStats("Hello world. How are you?\n\nمرحبا بكم في دروب فلو!");
    expect(s.words).toBe(10);
    expect(s.arabicWords).toBe(5);
    expect(s.sentences).toBe(3);
    expect(s.paragraphs).toBe(2);
    expect(s.lines).toBe(3);
    expect(textStats("e\u0301 👍🏽").characters).toBe(3);
    expect(textStats("").words).toBe(0);
    expect(topWords("the cat and the hat and the bat", 2)).toEqual([["the", 3], ["and", 2]]);
    expect(topWords("كتاب ك\u0650تاب قلم", 1)).toEqual([["كتاب", 2]]);
  });
});

describe("case converter", () => {
  it("handles every style", () => {
    expect(convertCase("hello WORLD of code", "title")).toBe("Hello World of Code");
    expect(convertCase("hello. world! yes", "sentence")).toBe("Hello. World! Yes");
    expect(convertCase("XMLHttpRequest id", "snake")).toBe("xml_http_request_id");
    expect(convertCase("user-name field", "camel")).toBe("userNameField");
    expect(convertCase("user_name", "pascal")).toBe("UserName");
    expect(convertCase("Hello World", "kebab")).toBe("hello-world");
    expect(convertCase("hello world", "constant")).toBe("HELLO_WORLD");
    expect(convertCase("a b\nc d", "dot")).toBe("a.b\nc.d");
    expect(convertCase("istanbul", "upper", "tr")).toBe("İSTANBUL");
    expect(convertCase("abcd", "alternating")).toBe("aBcD");
    expect(convertCase("ملف كبير", "snake")).toBe("ملف_كبير");
  });
});

describe("text cleaner", () => {
  const none = { trimLines: false, collapseSpaces: false, removeEmptyLines: false, collapseEmptyLines: false, smartQuotes: false, invisible: false, keepZwnj: false, nbsp: false, tabs: false, tatweel: false, diacritics: false, lineBreaks: false };
  it("removes invisible characters, tatweel and tashkeel, fixes quotes and spaces", () => {
    expect(cleanText("a\u200Bb\uFEFF\u202Ec", { ...none, invisible: true }).text).toBe("abc");
    expect(cleanText("می\u200Cخواهم", { ...none, invisible: true, keepZwnj: true }).text).toBe("می\u200Cخواهم");
    expect(cleanText("مـــرحـبـا", { ...none, tatweel: true }).text).toBe("مرحبا");
    expect(cleanText("م\u064Fح\u064Eم\u064E\u0651د\u064C", { ...none, diacritics: true }).text).toBe("محمد");
    expect(cleanText("“hi” ‘you’", { ...none, smartQuotes: true }).text).toBe(`"hi" 'you'`);
    const r = cleanText("  a   b  \n\n\n\nc\u00A0d", { ...none, trimLines: true, collapseSpaces: true, collapseEmptyLines: true, nbsp: true });
    expect(r.text).toBe("a b\n\nc d");
    expect(cleanText("a\n\nb", { ...none, removeEmptyLines: true }).text).toBe("a\nb");
    expect(cleanText("a\nb", { ...none, lineBreaks: true }).text).toBe("a b");
  });
});

describe("line tools", () => {
  it("removes duplicates keeping the first", () => {
    expect(dedupeLines("a\nB\nb\na \n\n\n", { ignoreCase: true, trim: true, keepEmpty: false })).toEqual({ text: "a\nB\n", removed: 4 });
  });
  it("sorts with Arabic collation, numbers naturally, by length, shuffles", () => {
    expect(sortLines("ياسر\nأحمد\nباسم", "az", { locale: "ar", numeric: false, ignoreCase: true, removeEmpty: true })).toBe("أحمد\nباسم\nياسر");
    expect(sortLines("file10\nfile2\nfile1", "az", { locale: "en", numeric: true, ignoreCase: true, removeEmpty: true })).toBe("file1\nfile2\nfile10");
    expect(sortLines("ccc\na\nbb", "length", { locale: "en", numeric: false, ignoreCase: false, removeEmpty: false })).toBe("a\nbb\nccc");
    expect(sortLines("a\nb\nc", "shuffle", { locale: "en", numeric: false, ignoreCase: false, removeEmpty: false }, () => 0)).toBe("b\nc\na");
  });
  it("reverses by grapheme, word and line", () => {
    expect(reverseText("ab👍🏽c", "characters")).toBe("c👍🏽ba");
    expect(reverseText("one two\nthree four", "words")).toBe("two one\nfour three");
    expect(reverseText("1\n2", "lines")).toBe("2\n1");
    expect(reverseText("م\u064Fحمد", "characters")).toBe("دمحم\u064F".replace("م\u064F", "م\u064F"));
  });
});

describe("digits", () => {
  it("converts between Western, Arabic-Indic and Persian digits", () => {
    expect(convertDigits("Tel 0123456789", "arabic")).toBe("Tel ٠١٢٣٤٥٦٧٨٩");
    expect(convertDigits("٣٤٥ و ۶۷۸", "western")).toBe("345 و 678");
    expect(convertDigits("12", "persian")).toBe("۱۲");
    expect(convertDigits("1,234.5 and 3.", "arabic", true)).toBe("١٬٢٣٤٫٥ and ٣.");
    expect(convertDigits("١٬٢٣٤٫٥", "western", true)).toBe("1,234.5");
  });
});

describe("slugs", () => {
  const o = { separator: "-" as const, transliterate: true, keepUnicode: false, maxLength: 0, lower: true };
  it("transliterates Arabic, strips accents, trims and limits", () => {
    expect(slugify("Café & Crème Brûlée!", o)).toBe("cafe-and-creme-brulee");
    expect(slugify("محو\u0651ل الملفات ٢٠٢٦", o)).toBe("mhwl-almlfat-2026");
    expect(slugify("محو\u0651ل الملفات", { ...o, transliterate: false, keepUnicode: true })).toBe("محول-الملفات");
    expect(slugify("one two three four", { ...o, maxLength: 12, separator: "_" })).toBe("one_two");
  });
});

describe("fancy letters", () => {
  it("maps to Mathematical Alphanumeric Symbols, holes included", () => {
    expect(fancyText("A", "bold").codePointAt(0)).toBe(0x1d400);
    expect(fancyText("h", "italic")).toBe("ℎ");
    expect(fancyText("C", "doubleStruck")).toBe("ℂ");
    expect(fancyText("Az9", "monospace")).toBe("𝙰𝚣𝟿");
    expect(fancyText("ab 1", "fullwidth")).toBe("ａｂ\u3000１");
    expect(fancyText("a1", "circled")).toBe("ⓐ①");
    expect(fancyText("مرحبا", "bold")).toBe("مرحبا");
  });
});

describe("extract and redact", () => {
  const text = "Mail sami@example.com or SAMI@example.com, site https://dropflow.scouthub.dev/en. Call +961 3 123 456 or ٠٣ ١٢٣ ٤٥٦. #تحويل_ملفات #DropFlow @dropflow_app 12 كتاب";
  it("finds each kind, once", () => {
    expect(extract(text, "email")).toEqual(["sami@example.com"]);
    expect(extract(text, "url")).toEqual(["https://dropflow.scouthub.dev/en"]);
    expect(extract(text, "phone")).toEqual(["+961 3 123 456", "٠٣ ١٢٣ ٤٥٦"]);
    expect(extract(text, "hashtag")).toEqual(["#تحويل_ملفات", "#DropFlow"]);
    expect(extract(text, "mention")).toEqual(["@dropflow_app"]);
    expect(extract("a@b.co x@y.org", "email", false).length).toBe(2);
  });
  it("checks Luhn and IBAN", () => {
    expect(luhn("4111111111111111")).toBe(true);
    expect(luhn("4111111111111112")).toBe(false);
    expect(ibanValid("GB82 WEST 1234 5698 7654 32")).toBe(true);
    expect(ibanValid("GB82 WEST 1234 5698 7654 33")).toBe(false);
    expect(ibanValid("LB62 0999 0000 0001 0019 0122 9114")).toBe(true);
  });
  it("hides personal data with labels, masks or partly", () => {
    const labels = Object.fromEntries(PII_KINDS.map((k) => [k, k.toUpperCase()])) as Record<PiiKind, string>;
    const src = "Card 4111 1111 1111 1111, IBAN GB82 WEST 1234 5698 7654 32, mail ali@x.com, phone ٠٣١٢٣٤٥٦, ID 784-1990-1234567-1, ref 4111 1111 1111 1112";
    const r = redact(src, PII_KINDS, "label", labels);
    expect(r.text).toContain("Card [CARD],");
    expect(r.text).toContain("IBAN [IBAN],");
    expect(r.text).toContain("mail [EMAIL],");
    expect(r.text).toContain("phone [PHONE],");
    expect(r.text).toContain("ref 4111 1111 1111 1112"); // fails Luhn: not a card
    expect(r.counts.card).toBe(1);
    expect(redact("4111 1111 1111 1111", ["card"], "partial", labels).text).toBe("•••• •••• •••• 1111");
    expect(redact("ali@x.com", ["email"], "partial", labels).text).toBe("a•••@x.com");
    expect(redact("ali@x.com", ["email"], "mask", labels).text).toBe("•••@•.•••");
    expect(redact("رقمي 1234567890 فقط", ["saudiId"], "label", labels).text).toBe("رقمي [SAUDIID] فقط");
  });
});

describe("lorem ipsum", () => {
  it("makes the requested amount in Latin or Arabic", () => {
    const r = () => 0.5;
    expect(lorem("words", 5, "latin", true, r)).toBe("Lorem ipsum dolor sit amet");
    expect(lorem("words", 7, "arabic", true, r).split(" ").length).toBe(7);
    expect(lorem("paragraphs", 3, "arabic", true, Math.random).split("\n\n").length).toBe(3);
    expect(lorem("sentences", 2, "latin").startsWith("Lorem ipsum dolor sit amet, consectetur adipiscing elit.")).toBe(true);
    expect(new Set(LATIN).size).toBeGreaterThan(80);
    expect(ARABIC_FILLER.every((w) => /^[\u0600-ۿ]+$/.test(w))).toBe(true);
  });
});

describe("Unicode inspector", () => {
  it("names, categories, scripts and bidi classes", () => {
    expect(charName(0x41)).toBe("LATIN CAPITAL LETTER A");
    expect(charName(0x0627)).toBe("ARABIC LETTER ALEF");
    expect(charName(0x064a)).toBe("ARABIC LETTER YEH");
    expect(charName(0x0640)).toBe("ARABIC TATWEEL");
    expect(charName(0x0651)).toBe("ARABIC SHADDA");
    expect(charName(0x0663)).toBe("ARABIC-INDIC DIGIT THREE");
    expect(charName(0xac00)).toBe("HANGUL SYLLABLE GA");
    expect(charName(0xd55c)).toBe("HANGUL SYLLABLE HAN");
    expect(category("ب")).toBe("Lo");
    expect(script("ب")).toBe("Arabic");
    expect([bidiClass("a"), bidiClass("ب"), bidiClass("א"), bidiClass("1"), bidiClass("١"), bidiClass("\u064E"), bidiClass(" "), bidiClass("\u200F"), bidiClass("!"), bidiClass(",")]).toEqual([
      "L", "AL", "R", "EN", "AN", "NSM", "WS", "R", "ON", "CS",
    ]);
    const info = inspect("a\u200Bب😀");
    expect(info.map((i) => i.hex)).toEqual(["U+0061", "U+200B", "U+0628", "U+1F600"]);
    expect(info[1].invisible).toBe(true);
    expect(info[2].utf8).toBe("D8 A8");
    expect(info[3].utf16).toBe("D83D DE00");
    expect(info[3].jsEscape).toBe("\\u{1F600}");
  });
});
