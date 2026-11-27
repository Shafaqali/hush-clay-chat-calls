import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { ArrowRight, Check, Eye, EyeOff, Loader2, MailCheck, ShieldCheck, X } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogoMark, Wordmark } from "@/components/hush/Logo";
import { signInWithUsername } from "@/lib/auth.functions";
import { isEmail, normalizeUsername, passwordStrength, validateUsername } from "@/lib/validation";
import { friendlyError } from "@/lib/format";
import { cn } from "@/lib/utils";

const search = z.object({ mode: z.enum(["signin", "signup", "forgot"]).optional() });

export const Route = createFileRoute("/auth")({
  validateSearch: search,
  head: () => ({
    meta: [
      { title: "Sign in — Hush" },
      { name: "description", content: "Sign in or create your private Hush account." },
      { property: "og:title", content: "Sign in — Hush" },
      { property: "og:description", content: "Sign in or create your private Hush account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { mode = "signin" } = Route.useSearch();
  const navigate = useNavigate();
  const [sentTo, setSentTo] = useState<{ kind: "verify" | "reset"; email: string } | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/lock", replace: true });
    });
  }, [navigate]);

  const setMode = (m: "signin" | "signup" | "forgot") => {
    setSentTo(null);
    navigate({ to: "/auth", search: { mode: m }, replace: true });
  };

  return (
    <div className="app-frame overflow-y-auto">
      <div className="auth-content flex min-h-full flex-col px-8 pb-8 pt-8">
        <div className="flex items-center gap-3 animate-slide-up">
          <LogoMark size={44} />
          <Wordmark className="text-2xl" />
          <ShieldCheck className="ml-auto h-5 w-5 text-primary" />
        </div>

        <div className="mb-7 mt-10 animate-slide-up">
          <h1 className="font-display text-3xl font-semibold leading-tight">{sentTo ? "You're almost there." : mode === "signup" ? "Your people. Your space." : mode === "forgot" ? "Let's get you back in." : "Good to see you."}</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{mode === "signup" ? "Create your Hush account." : mode === "forgot" ? "Reset your password to reconnect." : "Your conversations, just between you."}</p>
        </div>

        <div>
          {sentTo ? (
            <div className="py-2 text-center animate-pop-in">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-primary">
                <MailCheck className="h-7 w-7" />
              </div>
              <h2 className="mt-4 font-display text-lg font-semibold">Check your inbox</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {sentTo.kind === "verify"
                  ? `We sent a confirmation link to ${sentTo.email}. Open it to activate your account, then sign in.`
                  : `If an account exists for ${sentTo.email}, a password reset link is on its way.`}
              </p>
              <Button variant="soft" size="xl" className="mt-6 w-full" onClick={() => setMode("signin")}>
                Back to sign in
              </Button>
            </div>
          ) : mode === "signup" ? (
            <SignUpForm onSent={(email) => setSentTo({ kind: "verify", email })} />
          ) : mode === "forgot" ? (
            <ForgotForm onSent={(email) => setSentTo({ kind: "reset", email })} />
          ) : (
            <SignInForm onForgot={() => setMode("forgot")} />
          )}
        </div>

        {!sentTo && (
          <p className="mt-7 text-center text-sm text-muted-foreground">
            {mode === "signup" ? (
              <>
                Already have an account?{" "}
                <Button variant="link" type="button" className="h-auto p-0" onClick={() => setMode("signin")}>
                  Sign in
                </Button>
              </>
            ) : (
              <>
                New to Hush?{" "}
                <Button variant="link" type="button" className="h-auto p-0" onClick={() => setMode("signup")}>
                  Create an account
                </Button>
              </>
            )}
          </p>
        )}
        <div className="mt-auto flex items-center justify-center gap-2 pt-8 text-xs text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5 text-primary" /> Private conversations. Peace of mind.</div>
      </div>
    </div>
  );
}

function PasswordInput({ id, value, onChange, autoComplete }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} className="h-12 pr-11" required />
      <Button
        variant="ghost"
        size="icon"
        type="button"
        aria-label={show ? "Hide password" : "Show password"}
        onClick={() => setShow((s) => !s)}
        className="absolute right-1 top-1 h-10 w-10 text-muted-foreground"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </Button>
    </div>
  );
}

function SignInForm({ onForgot }: { onForgot: () => void }) {
  const navigate = useNavigate();
  const byUsername = useServerFn(signInWithUsername);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const id = identifier.trim();
      if (isEmail(id)) {
        const { error } = await supabase.auth.signInWithPassword({ email: id, password });
        if (error) {
          setErr(/not confirmed/i.test(error.message) ? "Please confirm your email first — check your inbox." : "Incorrect email or password");
          return;
        }
      } else {
        const res = await byUsername({ data: { username: id, password } });
        if (!res.ok) return setErr(res.error);
        const { error } = await supabase.auth.setSession({ access_token: res.access_token, refresh_token: res.refresh_token });
        if (error) return setErr("Could not sign you in. Try again.");
      }
      navigate({ to: "/lock", replace: true });
    } catch (e2) {
      setErr(friendlyError(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5 animate-slide-up">
      <div className="space-y-1.5">
        <Label htmlFor="identifier">Email or username</Label>
        <Input id="identifier" autoComplete="username" autoCapitalize="none" className="h-12" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="you@example.com or @username" required />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Button variant="link" type="button" onClick={onForgot} className="h-auto p-0 text-xs">
            Forgot password?
          </Button>
        </div>
        <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
      </div>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      <Button type="submit" size="xl" className="w-full" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : null} Sign in {!busy && <ArrowRight className="ml-1" />}
      </Button>
    </form>
  );
}

function SignUpForm({ onSent }: { onSent: (email: string) => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [avail, setAvail] = useState<"idle" | "checking" | "yes" | "no">("idle");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const uErr = username ? validateUsername(username) : null;
  const strength = passwordStrength(password);

  useEffect(() => {
    const u = normalizeUsername(username);
    if (!u || validateUsername(u)) return setAvail("idle");
    setAvail("checking");
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc("username_available", { p_username: u });
      setAvail(error ? "idle" : data ? "yes" : "no");
    }, 350);
    return () => clearTimeout(t);
  }, [username]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!name.trim()) return setErr("Enter your full name");
    if (uErr) return setErr(`Username: ${uErr}`);
    if (avail === "no") return setErr("That username is taken");
    if (!isEmail(email)) return setErr("Enter a valid email address");
    if (!strength.ok) return setErr(strength.hint ?? "Choose a stronger password");
    if (password !== confirm) return setErr("Passwords don't match");
    setBusy(true);
    try {
      const u = normalizeUsername(username);
      const { data: ok } = await supabase.rpc("username_available", { p_username: u });
      if (!ok) {
        setAvail("no");
        return setErr("That username is taken");
      }
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: window.location.origin, data: { username: u, display_name: name.trim() } },
      });
      if (error) {
        setErr(/registered|exists/i.test(error.message) ? "An account with this email already exists" : error.message);
        return;
      }
      if (data.user && data.user.identities && data.user.identities.length === 0) {
        setErr("An account with this email already exists");
        return;
      }
      if (data.session) navigate({ to: "/setup", replace: true });
      else onSent(email.trim());
    } catch (e2) {
      setErr(friendlyError(e2));
    } finally {
      setBusy(false);
    }
  };

  const bars = ["bg-destructive", "bg-destructive", "bg-calc-op", "bg-primary", "bg-success"];

  return (
    <form onSubmit={submit} className="space-y-4 animate-slide-up">
      <div className="space-y-1.5">
        <Label htmlFor="name">Full name</Label>
        <Input id="name" autoComplete="name" className="h-12" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="username">Username</Label>
        <div className="relative">
          <span className="absolute inset-y-0 left-3 flex items-center text-muted-foreground">@</span>
          <Input
            id="username"
            autoCapitalize="none"
            autoComplete="off"
            className="h-12 pl-7 pr-10"
            value={username}
            onChange={(e) => setUsername(e.target.value.replace(/^@/, "").toLowerCase())}
            maxLength={20}
            required
          />
          <span className="absolute inset-y-0 right-3 flex items-center">
            {avail === "checking" && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            {avail === "yes" && <Check className="h-4 w-4 text-success" aria-label="Available" />}
            {avail === "no" && <X className="h-4 w-4 text-destructive" aria-label="Taken" />}
          </span>
        </div>
        <p className={cn("text-xs", uErr || avail === "no" ? "text-destructive" : "text-muted-foreground")}>
          {uErr ?? (avail === "no" ? "That username is taken" : avail === "yes" ? "Available" : "3–20 letters, numbers or underscores")}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="email" className="h-12" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <p className="text-xs text-muted-foreground">Private — never shown to other people.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="new-password">Password</Label>
        <PasswordInput id="new-password" value={password} onChange={setPassword} autoComplete="new-password" />
        {password && (
          <div className="flex items-center gap-2 pt-1">
            <div className="flex flex-1 gap-1">
              {[1, 2, 3, 4].map((i) => (
                <span key={i} className={cn("h-1 flex-1 rounded-full", i <= strength.score ? bars[strength.score] : "bg-muted")} />
              ))}
            </div>
            <span className="text-xs text-muted-foreground">{strength.hint ?? strength.label}</span>
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">Confirm password</Label>
        <PasswordInput id="confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      </div>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      <Button type="submit" size="xl" className="w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />} Create account
      </Button>
      <p className="text-center text-xs text-muted-foreground">You'll add a profile photo and secret PIN after confirming your email.</p>
    </form>
  );
}

function ForgotForm({ onSent }: { onSent: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEmail(email)) return setErr("Enter a valid email address");
    setBusy(true);
    setErr(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
      if (error) return setErr(error.message);
      onSent(email.trim());
    } catch (e2) {
      setErr(friendlyError(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4 animate-slide-up">
      <div>
        <h2 className="font-display text-lg font-semibold">Reset your password</h2>
        <p className="mt-1 text-sm text-muted-foreground">Enter the email on your account and we'll send you a reset link.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="forgot-email">Email</Label>
        <Input id="forgot-email" type="email" autoComplete="email" className="h-12" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      <Button type="submit" size="xl" className="w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />} Send reset link
      </Button>
    </form>
  );
}
