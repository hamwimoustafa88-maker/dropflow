// SPDX-License-Identifier: GPL-3.0-or-later
// Worker side of the regex runner: the page terminates it if a pattern runs too long (catastrophic backtracking).
import { runRegex } from "./regex-run";

type Job = { pattern: string; flags: string; text: string; replacement?: string };

self.onmessage = (e: MessageEvent<Job>) => {
  const { pattern, flags, text, replacement } = e.data;
  (self as unknown as Worker).postMessage(runRegex(pattern, flags, text, replacement));
};
