import iconHush from "@/assets/icon-hush.jpg";
import iconCalculator from "@/assets/icon-calculator.jpg";
import iconDigital from "@/assets/icon-digital-clock.jpg";
import iconClassic from "@/assets/icon-classic-clock.jpg";

export type ThemePref = "light" | "dark" | "system";
const KEY = "hush-theme";

export function resolveDark(pref: ThemePref): boolean {
  if (pref === "dark") return true;
  if (pref === "light") return false;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(pref: ThemePref) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", resolveDark(pref));
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* ignore */
  }
}

export function storedTheme(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    /* ignore */
  }
  return "system";
}

export const APP_ICONS = {
  hush: { label: "Hush", src: iconHush, title: "Hush", name: "Hush", notice: "You have a new notification" },
  calculator: { label: "Calculator", src: iconCalculator, title: "Calculator", name: "Calculator", notice: "New result saved" },
  digital_clock: { label: "Digital clock", src: iconDigital, title: "Clock", name: "Clock", notice: "Reminder" },
  classic_clock: { label: "Classic clock", src: iconClassic, title: "Clock", name: "Clock", notice: "Reminder" },
} as const;
export type AppIconKey = keyof typeof APP_ICONS;

const ICON_KEY = "hush-icon";

/** Files under /public that phones use when the app is added to the home screen. */
export function iconFiles(key: AppIconKey) {
  return {
    manifest: `/manifests/${key}.webmanifest`,
    favicon: `/icons/${key}-64.png`,
    touchIcon: `/icons/${key}-180.png`,
    preview: `/icons/${key}-192.png`,
  };
}

/**
 * What a phone notification shows for a new message. It always looks like an alert from the
 * disguise app (name, icon and a neutral line) and never contains the sender or message text,
 * so someone glancing at the lock screen can't tell it's a chat.
 */
export function secretNotification(key: AppIconKey | string | null | undefined) {
  const k: AppIconKey = key && key in APP_ICONS ? (key as AppIconKey) : "hush";
  const icon = APP_ICONS[k];
  return { title: icon.name, body: icon.notice, icon: iconFiles(k).preview, tag: "update" };
}

function headEl<T extends HTMLElement>(selector: string, create: () => T): T {
  let el = document.head.querySelector<T>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  return el;
}

function setLink(rel: string, href: string, type?: string) {
  const link = headEl<HTMLLinkElement>(`link[rel="${rel}"]`, () => {
    const l = document.createElement("link");
    l.rel = rel;
    return l;
  });
  if (type) link.type = type;
  if (link.getAttribute("href") !== href) link.href = href;
}

function setMeta(name: string, content: string) {
  const meta = headEl<HTMLMetaElement>(`meta[name="${name}"]`, () => {
    const m = document.createElement("meta");
    m.name = name;
    return m;
  });
  meta.content = content;
}

/**
 * Tab icon + the name/icon a phone uses for "Add to Home screen" / "Install app".
 * An icon that is already on the home screen keeps its old look until it is re-added.
 */
export function applyAppIcon(key: AppIconKey, disguised: boolean) {
  if (typeof document === "undefined") return;
  const k: AppIconKey = key in APP_ICONS ? key : "hush";
  const icon = APP_ICONS[k];
  const files = iconFiles(k);
  setLink("icon", files.favicon, "image/png");
  setLink("apple-touch-icon", files.touchIcon);
  setLink("manifest", files.manifest);
  setMeta("apple-mobile-web-app-title", icon.name);
  setMeta("application-name", icon.name);
  if (disguised) document.title = icon.title;
  try {
    localStorage.setItem(ICON_KEY, k);
  } catch {
    /* ignore */
  }
}

export function storedIcon(): AppIconKey {
  try {
    const v = localStorage.getItem(ICON_KEY) as AppIconKey | null;
    if (v && v in APP_ICONS) return v;
  } catch {
    /* ignore */
  }
  return "hush";
}
