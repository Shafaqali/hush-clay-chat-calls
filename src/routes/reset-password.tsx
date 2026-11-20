import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogoMark } from "@/components/hush/Logo";
import { passwordStrength } from "@/lib/validation";
import { friendlyError } from "@/lib/format";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Set a new password — Hush" },
      { name: "description", content: "Choose a new password for your Hush account." },
      { property: "og:title", content: "Set a new password — Hush" },
      { property: "og:description", content: "Choose a new password for your Hush account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState<"wait" | "ok" | "invalid">("wait");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const isRecovery = window.location.hash.includes("type=recovery") || window.location.search.includes("type=recovery") || window.location.search.includes("code=");
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady("ok");
    });
    const t = setTimeout(async () => {
      const { data: s } = await supabase.auth.getSession();
      setReady((r) => (r === "ok" ? r : s.session && isRecovery ? "ok" : s.session ? "ok" : "invalid"));
    }, 800);
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(t);
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const s = passwordStrength(pw);
    if (!s.ok) return setErr(s.hint ?? "Choose a stronger password");
    if (pw !== pw2) return setErr("Passwords don't match");
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) return setErr(error.message);
      navigate({ to: "/lock", replace: true });
    } catch (e2) {
      setErr(friendlyError(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-frame overflow-y-auto px-6 pt-16">
      <div className="flex flex-col items-center text-center">
        <LogoMark size={64} />
        <h1 className="mt-5 font-display text-xl font-semibold">Set a new password</h1>
      </div>
      {ready === "wait" && <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" />}
      {ready === "invalid" && (
        <div className="mt-8 text-center text-sm text-muted-foreground">
          This reset link is invalid or has expired.
          <Button variant="soft" size="xl" className="mt-6 w-full" onClick={() => navigate({ to: "/auth", search: { mode: "forgot" } })}>
            Request a new link
          </Button>
        </div>
      )}
      {ready === "ok" && (
        <form onSubmit={submit} className="mt-8 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pw">New password</Label>
            <Input id="pw" type="password" autoComplete="new-password" className="h-12" value={pw} onChange={(e) => setPw(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw2">Confirm new password</Label>
            <Input id="pw2" type="password" autoComplete="new-password" className="h-12" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <Button type="submit" size="xl" className="w-full" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Save password
          </Button>
        </form>
      )}
    </div>
  );
}
