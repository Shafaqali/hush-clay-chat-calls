import { format, isToday, isYesterday, differenceInCalendarDays } from "date-fns";

export function chatTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isToday(d)) return format(d, "HH:mm");
  if (isYesterday(d)) return "Yesterday";
  if (differenceInCalendarDays(new Date(), d) < 7) return format(d, "EEE");
  return format(d, "dd/MM/yy");
}

export function bubbleTime(iso: string): string {
  return format(new Date(iso), "HH:mm");
}

export function dayLabel(iso: string): string {
  const d = new Date(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  if (differenceInCalendarDays(new Date(), d) < 7) return format(d, "EEEE");
  return format(d, "d MMMM yyyy");
}

export function lastSeenLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isToday(d)) return `last seen today at ${format(d, "HH:mm")}`;
  if (isYesterday(d)) return `last seen yesterday at ${format(d, "HH:mm")}`;
  return `last seen ${format(d, "d MMM")} at ${format(d, "HH:mm")}`;
}

export function fileSize(bytes: number | null | undefined): string {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function duration(ms: number | null | undefined): string {
  const s = Math.max(0, Math.round((ms ?? 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function messagePreview(type: string | null, content: string | null, deleted: boolean | null): string {
  if (deleted) return "This message was deleted";
  switch (type) {
    case "image": return content ? `📷 ${content}` : "📷 Photo";
    case "video": return content ? `🎥 ${content}` : "🎥 Video";
    case "audio": return "🎤 Voice message";
    case "file": return content ? `📄 ${content}` : "📄 Document";
    default: return content ?? "";
  }
}

export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return "You're offline. Check your connection and try again.";
  return msg || "Something went wrong";
}
