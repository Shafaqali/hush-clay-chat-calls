import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Settings = Database["public"]["Tables"]["user_settings"]["Row"];
export type Message = Database["public"]["Tables"]["messages"]["Row"];
export type Reaction = Database["public"]["Tables"]["message_reactions"]["Row"];
export type ChatRow = Database["public"]["Functions"]["get_chat_list"]["Returns"][number];
export type NotificationRow = Database["public"]["Tables"]["user_notifications"]["Row"];

export type PinStatus = { has_pin: boolean; pin_length: number | null; locked_until: string | null };
export type PinResult = { ok: boolean; reason?: "wrong" | "locked" | "no_pin" | "invalid"; attempts_left?: number; locked_until?: string | null };

export function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export const qk = {
  profile: (id: string) => ["profile", id] as const,
  settings: (id: string) => ["settings", id] as const,
  pin: (id: string) => ["pin-status", id] as const,
  chats: ["chats"] as const,
  chat: (id: string) => ["chat", id] as const,
  requests: ["requests"] as const,
  notifications: ["notifications"] as const,
  blocked: ["blocked"] as const,
  calls: ["calls"] as const,
};

export const profileQuery = (id: string) =>
  queryOptions({
    queryKey: qk.profile(id),
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });

export const settingsQuery = (id: string) =>
  queryOptions({
    queryKey: qk.settings(id),
    queryFn: async (): Promise<Settings | null> => {
      const { data, error } = await supabase.from("user_settings").select("*").eq("user_id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
  });

export const pinStatusQuery = (id: string) =>
  queryOptions({
    queryKey: qk.pin(id),
    queryFn: async () => unwrap(await supabase.rpc("pin_status")) as unknown as PinStatus,
    staleTime: 0,
  });

export const chatsQuery = () =>
  queryOptions({
    queryKey: qk.chats,
    queryFn: async () => unwrap(await supabase.rpc("get_chat_list", {})) ?? [],
    staleTime: 10_000,
  });

export const chatQuery = (conversationId: string) =>
  queryOptions({
    queryKey: qk.chat(conversationId),
    queryFn: async () => {
      const rows = unwrap(await supabase.rpc("get_chat_list", { p_conversation: conversationId })) ?? [];
      return rows[0] ?? null;
    },
    staleTime: 5_000,
  });

export type RequestWithProfile = Database["public"]["Tables"]["contact_requests"]["Row"] & {
  other: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
};

export const requestsQuery = (me: string) =>
  queryOptions({
    queryKey: qk.requests,
    queryFn: async () => {
      const rows = unwrap(
        await supabase
          .from("contact_requests")
          .select("*")
          .or(`sender_id.eq.${me},receiver_id.eq.${me}`)
          .in("status", ["pending", "accepted"])
          .order("created_at", { ascending: false })
          .limit(200),
      );
      const ids = Array.from(new Set(rows.map((r) => (r.sender_id === me ? r.receiver_id : r.sender_id))));
      const profiles = ids.length
        ? unwrap(await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", ids))
        : [];
      const map = new Map(profiles.map((p) => [p.id, p]));
      return rows.map((r) => ({ ...r, other: map.get(r.sender_id === me ? r.receiver_id : r.sender_id) ?? null })) as RequestWithProfile[];
    },
    staleTime: 10_000,
  });

export const notificationsQuery = () =>
  queryOptions({
    queryKey: qk.notifications,
    queryFn: async () =>
      unwrap(await supabase.from("user_notifications").select("*").order("created_at", { ascending: false }).limit(100)),
    staleTime: 10_000,
  });

export const blockedQuery = (me: string) =>
  queryOptions({
    queryKey: qk.blocked,
    queryFn: async () => {
      const rows = unwrap(await supabase.from("blocked_users").select("*").eq("blocker_id", me));
      const ids = rows.map((r) => r.blocked_id);
      if (!ids.length) return [];
      return unwrap(await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", ids));
    },
  });

export function useSignedUrl(bucket: "avatars" | "chat-media" | "statuses", path: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ["signed", bucket, path],
    enabled: !!path && enabled,
    staleTime: 50 * 60_000,
    gcTime: 55 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path ?? "", 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

export async function rpcOrThrow<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

/** Downscale an image file to a JPEG blob (used for avatars). */
export async function resizeImage(file: File, max = 512, quality = 0.86): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process image"))), "image/jpeg", quality),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadAvatar(userId: string, file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image");
  const blob = await resizeImage(file);
  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg" });
  if (error) throw error;
  const { data: prev } = await supabase.from("profiles").select("avatar_url").eq("id", userId).maybeSingle();
  const { error: e2 } = await supabase.from("profiles").update({ avatar_url: path, updated_at: new Date().toISOString() }).eq("id", userId);
  if (e2) throw e2;
  if (prev?.avatar_url && prev.avatar_url !== path) {
    await supabase.storage.from("avatars").remove([prev.avatar_url]);
  }
  return path;
}

export type CallWithPeer = Database["public"]["Tables"]["calls"]["Row"] & {
  peer: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
};

export const callsQuery = (me: string) =>
  queryOptions({
    queryKey: qk.calls,
    queryFn: async (): Promise<CallWithPeer[]> => {
      const rows = unwrap(await supabase.from("calls").select("*").order("created_at", { ascending: false }).limit(100));
      const ids = Array.from(new Set(rows.map((c) => (c.caller_id === me ? c.callee_id : c.caller_id))));
      const profiles = ids.length
        ? unwrap(await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", ids))
        : [];
      const map = new Map(profiles.map((p) => [p.id, p]));
      return rows.map((c) => ({ ...c, peer: map.get(c.caller_id === me ? c.callee_id : c.caller_id) ?? null }));
    },
    staleTime: 10_000,
  });
