import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BottomSheet } from "./BottomSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetPinWithPassword } from "@/lib/auth.functions";
import { isValidPin } from "@/lib/validation";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/format";

export function ForgotPinSheet({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDone: () => void;
}) {
  const reset = useServerFn(resetPinWithPassword);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!isValidPin(pin)) return setErr("PIN must be 4 to 8 digits");
    if (pin !== pin2) return setErr("PINs don't match");
    setBusy(true);
    try {
      const res = await reset({ data: { password, pin } });
      if (!res.ok) return setErr(res.error);
      toast.success("Your secret PIN was reset");
      setPassword("");
      setPin("");
      setPin2("");
      qc.invalidateQueries({ queryKey: ["pin-status"] });
      onOpenChange(false);
      onDone();
    } catch (e2) {
      setErr(friendlyError(e2));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Recover access" description="Confirm your account password to set a new secret PIN.">
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="fp-pass">Account password</Label>
          <Input id="fp-pass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="fp-pin">New PIN</Label>
            <Input id="fp-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fp-pin2">Confirm PIN</Label>
            <Input id="fp-pin2" type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} required />
          </div>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <Button type="submit" size="xl" className="w-full" disabled={busy}>
          {busy ? "Checking…" : "Reset PIN"}
        </Button>
        <Button type="button" variant="ghost" className="w-full" onClick={signOut}>
          Sign out instead
        </Button>
      </form>
    </BottomSheet>
  );
}
