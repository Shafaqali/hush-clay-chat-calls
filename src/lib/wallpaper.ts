import { useCallback, useEffect, useState } from "react";

export type PresetWallpaper = "pattern" | "plain" | "dusk" | "mint";
export const PRESET_WALLPAPERS: readonly PresetWallpaper[] = ["pattern", "plain", "dusk", "mint"] as const;

export interface ChatWallpaperValue {
  kind: "preset" | "image";
  value: string;
}

const CHAT_KEY = (id: string) => `hush:wallpaper:chat:${id}`;
const DEFAULT_IMAGE_KEY = "hush:wallpaper:default-image";
const EVENT = "hush:wallpaper-change";

function notify() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export function getChatWallpaper(conversationId: string): ChatWallpaperValue | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CHAT_KEY(conversationId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ChatWallpaperValue>;
    if ((parsed.kind === "preset" || parsed.kind === "image") && typeof parsed.value === "string" && parsed.value) {
      return { kind: parsed.kind, value: parsed.value };
    }
    return null;
  } catch {
    return null;
  }
}

export function setChatWallpaper(conversationId: string, wp: ChatWallpaperValue | null) {
  if (typeof window === "undefined") return;
  if (!wp) {
    window.localStorage.removeItem(CHAT_KEY(conversationId));
  } else {
    window.localStorage.setItem(CHAT_KEY(conversationId), JSON.stringify(wp));
  }
  notify();
}

export function getDefaultCustomWallpaper(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(DEFAULT_IMAGE_KEY);
  } catch {
    return null;
  }
}

export function setDefaultCustomWallpaper(dataUrl: string | null) {
  if (typeof window === "undefined") return;
  if (!dataUrl) {
    window.localStorage.removeItem(DEFAULT_IMAGE_KEY);
  } else {
    window.localStorage.setItem(DEFAULT_IMAGE_KEY, dataUrl);
  }
  notify();
}

/** Compresses an uploaded image to a reasonable size for fast localStorage wallpaper rendering. */
export async function compressWallpaperFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file.");
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not load that image."));
      el.src = url;
    });
    const maxDim = 1080;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function useChatWallpaper(conversationId: string) {
  const [wp, setWp] = useState<ChatWallpaperValue | null>(null);
  const [defaultImg, setDefaultImg] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setWp(getChatWallpaper(conversationId));
    setDefaultImg(getDefaultCustomWallpaper());
  }, [conversationId]);

  useEffect(() => {
    refresh();
    window.addEventListener(EVENT, refresh);
    return () => window.removeEventListener(EVENT, refresh);
  }, [refresh]);

  return { chatWallpaper: wp, defaultCustomWallpaper: defaultImg };
}

export function useDefaultCustomWallpaper() {
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    const refresh = () => setImg(getDefaultCustomWallpaper());
    refresh();
    window.addEventListener(EVENT, refresh);
    return () => window.removeEventListener(EVENT, refresh);
  }, []);
  return img;
}