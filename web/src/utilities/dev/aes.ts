// SPDX-License-Identifier: GPL-3.0-or-later
// Text encryption with a password: PBKDF2-HMAC-SHA-256 (600,000 iterations, the OWASP 2023 figure; 16-byte random salt)
// derives an AES-256-GCM key; a 12-byte random IV; the 16-byte GCM tag is appended to the ciphertext (Web Crypto's layout).
//
// Text format (one line, safe in e-mail and chat):
//   dfaes1.<iterations>.<salt>.<iv>.<ciphertext+tag>
// where the last three parts are Base64URL without padding (RFC 4648 section 5). The version and iteration count are part
// of the GCM additional data, so changing them makes decryption fail instead of silently weakening it.
import { fromBase64, fromUtf8, toBase64, utf8 } from "./codec";

export const AES_PREFIX = "dfaes1";
export const PBKDF2_ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 10_000_000;

async function deriveKey(password: string, salt: Uint8Array, iterations: number, usage: KeyUsage[]): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", utf8(password) as BufferSource, "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, base, { name: "AES-GCM", length: 256 }, false, usage);
}

const aad = (iterations: number) => utf8(`${AES_PREFIX}.${iterations}`);

export async function encryptText(
  plain: string,
  password: string,
  opts: { iterations?: number; salt?: Uint8Array; iv?: Uint8Array } = {},
): Promise<string> {
  if (!password) throw new Error("password");
  const iterations = opts.iterations ?? PBKDF2_ITERATIONS;
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const iv = opts.iv ?? crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, iterations, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: aad(iterations) as BufferSource, tagLength: 128 }, key, utf8(plain) as BufferSource));
  return [AES_PREFIX, iterations, toBase64(salt, true), toBase64(iv, true), toBase64(ct, true)].join(".");
}

export class AesError extends Error {}

/** Throws AesError("format") for text that is not ours, AesError("password") when the password is wrong or the text was changed. */
export async function decryptText(token: string, password: string): Promise<string> {
  const parts = token.trim().replace(/\s+/g, "").split(".");
  if (parts.length !== 5 || parts[0] !== AES_PREFIX || !/^\d+$/.test(parts[1])) throw new AesError("format");
  const iterations = Number(parts[1]);
  if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) throw new AesError("format");
  let salt: Uint8Array;
  let iv: Uint8Array;
  let ct: Uint8Array;
  try {
    salt = fromBase64(parts[2]);
    iv = fromBase64(parts[3]);
    ct = fromBase64(parts[4]);
  } catch {
    throw new AesError("format");
  }
  if (salt.length < 8 || iv.length !== 12 || ct.length < 16) throw new AesError("format");
  const key = await deriveKey(password, salt, iterations, ["decrypt"]);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: aad(iterations) as BufferSource, tagLength: 128 }, key, ct as BufferSource);
  } catch {
    throw new AesError("password");
  }
  return fromUtf8(new Uint8Array(plain));
}
