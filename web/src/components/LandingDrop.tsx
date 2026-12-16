"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// The whole landing page is a drop zone: drop (or paste, Ctrl+V) files anywhere and the web app opens with them, in the same
// tab. The File objects go through this browser's IndexedDB (lib/handoff.ts) and are deleted by the app at once: nothing is
// uploaded. Small on purpose: no engine, no conversion code on the landing page.
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { HANDOFF_PARAM, stageFiles } from "@/lib/handoff";

function hasFiles(dt: DataTransfer | null): boolean {
  return !!dt && [...dt.types].includes("Files");
}

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el?.tagName && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

export function LandingDrop() {
  const t = useTranslations("ux.drop");
  const locale = useLocale();
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);

  useEffect(() => {
    let depth = 0;
    const open = async (files: File[]) => {
      if (busy.current || files.length === 0) return;
      busy.current = true;
      const app = `/${locale}/app`;
      try {
        await stageFiles(files);
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose: each page has its own CSP
        window.location.assign(`${app}?${HANDOFF_PARAM}=1`);
      } catch {
        busy.current = false;
        setOver(false);
        setError(t("failed"));
      }
    };
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth++;
      setOver(true);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth = 0;
      void open([...(e.dataTransfer?.files ?? [])]);
    };
    const onPaste = (e: ClipboardEvent) => {
      if (typing(e.target)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      setOver(true);
      void open(files);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, [locale, t]);

  return (
    <>
      {over ? (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-bg/70 p-6 backdrop-blur-md" data-testid="landing-drop" aria-hidden="true">
          <div className="palette-in grid justify-items-center gap-3 rounded-4xl border-2 border-dashed border-primary bg-surface px-10 py-12 text-center shadow-soft">
            <svg viewBox="0 0 24 24" className="size-12 text-primary" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
            </svg>
            <p className="text-3xl font-bold tracking-tight">{t("title")}</p>
            <p className="flex items-center gap-2 font-medium text-muted">
              <span className="size-2 rounded-full bg-ok" />
              {t("sub")}
            </p>
          </div>
        </div>
      ) : null}
      <div role="status" aria-live="polite" className={error ? "fixed inset-x-0 bottom-6 z-50 grid place-items-center px-4" : "sr-only"} data-testid="landing-drop-status">
        {error ? <span className="glass rounded-full px-5 py-2.5 text-sm font-bold shadow-xl">{error}</span> : null}
      </div>
    </>
  );
}
