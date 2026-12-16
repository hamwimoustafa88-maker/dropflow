// SPDX-License-Identifier: GPL-3.0-or-later
// One-time passwords: HOTP (RFC 4226) and TOTP (RFC 6238) from a Base32 secret, with Web Crypto HMAC. Also reads and
// writes otpauth:// links (the format inside authenticator QR codes). The secret never leaves the page.
import { fromBase32, toBase32 } from "./codec";

export type OtpAlgorithm = "SHA-1" | "SHA-256" | "SHA-512";

export async function hotp(secret: Uint8Array, counter: number, digits = 6, algorithm: OtpAlgorithm = "SHA-1"): Promise<string> {
  const msg = new Uint8Array(8);
  const view = new DataView(msg.buffer);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const key = await crypto.subtle.importKey("raw", (secret.length ? secret : new Uint8Array(1)) as BufferSource, { name: "HMAC", hash: algorithm }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg as BufferSource));
  const off = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}

export function totpCounter(unixSeconds: number, period = 30, t0 = 0): number {
  return Math.floor((unixSeconds - t0) / period);
}

export async function totp(secret: Uint8Array, unixSeconds: number, opts: { digits?: number; period?: number; algorithm?: OtpAlgorithm } = {}): Promise<string> {
  return hotp(secret, totpCounter(unixSeconds, opts.period ?? 30), opts.digits ?? 6, opts.algorithm ?? "SHA-1");
}

export type OtpAuth = { type: "totp" | "hotp"; secret: string; label: string; issuer: string; algorithm: OtpAlgorithm; digits: number; period: number; counter: number };

/** Reads otpauth://totp/Issuer:account?secret=...&issuer=...&algorithm=SHA1&digits=6&period=30 */
export function parseOtpAuth(uri: string): OtpAuth {
  const u = new URL(uri.trim());
  if (u.protocol !== "otpauth:") throw new Error("scheme");
  const type = u.hostname.toLowerCase();
  if (type !== "totp" && type !== "hotp") throw new Error("type");
  const p = u.searchParams;
  const secret = (p.get("secret") ?? "").toUpperCase();
  fromBase32(secret);
  const alg = (p.get("algorithm") ?? "SHA1").toUpperCase().replace("SHA", "SHA-") as OtpAlgorithm;
  if (!["SHA-1", "SHA-256", "SHA-512"].includes(alg)) throw new Error("algorithm");
  return {
    type,
    secret,
    label: decodeURIComponent(u.pathname.replace(/^\//, "")),
    issuer: p.get("issuer") ?? "",
    algorithm: alg,
    digits: Number(p.get("digits") ?? 6),
    period: Number(p.get("period") ?? 30),
    counter: Number(p.get("counter") ?? 0),
  };
}

export function buildOtpAuth(o: OtpAuth): string {
  const label = encodeURIComponent(o.issuer && !o.label.includes(":") ? `${o.issuer}:${o.label}` : o.label).replace(/%3A/g, ":");
  const q = new URLSearchParams({ secret: o.secret.replace(/=+$/, "") });
  if (o.issuer) q.set("issuer", o.issuer);
  if (o.algorithm !== "SHA-1") q.set("algorithm", o.algorithm.replace("-", ""));
  if (o.digits !== 6) q.set("digits", String(o.digits));
  if (o.type === "totp" && o.period !== 30) q.set("period", String(o.period));
  if (o.type === "hotp") q.set("counter", String(o.counter));
  return `otpauth://${o.type}/${label}?${q.toString()}`;
}

/** A new random 160-bit secret (the size RFC 4226 recommends), Base32 without padding. */
export function newSecret(bytes = 20): string {
  return toBase32(crypto.getRandomValues(new Uint8Array(bytes)), false);
}
