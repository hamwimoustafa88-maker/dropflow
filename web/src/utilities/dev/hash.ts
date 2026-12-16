// SPDX-License-Identifier: GPL-3.0-or-later
// Hashes of text: MD5 (own implementation of RFC 1321, because Web Crypto has none; MD5 is broken for security and is
// offered only for checksums), SHA-1/256/384/512 and HMAC through the browser's Web Crypto.
import { toBase64, toHex, utf8 } from "./codec";

const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

export function md5(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const padded = new Uint8Array((((data.length + 8) >> 6) + 1) * 64);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bitLen >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bitLen / 2 ** 32), true);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const M = new Uint32Array(16);
  for (let off = 0; off < padded.length; off += 64) {
    for (let j = 0; j < 16; j++) M[j] = view.getUint32(off + j * 4, true);
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      }
      else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      }
      else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      }
      else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => ov.setUint32(i * 4, v, true));
  return out;
}

/** HMAC (RFC 2104) over MD5, for completeness (Web Crypto has no HMAC-MD5). */
export function hmacMd5(key: Uint8Array, data: Uint8Array): Uint8Array {
  let k = key.length > 64 ? md5(key) : key;
  const block = new Uint8Array(64);
  block.set(k);
  k = block;
  const ipad = k.map((b) => b ^ 0x36);
  const opad = k.map((b) => b ^ 0x5c);
  const inner = md5(concat(ipad, data));
  return md5(concat(opad, inner));
}

const concat = (a: Uint8Array, b: Uint8Array) => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};

export const HASHES = ["MD5", "SHA-1", "SHA-256", "SHA-384", "SHA-512"] as const;
export type HashName = (typeof HASHES)[number];

export async function digest(name: HashName, data: Uint8Array): Promise<Uint8Array> {
  if (name === "MD5") return md5(data);
  return new Uint8Array(await crypto.subtle.digest(name, data as BufferSource));
}

export async function hmac(name: HashName, key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  if (name === "MD5") return hmacMd5(key, data);
  // Web Crypto refuses an empty key; HMAC pads keys with zero bytes, so one zero byte gives exactly the same result.
  const k = await crypto.subtle.importKey("raw", (key.length ? key : new Uint8Array(1)) as BufferSource, { name: "HMAC", hash: name }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data as BufferSource));
}

export type HashEncoding = "hex" | "HEX" | "base64";
export function encodeDigest(b: Uint8Array, e: HashEncoding): string {
  return e === "base64" ? toBase64(b) : e === "HEX" ? toHex(b).toUpperCase() : toHex(b);
}

export async function hashText(text: string, names: readonly HashName[], hmacKey?: string): Promise<Record<HashName, Uint8Array>> {
  const data = utf8(text);
  const out = {} as Record<HashName, Uint8Array>;
  for (const n of names) out[n] = hmacKey !== undefined ? await hmac(n, utf8(hmacKey), data) : await digest(n, data);
  return out;
}
