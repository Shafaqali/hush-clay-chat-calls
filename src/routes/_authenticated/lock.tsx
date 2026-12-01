import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { pinStatusQuery, settingsQuery, type PinResult } from "@/lib/api";
import { setUnlocked } from "@/lib/unlock";
import { applyAppIcon, applyTheme, storedIcon, type AppIconKey, type ThemePref } from "@/lib/theme";
import { Calculator } from "@/components/hush/Calculator";
import { ClockDisguise } from "@/components/hush/ClockDisguise";
import { ForgotPinSheet } from "@/components/hush/ForgotPinSheet";

export const Route = createFileRoute("/_authenticated/lock")({
  head: () => ({
    meta: [
      { title: "Calculator" },
      { name: "description", content: "Calculator" },
      { property: "og:title", content: "Calculator" },
      { property: "og:description", content: "Calculator" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LockScreen,
});

function LockScreen() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const settings = useQuery(settingsQuery(user.id));
  const pin = useQuery(pinStatusQuery(user.id));
  const [forgot, setForgot] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    applyAppIcon(storedIcon(), true);
  }, []);

  useEffect(() => {
    if (settings.data) {
      applyTheme(settings.data.theme as ThemePref);
      applyAppIcon(settings.data.app_icon as AppIconKey, true);
    }
  }, [settings.data]);

  useEffect(() => {
    if (pin.data && !pin.data.has_pin) navigate({ to: "/setup", replace: true });
  }, [pin.data, navigate]);

  const attempt = useCallback(
    async (value: string) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const { data, error } = await supabase.rpc("verify_pin", { p_pin: value });
        const res = data as unknown as PinResult | null;
        if (!error && res?.ok) {
          setUnlocked(true);
          qc.invalidateQueries({ queryKey: ["pin-status"] });
          navigate({ to: "/chats", replace: true });
        }
        // Wrong PIN or lockout: stay silent so the disguise looks like a normal app.
      } finally {
        busy.current = false;
      }
    },
    [navigate, qc],
  );

  const disguise = settings.data?.disguise ?? "calculator";
  if (settings.isLoading) return <div className="app-frame bg-calc-bg" />;

  return (
    <div className="app-frame">
      {disguise === "clock" ? (
        <ClockDisguise onAttempt={attempt} onSecretHold={() => setForgot(true)} />
      ) : (
        <Calculator
          unlockAction={(settings.data?.unlock_action as "equals" | "percent") ?? "equals"}
          onAttempt={attempt}
          onSecretHold={() => setForgot(true)}
        />
      )}
      <ForgotPinSheet
        open={forgot}
        onOpenChange={setForgot}
        onDone={() => {
          setUnlocked(true);
          navigate({ to: "/chats", replace: true });
        }}
      />
    </div>
  );
}
