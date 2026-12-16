import { createCipheriv, createPrivateKey, createPublicKey, pbkdf2Sync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { AesError, decryptText, encryptText } from "../aes";
import { fromBase64, toHex, utf8 } from "../codec";
import { digest, encodeDigest, hashText, hmac, hmacMd5, md5 } from "../hash";
import { generateKeyPair, readSshPublic, SshReader } from "../keys";
import { buildOtpAuth, hotp, parseOtpAuth, totp } from "../otp";
import { checkStrength, generatePassphrase, generatePassword, humanDuration, passphraseEntropy, passwordEntropy, passwordPool } from "../password";
import { pickFrom, randomInt, randomInts, rollDice } from "../random";
import { ARABIC_WORDS, ENGLISH_WORDS } from "../wordlists";

const hex = (b: Uint8Array) => toHex(b);

describe("MD5 (RFC 1321 test suite) and SHA (FIPS 180 'abc')", () => {
  it.each([
    ["", "d41d8cd98f00b204e9800998ecf8427e"],
    ["a", "0cc175b9c0f1b6a831c399e269772661"],
    ["abc", "900150983cd24fb0d6963f7d28e17f72"],
    ["message digest", "f96b697d7cb7938d525a2f31aaf161d0"],
    ["abcdefghijklmnopqrstuvwxyz", "c3fcd3d76192e4007dfb496cca67e13b"],
    ["12345678901234567890123456789012345678901234567890123456789012345678901234567890", "57edf4a22be3c955ac49da2e2107b67a"],
  ])("md5(%j)", (s, h) => expect(hex(md5(utf8(s)))).toBe(h));

  it("SHA-1/256/384/512 of 'abc'", async () => {
    const r = await hashText("abc", ["SHA-1", "SHA-256", "SHA-384", "SHA-512"]);
    expect(hex(r["SHA-1"])).toBe("a9993e364706816aba3e25717850c26c9cd0d89d");
    expect(hex(r["SHA-256"])).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hex(r["SHA-384"])).toBe("cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7");
    expect(hex(r["SHA-512"])).toBe("ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f");
    expect(encodeDigest(await digest("MD5", utf8("abc")), "base64")).toBe("kAFQmDzST7DWlj99KOF/cg==");
  });

  it("HMAC (RFC 2202 and RFC 4231 vectors, and the empty key)", async () => {
    expect(hex(hmacMd5(new Uint8Array(16).fill(0x0b), utf8("Hi There")))).toBe("9294727a3638bb1c13f48ef8158bfc9d");
    expect(hex(await hmac("MD5", utf8("Jefe"), utf8("what do ya want for nothing?")))).toBe("750c783e6ab0b503eaa86e310a5db738");
    expect(hex(await hmac("SHA-256", utf8("Jefe"), utf8("what do ya want for nothing?")))).toBe("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    expect(hex(await hmac("SHA-256", new Uint8Array(0), new Uint8Array(0)))).toBe("b613679a0814d9ec772f95d778c35fc5ff1697c493715653c6c712144292c5ad");
  });
});

describe("HOTP (RFC 4226 appendix D) and TOTP (RFC 6238 appendix B)", () => {
  it("HOTP counters 0-9", async () => {
    const key = utf8("12345678901234567890");
    const codes = await Promise.all(Array.from({ length: 10 }, (_, c) => hotp(key, c)));
    expect(codes).toEqual(["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"]);
  });
  it.each([
    [59, "94287082", "46119246", "90693936"],
    [1111111109, "07081804", "68084774", "25091201"],
    [1111111111, "14050471", "67062674", "99943326"],
    [1234567890, "89005924", "91819424", "93441116"],
    [2000000000, "69279037", "90698825", "38618901"],
    [20000000000, "65353130", "77737706", "47863826"],
  ])("TOTP at %d", async (t, sha1, sha256, sha512) => {
    expect(await totp(utf8("12345678901234567890"), t, { digits: 8, algorithm: "SHA-1" })).toBe(sha1);
    expect(await totp(utf8("12345678901234567890123456789012"), t, { digits: 8, algorithm: "SHA-256" })).toBe(sha256);
    expect(await totp(utf8("1234567890123456789012345678901234567890123456789012345678901234"), t, { digits: 8, algorithm: "SHA-512" })).toBe(sha512);
  });
  it("reads and writes otpauth links", () => {
    const o = parseOtpAuth("otpauth://totp/DropFlow:sami%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=DropFlow&algorithm=SHA256&digits=8");
    expect(o).toMatchObject({ type: "totp", label: "DropFlow:sami@example.com", issuer: "DropFlow", algorithm: "SHA-256", digits: 8, period: 30 });
    expect(buildOtpAuth(o)).toBe("otpauth://totp/DropFlow:sami%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=DropFlow&algorithm=SHA256&digits=8");
    expect(() => parseOtpAuth("https://x.test")).toThrow();
    expect(() => parseOtpAuth("otpauth://totp/x?secret=1!")).toThrow();
  });
});

describe("AES-256-GCM text encryption", () => {
  it("round-trips, refuses a wrong password or a changed text", async () => {
    const token = await encryptText("سر\u0651ي جدا\u064B 🔒", "correct horse");
    expect(token).toMatch(/^dfaes1\.600000\.[\w-]{22}\.[\w-]{16}\.[\w-]+$/);
    expect(await decryptText(token, "correct horse")).toBe("سر\u0651ي جدا\u064B 🔒");
    await expect(decryptText(token, "wrong")).rejects.toThrow(AesError);
    const parts = token.split(".");
    const flipped = [...parts.slice(0, 4), parts[4].slice(0, -2) + (parts[4].endsWith("A") ? "BA" : "AA")].join(".");
    await expect(decryptText(flipped, "correct horse")).rejects.toThrow(/password/);
    await expect(decryptText(token.replace(".600000.", ".600001."), "correct horse")).rejects.toThrow(/password/);
    await expect(decryptText("hello", "x")).rejects.toThrow(/format/);
  });
  it("matches an independent implementation (Node's crypto) for a fixed salt and IV", async () => {
    const salt = new Uint8Array(16).fill(7);
    const iv = new Uint8Array(12).fill(9);
    const token = await encryptText("hello", "pw", { iterations: 100_000, salt, iv });
    const key = pbkdf2Sync("pw", salt, 100_000, 32, "sha256");
    const c = createCipheriv("aes-256-gcm", key, iv);
    c.setAAD(Buffer.from("dfaes1.100000"));
    const body = Buffer.concat([c.update("hello"), c.final(), c.getAuthTag()]);
    expect(token.split(".")[4]).toBe(body.toString("base64url"));
  });
});

describe("key pairs", () => {
  it("RSA 2048: PEM that Node reads back, OpenSSH public key with the right size", async () => {
    const k = await generateKeyPair("rsa-2048", "me@pc");
    expect(createPrivateKey(k.privatePem).asymmetricKeyDetails?.modulusLength).toBe(2048);
    expect(createPublicKey(k.publicPem).asymmetricKeyType).toBe("rsa");
    expect(k.sshPublic).toMatch(/^ssh-rsa AAAAB3NzaC1yc2E\S+ me@pc\n$/);
    expect(readSshPublic(k.sshPublic).bits).toBe(2048);
    expect(k.fingerprint).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
    expect(k.sshPrivate).toMatch(/^-----BEGIN OPENSSH PRIVATE KEY-----\n/);
  }, 30_000);

  it("Ed25519: OpenSSH private key carries the same public key", async () => {
    const k = await generateKeyPair("ed25519", "");
    expect(createPrivateKey(k.privatePem).asymmetricKeyType).toBe("ed25519");
    const pub = readSshPublic(k.sshPublic);
    expect(pub).toMatchObject({ type: "ssh-ed25519", bits: 256 });
    const body = fromBase64(k.sshPrivate.replace(/-----[^-]+-----/g, ""));
    expect(new TextDecoder().decode(body.subarray(0, 15))).toBe("openssh-key-v1\0");
    const r = new SshReader(body.subarray(15));
    expect([r.str(), r.str(), r.str(), r.u32()]).toEqual(["none", "none", "", 1]);
    expect(toHex(r.bytes())).toBe(toHex(pub.blob));
    const priv = new SshReader(r.bytes());
    expect(priv.u32()).toBe(priv.u32());
    expect(priv.str()).toBe("ssh-ed25519");
    const x = priv.bytes();
    expect(toHex(priv.bytes().subarray(32))).toBe(toHex(x));
    expect(priv.rest % 8).toBeLessThan(8);
  });
});

describe("passwords", () => {
  it("uses only the chosen characters, contains every set, has the stated entropy", () => {
    const o = { length: 24, sets: ["lower", "upper", "digits", "symbols"] as ("lower" | "upper" | "digits" | "symbols")[], excludeLookAlikes: true, exclude: "", eachSet: true };
    const pool = passwordPool(o).join("");
    for (let i = 0; i < 50; i++) {
      const p = generatePassword(o);
      expect(p).toHaveLength(24);
      expect([...p].every((c) => pool.includes(c))).toBe(true);
      expect(/[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p)).toBe(true);
      expect(/[Il1O0o]/.test(p)).toBe(false);
    }
    expect(passwordEntropy({ ...o, sets: ["digits"], excludeLookAlikes: false, length: 10 })).toBeCloseTo(10 * Math.log2(10));
    expect(() => generatePassword({ ...o, sets: [] })).toThrow();
  });

  it("passphrases: word lists have no duplicates, entropy follows their size", () => {
    expect(new Set(ENGLISH_WORDS).size).toBe(ENGLISH_WORDS.length);
    expect(ENGLISH_WORDS.length).toBeGreaterThanOrEqual(750);
    expect(ARABIC_WORDS.length).toBeGreaterThanOrEqual(350);
    expect(ARABIC_WORDS.every((w) => /^[ء-ي]+$/.test(w))).toBe(true);
    const o = { words: 6, language: "en" as const, separator: "-", capitalize: true, addNumber: false };
    expect(generatePassphrase(o).split("-")).toHaveLength(6);
    expect(passphraseEntropy(o)).toBeCloseTo(6 * Math.log2(ENGLISH_WORDS.length));
    expect(generatePassphrase({ ...o, language: "ar", separator: " ", addNumber: true }).split(" ")).toHaveLength(7);
  });

  it("strength: common passwords and patterns score low, long random ones high", () => {
    expect(checkStrength("password").findings).toContain("common");
    expect(checkStrength("P@ssw0rd").score).toBe(0);
    expect(checkStrength("qwerty12345").score).toBeLessThanOrEqual(1);
    expect(checkStrength("sunflower1987").findings).toEqual(expect.arrayContaining(["year"]));
    expect(checkStrength("aaaaaaaaaaaa").findings).toContain("repeat");
    expect(checkStrength("abcdefgh").findings).toContain("sequence");
    expect(checkStrength("v8#Kq2!mZp4@Lw9$").score).toBe(4);
    expect(checkStrength("").bits).toBe(0);
    expect(humanDuration(0.5)).toEqual([0, "instant"]);
    expect(humanDuration(7200)).toEqual([2, "hours"]);
  });
});

describe("random", () => {
  it("stays in range, unique when asked, and is unbiased in its rejection step", () => {
    for (let i = 0; i < 200; i++) {
      const v = randomInt(-3, 3);
      expect(v >= -3 && v <= 3).toBe(true);
    }
    expect(randomInts(1, 5, 5, true).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(() => randomInts(1, 3, 4, true)).toThrow();
    // a byte source that first gives an out-of-range value, then 2: the out-of-range draw must be rejected
    const seq = [Uint8Array.of(7), Uint8Array.of(2)];
    expect(randomInt(0, 4, () => seq.shift()!)).toBe(2);
    expect(pickFrom(["a", "b", "c"], 3, false).sort()).toEqual(["a", "b", "c"]);
    expect(pickFrom(["a"], 3, true)).toEqual(["a", "a", "a"]);
  });
  it("rolls dice notation", () => {
    const r = rollDice("3d6+2");
    expect(r.rolls).toHaveLength(3);
    expect(r.total).toBe(r.rolls.reduce((a, b) => a + b, 0) + 2);
    expect(rollDice("d20").notation).toBe("1d20");
    expect(() => rollDice("2x6")).toThrow();
  });
});
