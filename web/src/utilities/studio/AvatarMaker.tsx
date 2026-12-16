"use client";
// SPDX-License-Identifier: GPL-3.0-or-later
// Round profile pictures: open a photo, zoom and move it inside the circle (drag or arrow keys), optional ring, PNG with a
// transparent outside. The photo is read by the browser and never uploaded.
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { saveBlob, ToolPanel } from "../ui";
import { canvasBlob, coverRect } from "./canvas";
import { parseColor, toRgbString } from "./color";
import { ColorInput } from "./ColorInput";
import { Button, SelectField } from "./kit";

interface View {
  zoom: number;
  /** offset of the picture centre, in parts of the circle's size */
  dx: number;
  dy: number;
  ring: number;
  ringColor: string;
  fill: string;
  useFill: boolean;
}

export function drawAvatar(c: HTMLCanvasElement, img: ImageBitmap, size: number, v: View) {
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  if (v.useFill) {
    ctx.fillStyle = toRgbString(parseColor(v.fill) ?? { r: 255, g: 255, b: 255, a: 1 });
    ctx.fillRect(0, 0, size, size);
  }
  const [sx, sy, sw, sh] = coverRect(img.width, img.height, size, size);
  const z = v.zoom;
  const w = size * z, h = size * z;
  ctx.drawImage(img, sx, sy, sw, sh, (size - w) / 2 + v.dx * size, (size - h) / 2 + v.dy * size, w, h);
  ctx.restore();
  if (v.ring > 0) {
    const r = (size * v.ring) / 100;
    ctx.lineWidth = r;
    ctx.strokeStyle = toRgbString(parseColor(v.ringColor) ?? { r: 0, g: 0, b: 0, a: 1 });
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - r / 2, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export default function AvatarMaker() {
  const t = useTranslations("utilities.avatar-maker");
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [size, setSize] = useState("512");
  const [v, setV] = useState<View>({ zoom: 1, dx: 0, dy: 0, ring: 0, ringColor: "#5b4fd0", fill: "#ffffff", useFill: false });
  const [error, setError] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const set = (p: Partial<View>) => setV((x) => ({ ...x, ...p }));

  useEffect(() => {
    if (img && canvas.current) drawAvatar(canvas.current, img, Number(size), v);
  }, [img, size, v]);

  return (
    <ToolPanel>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-semibold">{t("picture")}</span>
        <input
          type="file"
          accept="image/*"
          className="text-sm"
          data-testid="avatar-file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              setImg(await createImageBitmap(f));
              setError(false);
              set({ zoom: 1, dx: 0, dy: 0 });
            } catch {
              setError(true);
            }
          }}
        />
      </label>
      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-warn">
          {t("unreadable")}
        </p>
      ) : null}
      {img ? (
        <div className="mt-5 grid gap-6 md:grid-cols-[18rem_1fr]">
          <canvas
            ref={canvas}
            tabIndex={0}
            aria-label={t("canvasLabel")}
            className="aspect-square w-72 cursor-grab touch-none rounded-full border border-border bg-surface-2"
            data-testid="avatar-canvas"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, dx: v.dx, dy: v.dy };
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const box = e.currentTarget.getBoundingClientRect().width;
              set({ dx: drag.current.dx + (e.clientX - drag.current.x) / box, dy: drag.current.dy + (e.clientY - drag.current.y) / box });
            }}
            onPointerUp={() => (drag.current = null)}
            onKeyDown={(e) => {
              const step = 0.02;
              const k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
              if (k) {
                e.preventDefault();
                set({ dx: v.dx + k[0], dy: v.dy + k[1] });
              }
            }}
          />
          <div className="grid content-start gap-4">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-semibold">
                {t("zoom")}: <span dir="ltr">{Math.round(v.zoom * 100)}%</span>
              </span>
              <input type="range" min={100} max={400} value={Math.round(v.zoom * 100)} onChange={(e) => set({ zoom: Number(e.target.value) / 100 })} className="accent-primary" data-testid="avatar-zoom" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-semibold">
                {t("ring")}: <span dir="ltr">{v.ring}%</span>
              </span>
              <input type="range" min={0} max={10} value={v.ring} onChange={(e) => set({ ring: Number(e.target.value) })} className="accent-primary" />
            </label>
            {v.ring > 0 ? <ColorInput label={t("ringColor")} value={v.ringColor} onChange={(x) => set({ ringColor: x })} /> : null}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={v.useFill} onChange={(e) => set({ useFill: e.target.checked })} />
              {t("fill")}
            </label>
            {v.useFill ? <ColorInput label={t("fillColor")} value={v.fill} onChange={(x) => set({ fill: x })} /> : null}
            <SelectField
              label={t("size")}
              value={size}
              onChange={setSize}
              options={["256", "400", "512", "800", "1024"].map((s) => [s, `${s} × ${s}`] as const)}
              testId="avatar-size"
            />
            <p className="text-xs text-muted">{t("hint")}</p>
            <div className="flex flex-wrap gap-3">
              <Button primary onClick={async () => canvas.current && saveBlob(await canvasBlob(canvas.current), `avatar-${size}.png`)} testId="avatar-png">
                {t("png")}
              </Button>
              <Button onClick={() => set({ zoom: 1, dx: 0, dy: 0 })}>{t("center")}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </ToolPanel>
  );
}
