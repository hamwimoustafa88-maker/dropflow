// SPDX-License-Identifier: GPL-3.0-or-later
// Builds a curl command line from a form. It only writes text: this page never sends the request.

export type CurlShell = "posix" | "powershell"; // cmd.exe is not offered: % and ! cannot be quoted reliably there
export type CurlAuth = { kind: "none" } | { kind: "basic"; user: string; password: string } | { kind: "bearer"; token: string };

export type CurlSpec = {
  method: string;
  url: string;
  headers: string; // one "Name: value" per line
  body: string;
  bodyType: "none" | "json" | "form" | "raw";
  auth: CurlAuth;
  followRedirects: boolean;
  includeHeaders: boolean;
  compressed: boolean;
  insecure: boolean;
  timeout: number; // seconds, 0 = none
};

/** Quotes one argument for the chosen shell so it reaches curl unchanged. */
export function quoteArg(s: string, shell: CurlShell): string {
  if (shell === "posix") return /^[A-Za-z0-9_\-.,/:=@%+]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
  // PowerShell: single quotes are literal; a quote inside is doubled. Double quotes inside are escaped for curl.exe's own
  // argument parser, which PowerShell 5 passes through unescaped.
  return /^[A-Za-z0-9_\-.,/:=@%+]+$/.test(s) ? s : `'${s.replace(/'/g, "''").replace(/"/g, '\\"')}'`;
}

export function headerLines(text: string): [string, string][] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(":");
      return i < 0 ? [l, ""] : [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    });
}

export function buildCurl(spec: CurlSpec, shell: CurlShell, multiline = true): string {
  const args: string[] = [];
  const q = (s: string) => quoteArg(s, shell);
  const method = spec.method.toUpperCase();
  const hasBody = spec.bodyType !== "none" && spec.body !== "";
  if (method === "HEAD") args.push("-I"); // -X HEAD would make curl wait for a body that never comes
  else if (method !== "GET" || hasBody) {
    if (!(method === "POST" && hasBody)) args.push(`-X ${q(method)}`); // --data already means POST
  }
  const headers = headerLines(spec.headers);
  const has = (name: string) => headers.some(([h]) => h.toLowerCase() === name);
  if (hasBody && spec.bodyType === "json" && !has("content-type")) headers.push(["Content-Type", "application/json"]);
  if (spec.auth.kind === "bearer" && !has("authorization")) headers.push(["Authorization", `Bearer ${spec.auth.token}`]);
  for (const [h, v] of headers) args.push(`-H ${q(`${h}: ${v}`)}`);
  if (spec.auth.kind === "basic") args.push(`-u ${q(`${spec.auth.user}:${spec.auth.password}`)}`);
  if (hasBody) {
    if (spec.bodyType === "form") {
      for (const line of spec.body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) args.push(`--data-urlencode ${q(line)}`);
    } else args.push(`--data-raw ${q(spec.body)}`);
  }
  if (spec.followRedirects) args.push("-L");
  if (spec.includeHeaders) args.push("-i");
  if (spec.compressed) args.push("--compressed");
  if (spec.insecure) args.push("-k");
  if (spec.timeout > 0) args.push(`--max-time ${Math.floor(spec.timeout)}`);
  const exe = shell === "posix" ? "curl" : "curl.exe"; // PowerShell 5 has a "curl" alias for Invoke-WebRequest
  const all = [exe, ...args, q(spec.url.trim())];
  if (!multiline) return all.join(" ");
  const cont = shell === "posix" ? " \\" : " `";
  return all.join(`${cont}\n  `);
}
