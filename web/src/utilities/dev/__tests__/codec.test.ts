import { describe, expect, it } from "vitest";
import {
  decodeEntities,
  encodeEntities,
  fromBase32,
  fromBase64,
  fromBinary,
  fromDecimalBytes,
  fromHex,
  fromUtf8,
  toBase32,
  toBase64,
  toBinary,
  toHex,
  urlDecode,
  urlEncode,
  utf8,
} from "../codec";
import { formatBig, groupDigits, parseBig } from "../numbase";

const ascii = (s: string) => utf8(s);

describe("Base64 / Base32 / Base16 (RFC 4648 section 10 test vectors)", () => {
  const vectors: [string, string, string, string][] = [
    ["", "", "", ""],
    ["f", "Zg==", "MY======", "66"],
    ["fo", "Zm8=", "MZXQ====", "666f"],
    ["foo", "Zm9v", "MZXW6===", "666f6f"],
    ["foob", "Zm9vYg==", "MZXW6YQ=", "666f6f62"],
    ["fooba", "Zm9vYmE=", "MZXW6YTB", "666f6f6261"],
    ["foobar", "Zm9vYmFy", "MZXW6YTBOI======", "666f6f626172"],
  ];
  it.each(vectors)("%j", (plain, b64, b32, b16) => {
    expect(toBase64(ascii(plain))).toBe(b64);
    expect(fromUtf8(fromBase64(b64))).toBe(plain);
    expect(toBase32(ascii(plain))).toBe(b32);
    expect(fromUtf8(fromBase32(b32))).toBe(plain);
    expect(toHex(ascii(plain))).toBe(b16);
    expect(fromUtf8(fromHex(b16.toUpperCase()))).toBe(plain);
  });

  it("Base64URL uses - and _ and drops padding; the decoder takes both alphabets", () => {
    const bytes = Uint8Array.of(0xfb, 0xff, 0xbf);
    expect(toBase64(bytes)).toBe("+/+/");
    expect(toBase64(bytes, true)).toBe("-_-_");
    expect([...fromBase64("-_-_")]).toEqual([...bytes]);
    expect(toBase64(Uint8Array.of(0xff), true)).toBe("_w");
    expect([...fromBase64("_w")]).toEqual([0xff]);
  });

  it("is UTF-8 safe (Arabic, emoji) and refuses broken input", () => {
    const s = "مرحبا 👋 DropFlow";
    expect(fromUtf8(fromBase64(toBase64(utf8(s))))).toBe(s);
    expect(toBase64(utf8("م"))).toBe("2YU=");
    expect(() => fromBase64("Zm9v!")).toThrow();
    expect(() => fromBase64("Z")).toThrow();
    expect(() => fromBase64("a+b-")).toThrow(/mixed/);
    expect(() => fromUtf8(Uint8Array.of(0xc3, 0x28))).toThrow();
    expect(fromUtf8(fromBase64("Zm9v\nYmFy"))).toBe("foobar");
  });

  it("Base32 ignores case, spaces and dashes", () => {
    expect(fromUtf8(fromBase32("mzxw 6ytb-oi"))).toBe("foobar");
    expect(() => fromBase32("MZXW1")).toThrow();
  });
});

describe("hex, binary and decimal bytes", () => {
  it("round-trips with separators", () => {
    expect(toHex(ascii("Hi"), " ")).toBe("48 69");
    expect([...fromHex("0x48:0x69")]).toEqual([0x48, 0x69]);
    expect(toBinary(ascii("A"))).toBe("01000001");
    expect(fromUtf8(fromBinary("01001000 01101001"))).toBe("Hi");
    expect(fromUtf8(fromDecimalBytes("72, 105"))).toBe("Hi");
    expect(() => fromHex("abc")).toThrow(/length/);
    expect(() => fromBinary("0102")).toThrow();
    expect(() => fromDecimalBytes("256")).toThrow();
  });
});

describe("URL encoding", () => {
  it("encodes components strictly (RFC 3986 reserved characters), forms with +", () => {
    expect(urlEncode("a b&c=d/é!", "component")).toBe("a%20b%26c%3Dd%2F%C3%A9%21");
    expect(urlEncode("a b", "form")).toBe("a+b");
    expect(urlEncode("https://x.test/a b?q=1", "uri")).toBe("https://x.test/a%20b?q=1");
    expect(urlEncode("بيروت", "component")).toBe("%D8%A8%D9%8A%D8%B1%D9%88%D8%AA");
    expect(urlDecode("%D8%A8%D9%8A%D8%B1%D9%88%D8%AA", "component")).toBe("بيروت");
    expect(urlDecode("a+b%2B", "form")).toBe("a b+");
    expect(() => urlDecode("%E0%A4%A", "component")).toThrow();
  });
});

describe("HTML entities", () => {
  it("escapes the five special characters and optionally everything outside ASCII", () => {
    expect(encodeEntities(`<a href="x">Tom & Jerry's</a>`, "minimal")).toBe("&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;");
    expect(encodeEntities("é©", "nonAscii")).toBe("&#xE9;&#xA9;");
    expect(encodeEntities("é©", "named")).toBe("&eacute;&copy;");
    expect(encodeEntities("😀", "nonAscii")).toBe("&#x1F600;");
  });
  it("decodes numeric and known named entities, leaves unknown ones", () => {
    expect(decodeEntities("&lt;b&gt; &amp;amp; &#65;&#x42; &copy; &unknown; &#0;")).toBe("<b> &amp; AB © &unknown; �");
    expect(decodeEntities("&#x1F600;")).toBe("😀");
  });
});

describe("number bases (BigInt)", () => {
  it("converts exactly beyond 2^53", () => {
    const n = parseBig("18446744073709551615", 10);
    expect(formatBig(n, 16)).toBe("ffffffffffffffff");
    expect(formatBig(n, 2)).toBe("1".repeat(64));
    expect(formatBig(parseBig("0xFF", 16), 10)).toBe("255");
    expect(formatBig(parseBig("zz", 36), 10)).toBe("1295");
    expect(formatBig(parseBig("-0b1010", 2), 8)).toBe("-12");
    expect(formatBig(parseBig("1_000_000", 10), 16, true)).toBe("F4240");
    expect(() => parseBig("129", 8)).toThrow(/digit:9/);
    expect(() => parseBig("", 10)).toThrow();
    expect(groupDigits("11111111", 4)).toBe("1111 1111");
    expect(groupDigits("-1234567", 3)).toBe("-1 234 567");
  });
});
