import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { unwrap, type Profile } from "@/lib/api";

export type StatusUpdate = Database["public"]["Tables"]["status_updates"]["Row"];

export type StatusGroup = {
  owner: Pick<Profile, "id" | "username" | "display_name" | "avatar_url">;
  items: StatusUpdate[];
  /** ids of statuses the current user has already viewed */
  viewed: Set<string>;
  latestAt: string;
};

export const STATUS_BACKGROUNDS = [
  { id: "jade", label: "Jade", className: "bg-status-jade" },
  { id: "periwinkle", label: "Periwinkle", className: "bg-status-periwinkle" },
  { id: "peach", label: "Peach", className: "bg-status-peach" },
  { id: "rose", label: "Rose", className: "bg-status-rose" },
  { id: "plum", label: "Plum", className: "bg-status-plum" },
  { id: "slate", label: "Slate", className: "bg-status-slate" },
] as const;

export type StatusBg = (typeof STATUS_BACKGROUNDS)[number]["id"];

export function statusBgClass(id: string): string {
  return STATUS_BACKGROUNDS.find((b) => b.id === id)?.className ?? STATUS_BACKGROUNDS[0].className;
}

export const statusKeys = {
  all: ["statuses"] as const,
  views: (statusId: string) => ["status-views", statusId] as const,
};

/** All unexpired statuses visible to me (mine + accepted contacts), grouped by owner. */
export const statusesQuery = (me: string) =>
  queryOptions({
    queryKey: statusKeys.all,
    queryFn: async (): Promise<StatusGroup[]> => {
      const rows = unwrap(
        await supabase.from("status_updates").select("*").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: true }),
      );
      if (!rows.length) return [];
      const ownerIds = Array.from(new Set(rows.map((r) => r.user_id)));
      const profiles = unwrap(await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", ownerIds));
      const pmap = new Map(profiles.map((p) => [p.id, p]));
      const views = unwrap(await supabase.from("status_views").select("status_id").eq("viewer_id", me));
      const viewed = new Set(views.map((v) => v.status_id));

      const groups = new Map<string, StatusGroup>();
      for (const row of rows) {
        const owner = pmap.get(row.user_id);
        if (!owner) continue;
        let g = groups.get(row.user_id);
        if (!g) {
          g = { owner, items: [], viewed, latestAt: row.created_at };
          groups.set(row.user_id, g);
        }
        g.items.push(row);
        g.latestAt = row.created_at;
      }
      // Mine first, then unviewed groups, then viewed — each newest-first by latest status
      const all = Array.from(groups.values());
      const mine = all.filter((g) => g.owner.id === me);
      const others = all.filter((g) => g.owner.id !== me);
      const unviewed = others.filter((g) => g.items.some((s) => !viewed.has(s.id)));
      const seen = others.filter((g) => !g.items.some((s) => !viewed.has(s.id)));
      const byLatest = (a: StatusGroup, b: StatusGroup) => b.latestAt.localeCompare(a.latestAt);
      return [...mine, ...unviewed.sort(byLatest), ...seen.sort(byLatest)];
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

/** Viewers of one of my statuses (for the "seen by" list). */
export const statusViewersQuery = (statusId: string) =>
  queryOptions({
    queryKey: statusKeys.views(statusId),
    queryFn: async () => {
      const rows = unwrap(
        await supabase.from("status_views").select("viewer_id, viewed_at").eq("status_id", statusId).order("viewed_at", { ascending: false }),
      );
      if (!rows.length) return [];
      const ids = rows.map((r) => r.viewer_id);
      const profiles = unwrap(await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", ids));
      const pmap = new Map(profiles.map((p) => [p.id, p]));
      return rows.map((r) => ({ ...r, profile: pmap.get(r.viewer_id) ?? null }));
    },
    staleTime: 15_000,
  });

export async function postStatus(me: string, input: { caption?: string; bg?: StatusBg; photo?: File }): Promise<void> {
  let media_path: string | null = null;
  if (input.photo) {
    if (!input.photo.type.startsWith("image/")) throw new Error("Please choose an image");
    const ext = input.photo.type === "image/png" ? "png" : "jpg";
    media_path = `${me}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("statuses").upload(media_path, input.photo, { contentType: input.photo.type });
    if (error) throw error;
  }
  const { error } = await supabase.from("status_updates").insert({
    user_id: me,
    caption: input.caption?.trim() || null,
    media_path,
    bg_color: input.bg ?? "jade",
  });
  if (error) {
    if (media_path) await supabase.storage.from("statuses").remove([media_path]);
    throw error;
  }
}

export async function deleteStatus(status: StatusUpdate): Promise<void> {
  const { error } = await supabase.from("status_updates").delete().eq("id", status.id);
  if (error) throw error;
  if (status.media_path) await supabase.storage.from("statuses").remove([status.media_path]);
}

export async function markStatusViewed(statusId: string, me: string): Promise<void> {
  const { error } = await supabase.from("status_views").upsert({ status_id: statusId, viewer_id: me }, { onConflict: "status_id,viewer_id", ignoreDuplicates: true });
  if (error) throw error;
}
