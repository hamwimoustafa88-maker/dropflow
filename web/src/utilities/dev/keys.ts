// SPDX-License-Identifier: GPL-3.0-or-later
// Key pairs made by the browser's Web Crypto (crypto.getRandomValues inside): RSA 2048/3072/4096 and Ed25519 where the
// browser supports it. Written as PEM (PKCS#8 private, SPKI public) and in OpenSSH form (authorized_keys line and an
// unencrypted "openssh-key-v1" private key), with the SHA-256 fingerprint ssh-keygen -l shows.
import { fromBase64, toBase64, utf8 } from "./codec";

export type KeyKind = "rsa-2048" | "rsa-3072" | "rsa-4096" | "ed25519";

export type KeyPairText = {
  kind: KeyKind;
  privatePem: string;
  publicPem: string;
  sshPublic: string;
  sshPrivate: string;
  fingerprint: string;
};

export function pem(label: string, der: Uint8Array, width = 64): string {
  const b64 = toBase64(der);
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += width) lines.push(b64.slice(i, i + width));
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
}

// ---- SSH wire format (RFC 4251 section 5) -----------------------------------------------------------------------------------

export class SshWriter {
  private parts: Uint8Array[] = [];
  u32(n: number) {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n >>> 0);
    this.parts.push(b);
    return this;
  }
  bytes(b: Uint8Array) {
    this.u32(b.length);
    this.parts.push(b);
    return this;
  }
  str(s: string) {
    return this.bytes(utf8(s));
  }
  /** mpint: big-endian, no leading zeros, a 0x00 byte added when the top bit is set (positive numbers only). */
  mpint(b: Uint8Array) {
    let i = 0;
    while (i < b.length && b[i] === 0) i++;
    let v = b.subarray(i);
    if (v.length && v[0] & 0x80) {
      const w = new Uint8Array(v.length + 1);
      w.set(v, 1);
      v = w;
    }
    return this.bytes(v);
  }
  raw(b: Uint8Array) {
    this.parts.push(b);
    return this;
  }
  get length() {
    return this.parts.reduce((n, p) => n + p.length, 0);
  }
  done(): Uint8Array {
    const out = new Uint8Array(this.length);
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
}

export class SshReader {
  private o = 0;
  constructor(private readonly b: Uint8Array) {}
  u32() {
    const v = new DataView(this.b.buffer, this.b.byteOffset).getUint32(this.o);
    this.o += 4;
    return v;
  }
  bytes() {
    const n = this.u32();
    const v = this.b.subarray(this.o, this.o + n);
    if (v.length !== n) throw new Error("short");
    this.o += n;
    return v;
  }
  str() {
    return new TextDecoder().decode(this.bytes());
  }
  get rest() {
    return this.b.length - this.o;
  }
}

const b64urlBytes = (s: string) => fromBase64(s);

function sshPublicBlob(kind: KeyKind, jwk: JsonWebKey): Uint8Array {
  if (kind === "ed25519") return new SshWriter().str("ssh-ed25519").bytes(b64urlBytes(jwk.x!)).done();
  return new SshWriter().str("ssh-rsa").mpint(b64urlBytes(jwk.e!)).mpint(b64urlBytes(jwk.n!)).done();
}

function sshPrivateKey(kind: KeyKind, jwk: JsonWebKey, comment: string, check: number): string {
  const pub = sshPublicBlob(kind, jwk);
  const priv = new SshWriter().u32(check).u32(check);
  if (kind === "ed25519") {
    const x = b64urlBytes(jwk.x!);
    const seed = b64urlBytes(jwk.d!);
    const both = new Uint8Array(64);
    both.set(seed);
    both.set(x, 32);
    priv.str("ssh-ed25519").bytes(x).bytes(both);
  } else {
    priv.str("ssh-rsa").mpint(b64urlBytes(jwk.n!)).mpint(b64urlBytes(jwk.e!)).mpint(b64urlBytes(jwk.d!));
    priv.mpint(b64urlBytes(jwk.qi!)).mpint(b64urlBytes(jwk.p!)).mpint(b64urlBytes(jwk.q!));
  }
  priv.str(comment);
  for (let pad = 1; priv.length % 8; pad++) priv.raw(Uint8Array.of(pad));
  const body = new SshWriter()
    .raw(utf8("openssh-key-v1\0"))
    .str("none")
    .str("none")
    .str("")
    .u32(1)
    .bytes(pub)
    .bytes(priv.done())
    .done();
  return pem("OPENSSH PRIVATE KEY", body, 70); // ssh-keygen wraps this format at 70 characters
}

export async function sshFingerprint(blob: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", blob as BufferSource));
  return `SHA256:${toBase64(h).replace(/=+$/, "")}`;
}

/** True when this browser can make Ed25519 keys (Chrome/Edge 137+, Firefox 129+, Safari 17+). */
export async function ed25519Supported(): Promise<boolean> {
  try {
    await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    return true;
  } catch {
    return false;
  }
}

export async function generateKeyPair(kind: KeyKind, comment = ""): Promise<KeyPairText> {
  const pair = (
    kind === "ed25519"
      ? await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])
      : await crypto.subtle.generateKey(
          { name: "RSASSA-PKCS1-v1_5", modulusLength: Number(kind.slice(4)), publicExponent: Uint8Array.of(1, 0, 1), hash: "SHA-256" },
          true,
          ["sign", "verify"],
        )
  ) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const blob = sshPublicBlob(kind, jwk);
  const type = kind === "ed25519" ? "ssh-ed25519" : "ssh-rsa";
  const check = crypto.getRandomValues(new Uint32Array(1))[0];
  return {
    kind,
    privatePem: pem("PRIVATE KEY", pkcs8),
    publicPem: pem("PUBLIC KEY", spki),
    sshPublic: `${type} ${toBase64(blob)}${comment ? ` ${comment}` : ""}\n`,
    sshPrivate: sshPrivateKey(kind, jwk, comment, check),
    fingerprint: await sshFingerprint(blob),
  };
}

/** Reads the key type and size back from an authorized_keys line (used by the tests and the page's self-check). */
export function readSshPublic(line: string): { type: string; bits?: number; blob: Uint8Array } {
  const [type, b64] = line.trim().split(/\s+/);
  const blob = fromBase64(b64);
  const r = new SshReader(blob);
  const inner = r.str();
  if (inner !== type) throw new Error("type");
  if (type === "ssh-rsa") {
    r.bytes(); // e
    const n = r.bytes();
    return { type, bits: (n[0] === 0 ? n.length - 1 : n.length) * 8, blob };
  }
  return { type, bits: r.bytes().length * 8, blob };
}
