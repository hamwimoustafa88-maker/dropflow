// SPDX-License-Identifier: GPL-3.0-or-later
// JSON Web Token reader (RFC 7519): header and payload decoded, time claims explained. Decoding is not verification:
// the only check offered is HMAC (HS256/384/512) with a secret typed on this page; no key is ever fetched from a server.
import { fromBase64, fromUtf8, toBase64, utf8 } from "./codec";

export type JwtParts = {
  header: Record<string, unknown>;
  payload: unknown;
  signature: Uint8Array;
  signingInput: string;
};

export function decodeJwt(token: string): JwtParts {
  const t = token.trim().replace(/^Bearer\s+/i, "");
  const parts = t.split(".");
  if (parts.length === 5) throw new Error("jwe"); // encrypted token: nothing readable without the key
  if (parts.length !== 3) throw new Error("parts");
  const json = (s: string, what: string) => {
    try {
      return JSON.parse(fromUtf8(fromBase64(s)));
    } catch {
      throw new Error(what);
    }
  };
  const header = json(parts[0], "header");
  if (typeof header !== "object" || header === null || Array.isArray(header)) throw new Error("header");
  let signature: Uint8Array;
  try {
    signature = fromBase64(parts[2]);
  } catch {
    throw new Error("signature");
  }
  return { header, payload: json(parts[1], "payload"), signature, signingInput: `${parts[0]}.${parts[1]}` };
}

export type TimeClaim = { claim: "exp" | "nbf" | "iat"; date: Date; seconds: number };

export function timeClaims(payload: unknown): TimeClaim[] {
  if (typeof payload !== "object" || payload === null) return [];
  const p = payload as Record<string, unknown>;
  return (["iat", "nbf", "exp"] as const)
    .filter((c) => typeof p[c] === "number" && Number.isFinite(p[c]))
    .map((c) => ({ claim: c, seconds: p[c] as number, date: new Date((p[c] as number) * 1000) }));
}

export type JwtStatus = "valid" | "expired" | "notYet" | "noExpiry";

export function jwtStatus(payload: unknown, nowMs = Date.now()): JwtStatus {
  const c = timeClaims(payload);
  const exp = c.find((x) => x.claim === "exp");
  const nbf = c.find((x) => x.claim === "nbf");
  if (nbf && nbf.seconds * 1000 > nowMs) return "notYet";
  if (!exp) return "noExpiry";
  return exp.seconds * 1000 <= nowMs ? "expired" : "valid";
}

const HMAC: Record<string, string> = { HS256: "SHA-256", HS384: "SHA-384", HS512: "SHA-512" };

/** true/false for HS256/384/512; null when the algorithm is not an HMAC one (RS/ES/PS need a public key). */
export async function verifyHmac(parts: JwtParts, secret: string): Promise<boolean | null> {
  const hash = HMAC[String(parts.header.alg)];
  if (!hash) return null;
  const key = await crypto.subtle.importKey("raw", utf8(secret) as BufferSource, { name: "HMAC", hash }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, parts.signature as BufferSource, utf8(parts.signingInput) as BufferSource);
}

/** Makes an HS256 token; used by the tests and the "example" button. */
export async function signHs256(header: object, payload: object, secret: string): Promise<string> {
  const b64 = (o: object) => toBase64(utf8(JSON.stringify(o)), true);
  const input = `${b64(header)}.${b64(payload)}`;
  const key = await crypto.subtle.importKey("raw", utf8(secret) as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8(input) as BufferSource));
  return `${input}.${toBase64(sig, true)}`;
}
