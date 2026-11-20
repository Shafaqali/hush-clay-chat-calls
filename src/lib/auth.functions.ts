import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

function publishableClient() {
  const url = process.env["SUPABASE_URL"]!;
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

/** Sign in with a username: the email is resolved on the server and never sent to the browser. */
export const signInWithUsername = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ username: z.string().trim().min(3).max(21), password: z.string().min(1).max(200) }).parse(d),
  )
  .handler(async ({ data }) => {
    const generic = { ok: false as const, error: "Incorrect username or password" };
    const username = data.username.replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return generic;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prof } = await supabaseAdmin.from("profiles").select("id").eq("username", username).maybeSingle();
    if (!prof) return generic;
    const { data: u } = await supabaseAdmin.auth.admin.getUserById(prof.id);
    const email = u?.user?.email;
    if (!email) return generic;
    const { data: s, error } = await publishableClient().auth.signInWithPassword({ email, password: data.password });
    if (error || !s.session) {
      if (error && /not confirmed/i.test(error.message)) {
        return { ok: false as const, error: "Please confirm your email first — check your inbox." };
      }
      return generic;
    }
    return { ok: true as const, access_token: s.session.access_token, refresh_token: s.session.refresh_token };
  });

/** Forgot-PIN recovery: re-verify the account password, then set a new PIN. */
export const resetPinWithPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ password: z.string().min(1).max(200), pin: z.string().regex(/^\d{4,8}$/) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const email = (context.claims as { email?: string }).email;
    if (!email) return { ok: false as const, error: "Your account has no email address" };
    const client = publishableClient();
    const { error } = await client.auth.signInWithPassword({ email, password: data.password });
    if (error) return { ok: false as const, error: "Incorrect password" };
    await client.auth.signOut({ scope: "local" });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: e2 } = await supabaseAdmin.rpc("admin_reset_pin", { p_user: context.userId, p_new: data.pin });
    if (e2) return { ok: false as const, error: "Could not reset your PIN" };
    return { ok: true as const };
  });

/** Permanently delete the caller's account and everything attached to it. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ password: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const email = (context.claims as { email?: string }).email;
    if (!email) return { ok: false as const, error: "Your account has no email address" };
    const client = publishableClient();
    const { error } = await client.auth.signInWithPassword({ email, password: data.password });
    if (error) return { ok: false as const, error: "Incorrect password" };
    await client.auth.signOut({ scope: "local" });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: files } = await supabaseAdmin.storage.from("avatars").list(context.userId, { limit: 100 });
    if (files?.length) {
      await supabaseAdmin.storage.from("avatars").remove(files.map((f) => `${context.userId}/${f.name}`));
    }
    const { error: delErr } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (delErr) return { ok: false as const, error: "Could not delete your account" };
    return { ok: true as const };
  });
