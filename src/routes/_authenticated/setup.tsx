import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Calculator as CalcIcon, Camera, Clock, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/hush/Logo";
import { PinDots, PinPad } from "@/components/hush/PinPad";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { pinStatusQuery, profileQuery, qk, settingsQuery, uploadAvatar, type PinResult } from "@/lib/api";
import { isValidPin, PIN_MAX, PIN_MIN } from "@/lib/validation";
import { setUnlocked } from "@/lib/unlock";
import { friendlyError } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/setup")({
  head: () => ({
    meta: [
      { title: "Set up Hush" },
      { name: "description", content: "Choose your disguise and secret PIN." },
      { property: "og:title", content: "Set up Hush" },
      { property: "og:description", content: "Choose your disguise and secret PIN." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Setup,
});

type Step = "disguise" | "pin" | "confirm" | "profile";

function Setup() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const pinStatus = useQuery(pinStatusQuery(user.id));
  const profile = useQuery(profileQuery(user.id));
  const settings = useQuery(settingsQuery(user.id));
  const [step, setStep] = useState<Step>("disguise");
  const [disguise, setDisguise] = useState<"calculator" | "clock">("calculator");
  const [action, setAction] = useState<"equals" | "percent">("equals");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (pinStatus.data?.has_pin && step === "disguise") navigate({ to: "/lock", replace: true });
  }, [pinStatus.data, step, navigate]);

  useEffect(() => {
    if (settings.data) {
      setDisguise(settings.data.disguise as "calculator" | "clock");
      setAction(settings.data.unlock_action as "equals" | "percent");
    }
  }, [settings.data]);

  const savePin = async () => {
    if (pin2 !== pin) {
      setMismatch(true);
      setTimeout(() => setMismatch(false), 400);
      setPin2("");
      return;
    }
    setBusy(true);
    try {
      const { error: e1 } = await supabase.from("user_settings").update({ disguise, unlock_action: action, updated_at: new Date().toISOString() }).eq("user_id", user.id);
      if (e1) throw e1;
      const { data, error } = await supabase.rpc("set_pin", { p_new: pin });
      if (error) throw error;
      const res = data as unknown as PinResult;
      if (!res.ok) throw new Error("Could not save your PIN");
      qc.invalidateQueries({ queryKey: qk.settings(user.id) });
      qc.invalidateQueries({ queryKey: qk.pin(user.id) });
      setStep("profile");
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const onPhoto = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      await uploadAvatar(user.id, f);
      qc.invalidateQueries({ queryKey: qk.profile(user.id) });
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const finish = () => {
    setUnlocked(true);
    navigate({ to: "/chats", replace: true });
  };

  return (
    <div className="app-frame overflow-y-auto">
      <div className="flex min-h-full flex-col px-6 pb-8 pt-10">
        <div className="mb-6 flex gap-1.5">
          {(["disguise", "pin", "confirm", "profile"] as Step[]).map((s, i, arr) => (
            <span key={s} className={cn("h-1 flex-1 rounded-full", arr.indexOf(step) >= i ? "bg-primary" : "bg-muted")} />
          ))}
        </div>

        {step === "disguise" && (
          <div className="flex flex-1 flex-col animate-slide-up">
            <LogoMark size={56} />
            <h1 className="mt-5 font-display text-2xl font-semibold">Choose your disguise</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">Hush opens as a working app. Only your secret PIN reveals your chats.</p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              {[
                { k: "calculator" as const, label: "Calculator", Icon: CalcIcon, hint: "Type PIN, then press =" },
                { k: "clock" as const, label: "Clock", Icon: Clock, hint: "Enter PIN in Timer, press Start" },
              ].map(({ k, label, Icon, hint }) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDisguise(k)}
                  className={cn(
                    "rounded-3xl border-2 p-4 text-left transition",
                    disguise === k ? "border-primary bg-primary-soft" : "border-border bg-card",
                  )}
                >
                  <Icon className="h-7 w-7 text-primary" />
                  <div className="mt-3 font-semibold">{label}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
                </button>
              ))}
            </div>
            {disguise === "calculator" && (
              <div className="mt-5">
                <p className="text-sm font-semibold">Unlock key</p>
                <div className="mt-2 flex gap-2">
                  {(["equals", "percent"] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setAction(a)}
                      className={cn("flex-1 rounded-2xl border-2 py-3 text-sm font-semibold", action === a ? "border-primary bg-primary-soft" : "border-border")}
                    >
                      PIN then {a === "equals" ? "=" : "%"}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex-1" />
            <Button size="xl" className="mt-8 w-full" onClick={() => setStep("pin")}>
              Continue
            </Button>
          </div>
        )}

        {(step === "pin" || step === "confirm") && (
          <div className="flex flex-1 flex-col animate-slide-up">
            <ShieldCheck className="h-10 w-10 text-primary" />
            <h1 className="mt-4 font-display text-2xl font-semibold">{step === "pin" ? "Create your secret PIN" : "Confirm your PIN"}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {step === "pin" ? `Pick ${PIN_MIN} to ${PIN_MAX} digits. Avoid dates or simple sequences.` : "Enter the same PIN again."}
            </p>
            <div className="my-8">
              <PinDots value={step === "pin" ? pin : pin2} length={step === "confirm" ? pin.length : undefined} error={mismatch} />
              {mismatch && <p className="mt-3 text-center text-sm text-destructive">PINs didn't match</p>}
            </div>
            <div className="flex-1" />
            {step === "pin" ? (
              <PinPad value={pin} onChange={setPin} submitLabel="Next" canSubmit={isValidPin(pin)} onSubmit={() => setStep("confirm")} />
            ) : (
              <>
                <PinPad value={pin2} onChange={setPin2} max={pin.length} submitLabel={busy ? "…" : "Save"} canSubmit={pin2.length === pin.length && !busy} onSubmit={savePin} />
                <button type="button" className="mt-4 text-sm font-semibold text-muted-foreground" onClick={() => { setPin(""); setPin2(""); setStep("pin"); }}>
                  Start over
                </button>
              </>
            )}
          </div>
        )}

        {step === "profile" && (
          <div className="flex flex-1 flex-col items-center text-center animate-slide-up">
            <h1 className="font-display text-2xl font-semibold">Add a profile photo</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">Optional — helps your contacts recognise you.</p>
            <button type="button" onClick={() => fileRef.current?.click()} className="relative mt-8" aria-label="Choose profile photo">
              <UserAvatar path={profile.data?.avatar_url} name={profile.data?.display_name ?? "?"} seed={user.id} size={128} />
              <span className="absolute bottom-1 right-1 flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-fab">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
              </span>
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
            <p className="mt-4 font-semibold">{profile.data?.display_name}</p>
            <p className="text-sm text-muted-foreground">@{profile.data?.username}</p>
            <div className="mt-8 w-full rounded-2xl bg-muted p-4 text-left text-sm text-muted-foreground">
              Next time you open Hush you'll see the {disguise}.{" "}
              {disguise === "calculator" ? `Type your PIN and press ${action === "equals" ? "=" : "%"} to unlock.` : "Open Timer, enter your PIN and press Start."}{" "}
              Forgot it? Press and hold the {disguise === "calculator" ? "display" : "time"} for a few seconds.
            </div>
            <div className="flex-1" />
            <Button size="xl" className="mt-8 w-full" onClick={finish} disabled={busy}>
              Open my chats
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
