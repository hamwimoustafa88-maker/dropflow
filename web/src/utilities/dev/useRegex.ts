"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Runs runRegex in a fresh Web Worker per change (debounced) and stops it after a time limit, so a runaway pattern never
// freezes the page. Falls back to the page itself only where workers are missing (very old browsers).
import { useEffect, useState } from "react";
import { runRegex, type RegexRun } from "./regex-run";

export const REGEX_TIME_LIMIT_MS = 2000;

export type RegexState = { status: "idle" | "running" } | { status: "done"; run: RegexRun } | { status: "timeout" };

export function useRegex(pattern: string, flags: string, text: string, replacement?: string): RegexState {
  const [state, setState] = useState<RegexState>({ status: "idle" });
  useEffect(() => {
    let worker: Worker | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const start = setTimeout(() => {
      if (typeof Worker === "undefined") {
        setState({ status: "done", run: runRegex(pattern, flags, text, replacement) });
        return;
      }
      setState({ status: "running" });
      worker = new Worker(new URL("./regex.worker.ts", import.meta.url), { type: "module", name: "dropflow-regex" });
      worker.onmessage = (e: MessageEvent<RegexRun>) => {
        clearTimeout(timer);
        worker?.terminate();
        if (!cancelled) setState({ status: "done", run: e.data });
      };
      worker.postMessage({ pattern, flags, text, replacement });
      timer = setTimeout(() => {
        worker?.terminate();
        if (!cancelled) setState({ status: "timeout" });
      }, REGEX_TIME_LIMIT_MS);
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(start);
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [pattern, flags, text, replacement]);
  return state;
}
