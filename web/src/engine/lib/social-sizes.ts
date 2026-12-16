// SPDX-License-Identifier: GPL-3.0-or-later
// Picture sizes of the social-media presets (the same list as the Windows presets in src/DropFlow.Core/Automation/Recipes.cs).

export interface SocialSize {
  id: string;
  width: number;
  height: number;
}

export const SOCIAL_SIZES: readonly SocialSize[] = [
  { id: "youtube-thumbnail", width: 1280, height: 720 },
  { id: "open-graph", width: 1200, height: 630 },
  { id: "instagram-post", width: 1080, height: 1080 },
  { id: "instagram-portrait", width: 1080, height: 1350 },
  { id: "instagram-story", width: 1080, height: 1920 },
  { id: "x-header", width: 1500, height: 500 },
  { id: "linkedin-banner", width: 1584, height: 396 },
  { id: "whatsapp-status", width: 1080, height: 1920 },
];

export function socialSize(id: string): SocialSize | undefined {
  return SOCIAL_SIZES.find((s) => s.id === id);
}

/** Where a picture lands inside a width x height box when it is fitted (pad): centred, never cropped. */
export function padRect(srcW: number, srcH: number, w: number, h: number): { x: number; y: number; width: number; height: number } {
  const k = Math.min(w / srcW, h / srcH);
  const width = Math.min(w, Math.max(1, Math.round(srcW * k)));
  const height = Math.min(h, Math.max(1, Math.round(srcH * k)));
  return { x: Math.floor((w - width) / 2), y: Math.floor((h - height) / 2), width, height };
}
