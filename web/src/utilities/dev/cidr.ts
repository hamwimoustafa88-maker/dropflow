// SPDX-License-Identifier: GPL-3.0-or-later
// CIDR / subnet calculator for IPv4 and IPv6 (BigInt arithmetic). IPv6 text follows RFC 5952 (lower case, longest run of
// zero groups shortened to "::").

const BIG = (n: number | string) => BigInt(n);
const ZERO = BIG(0);
const ONE = BIG(1);

export function parseIPv4(s: string): bigint {
  const parts = s.trim().split(".");
  if (parts.length !== 4) throw new Error("ipv4");
  let n = ZERO;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255 || (p.length > 1 && p[0] === "0")) throw new Error("ipv4");
    n = (n << BIG(8)) | BIG(p);
  }
  return n;
}

export function formatIPv4(n: bigint): string {
  return [24, 16, 8, 0].map((sh) => String(Number((n >> BIG(sh)) & BIG(255)))).join(".");
}

export function parseIPv6(input: string): bigint {
  let s = input.trim().toLowerCase();
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  let tail: number[] = [];
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) {
    const n = parseIPv4(v4[1]);
    tail = [Number(n >> BIG(16)), Number(n & BIG(0xffff))];
    s = s.slice(0, -v4[1].length);
    if (s.endsWith(":") && !s.endsWith("::")) s = s.slice(0, -1);
  }
  const halves = s.split("::");
  if (halves.length > 2) throw new Error("ipv6");
  const groups = (h: string) => (h === "" ? [] : h.split(":"));
  const head = groups(halves[0]);
  const back = halves.length === 2 ? groups(halves[1]) : [];
  for (const g of [...head, ...back]) if (!/^[0-9a-f]{1,4}$/.test(g)) throw new Error("ipv6");
  const known = head.length + back.length + tail.length;
  if (halves.length === 1 ? known !== 8 : known > 7) throw new Error("ipv6");
  const all = [...head.map((g) => parseInt(g, 16)), ...Array(8 - known).fill(0), ...back.map((g) => parseInt(g, 16)), ...tail];
  if (halves.length === 1 && all.length !== 8) throw new Error("ipv6");
  return all.reduce((acc: bigint, g: number) => (acc << BIG(16)) | BIG(g), ZERO);
}

export function formatIPv6(n: bigint): string {
  const g = Array.from({ length: 8 }, (_, i) => Number((n >> BIG(112 - 16 * i)) & BIG(0xffff)));
  let best = -1;
  let bestLen = 1; // RFC 5952: a single zero group is not shortened
  for (let i = 0; i < 8; ) {
    if (g[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen) {
      best = i;
      bestLen = j - i;
    }
    i = j;
  }
  const hex = g.map((x) => x.toString(16));
  if (best < 0) return hex.join(":");
  return `${hex.slice(0, best).join(":")}::${hex.slice(best + bestLen).join(":")}`;
}

export const expandIPv6 = (n: bigint) =>
  Array.from({ length: 8 }, (_, i) => Number((n >> BIG(112 - 16 * i)) & BIG(0xffff)).toString(16).padStart(4, "0")).join(":");

export type Subnet = {
  version: 4 | 6;
  prefix: number;
  address: string;
  network: string;
  last: string; // broadcast (IPv4) or last address
  mask: string;
  wildcard?: string;
  firstHost: string;
  lastHost: string;
  total: bigint;
  hosts: bigint;
  expanded?: string;
  kind?: string; // private / loopback / link-local / ...
};

function kind4(n: bigint): string | undefined {
  const in4 = (net: string, p: number) => n >> BIG(32 - p) === parseIPv4(net) >> BIG(32 - p);
  if (in4("10.0.0.0", 8) || in4("172.16.0.0", 12) || in4("192.168.0.0", 16)) return "private";
  if (in4("127.0.0.0", 8)) return "loopback";
  if (in4("169.254.0.0", 16)) return "linkLocal";
  if (in4("100.64.0.0", 10)) return "cgnat";
  if (in4("224.0.0.0", 4)) return "multicast";
  if (in4("0.0.0.0", 8)) return "thisNetwork";
  return "public";
}

function kind6(n: bigint): string {
  const top = (p: number) => n >> BIG(128 - p);
  if (n === ONE) return "loopback";
  if (n === ZERO) return "unspecified";
  if (top(10) === BIG(0x3fa)) return "linkLocal";
  if (top(7) === BIG(0x7e)) return "uniqueLocal";
  if (top(8) === BIG(0xff)) return "multicast";
  if (top(32) === BIG(0x20010db8)) return "documentation";
  if (n >> BIG(32) === BIG(0xffff)) return "mapped";
  return "global";
}

/** "192.168.1.10/24", "10.0.0.1 255.255.255.0", "2001:db8::1/48"; no prefix = a single address (/32 or /128). */
export function subnet(input: string): Subnet {
  const s = input.trim();
  let addr = s;
  let pfx: string | undefined;
  const slash = s.indexOf("/");
  if (slash >= 0) {
    addr = s.slice(0, slash);
    pfx = s.slice(slash + 1).trim();
  } else if (/\s/.test(s)) {
    [addr, pfx] = s.split(/\s+/);
  }
  const v6 = addr.includes(":");
  const bits = v6 ? 128 : 32;
  const n = v6 ? parseIPv6(addr) : parseIPv4(addr);
  let prefix: number;
  if (pfx === undefined) prefix = bits;
  else if (/^\d{1,3}$/.test(pfx)) prefix = Number(pfx);
  else if (!v6) prefix = maskToPrefix(parseIPv4(pfx));
  else throw new Error("prefix");
  if (prefix < 0 || prefix > bits) throw new Error("prefix");
  const all = (ONE << BIG(bits)) - ONE;
  const hostBits = BIG(bits - prefix);
  const mask = (all >> hostBits) << hostBits;
  const network = n & mask;
  const last = network | (all ^ mask);
  const total = ONE << hostBits;
  const fmt = v6 ? formatIPv6 : formatIPv4;
  let firstHost = network;
  let lastHost = last;
  let hosts = total;
  if (!v6 && prefix <= 30) {
    firstHost = network + ONE;
    lastHost = last - ONE;
    hosts = total - BIG(2);
  } // /31 (RFC 3021) and /32 use every address
  return {
    version: v6 ? 6 : 4,
    prefix,
    address: fmt(n),
    network: fmt(network),
    last: fmt(last),
    mask: v6 ? `/${prefix}` : formatIPv4(mask),
    wildcard: v6 ? undefined : formatIPv4(all ^ mask),
    firstHost: fmt(firstHost),
    lastHost: fmt(lastHost),
    total,
    hosts,
    expanded: v6 ? expandIPv6(n) : undefined,
    kind: v6 ? kind6(n) : kind4(n),
  };
}

export function maskToPrefix(mask: bigint): number {
  const bin = mask.toString(2).padStart(32, "0");
  if (!/^1*0*$/.test(bin)) throw new Error("mask");
  return bin.indexOf("0") < 0 ? 32 : bin.indexOf("0");
}

/** 1234567 -> "1,234,567"; powers of two beyond 2^53 stay exact. */
export function groupBig(n: bigint): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
