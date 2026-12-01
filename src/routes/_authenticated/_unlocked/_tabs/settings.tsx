import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, type ReactNode } from "react";
import { Bell, Calculator, Camera, ChevronRight, Clock, Download, Eye, Image, ImagePlus, KeyRound, Loader2, Lock, LogOut, MonitorSmartphone, Moon, Palette, RotateCcw, ShieldAlert, ShieldCheck, Sun, Trash2, Type, UserX, Wifi } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { blockedQuery, profileQuery, qk, settingsQuery, uploadAvatar, type PinResult, type Settings } from "@/lib/api";
import { deleteMyAccount } from "@/lib/auth.functions";
import { APP_ICONS, applyAppIcon, applyTheme, iconFiles, type AppIconKey, type ThemePref } from "@/lib/theme";
import { compressWallpaperFile, setDefaultCustomWallpaper, useDefaultCustomWallpaper } from "@/lib/wallpaper";
import { promptInstall, useCanInstall, useIsInstalled } from "@/lib/install";
import { lockApp } from "@/lib/unlock";
import { friendlyError } from "@/lib/format";
import { isValidPin, passwordStrength } from "@/lib/validation";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { ScreenHeader } from "@/components/hush/ScreenHeader";
import { BottomSheet } from "@/components/hush/BottomSheet";
import { ForgotPinSheet } from "@/components/hush/ForgotPinSheet";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_unlocked/_tabs/settings")({
  head: () => ({ meta: [{ title: "Settings — Hush" }, { name: "description", content: "Account, privacy and appearance" }, { property: "og:title", content: "Settings — Hush" }, { property: "og:description", content: "Account, privacy and appearance" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: SettingsTab,
});

type Sheet = null | "install" | "profile" | "password" | "pin" | "forgot-pin" | "blocked" | "security" | "delete";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h2 className="px-5 pb-1.5 text-xs font-bold uppercase tracking-wider text-primary">{title}</h2>
      <div className="divide-y divide-border/50">{children}</div>
    </section>
  );
}

function Row({ icon, label, hint, onClick, right, danger }: { icon: ReactNode; label: string; hint?: string; onClick?: () => void; right?: ReactNode; danger?: boolean }) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp type={onClick ? "button" : undefined} onClick={onClick} className={cn("flex w-full items-center gap-4 px-5 py-3.5 text-left", onClick && "hover:bg-muted/60", danger && "text-destructive")}>
      <span className={cn("text-muted-foreground", danger && "text-destructive")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
      </span>
      {right ?? (onClick ? <ChevronRight className="h-4 w-4 text-muted-foreground" /> : null)}
    </Comp>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { v: T; l: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="mx-5 mb-3 grid gap-1 rounded-2xl bg-muted p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.v} type="button" onClick={() => onChange(o.v)} className={cn("flex items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold", value === o.v ? "bg-background text-foreground shadow-soft" : "text-muted-foreground")}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

function InstallCard({ name, iconSrc, onHelp }: { name: string; iconSrc: string; onHelp: () => void }) {
  const canInstall = useCanInstall();
  const installed = useIsInstalled();
  const onClick = async () => {
    if (canInstall) {
      const ok = await promptInstall();
      if (ok) toast.success(`“${name}” added to your home screen`);
    } else onHelp();
  };
  return (
    <div className="mx-4 mt-4 flex items-center gap-3 rounded-2xl border border-border bg-muted/40 p-3.5">
      <img src={iconSrc} alt="" width={48} height={48} className="h-12 w-12 rounded-xl" />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{installed ? "Installed on this phone" : "Install the app"}</div>
        <div className="text-xs text-muted-foreground">
          {installed ? `Opens from your home screen as “${name}”.` : `Adds “${name}” to your home screen.`}
        </div>
      </div>
      {installed ? (
        <Button size="sm" variant="ghost" onClick={onHelp}>Help</Button>
      ) : (
        <Button size="sm" onClick={onClick}>
          <Download className="h-4 w-4" /> Install
        </Button>
      )}
    </div>
  );
}

function SettingsTab() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const profile = useQuery(profileQuery(user.id));
  const settingsQ = useQuery(settingsQuery(user.id));
  const s = settingsQ.data;
  const [sheet, setSheet] = useState<Sheet>(null);
  const defaultCustomWallpaper = useDefaultCustomWallpaper();
  const customWpInput = useRef<HTMLInputElement>(null);

  const onPickDefaultWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await compressWallpaperFile(file);
      setDefaultCustomWallpaper(dataUrl);
      toast.success("Custom wallpaper saved");
    } catch (err) {
      toast.error(friendlyError(err));
    }
  };

  const save = async (patch: Partial<Settings>) => {
    if (!s) return;
    const next = { ...s, ...patch };
    qc.setQueryData(qk.settings(user.id), next);
    if (patch.theme) applyTheme(patch.theme as ThemePref);
    if (patch.app_icon) applyAppIcon(patch.app_icon as AppIconKey, false);
    const { error } = await supabase.from("user_settings").update({ ...patch, updated_at: new Date().toISOString() }).eq("user_id", user.id);
    if (error) {
      qc.setQueryData(qk.settings(user.id), s);
      toast.error(friendlyError(error));
    }
  };

  const signOut = async (global = false) => {
    await qc.cancelQueries();
    qc.clear();
    lockApp();
    await supabase.auth.signOut(global ? { scope: "global" } : undefined);
    navigate({ to: "/auth", replace: true });
  };

  const toggleNotifications = async (v: boolean) => {
    if (v && "Notification" in window && Notification.permission === "default") {
      const p = await Notification.requestPermission();
      if (p === "denied") toast("Browser notifications are blocked — you'll still see in-app alerts.");
    }
    save({ notifications_enabled: v });
  };

  const exportData = async () => {
    try {
      const [p, st, reqs, members, msgs, blocks, notes] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
        supabase.from("user_settings").select("*").eq("user_id", user.id).maybeSingle(),
        supabase.from("contact_requests").select("*"),
        supabase.from("conversation_members").select("*").eq("user_id", user.id),
        supabase.from("messages").select("*").eq("sender_id", user.id).order("created_at").limit(10000),
        supabase.from("blocked_users").select("*"),
        supabase.from("user_notifications").select("*"),
      ]);
      const blob = new Blob(
        [JSON.stringify({ exported_at: new Date().toISOString(), email: user.email, profile: p.data, settings: st.data, contact_requests: reqs.data, conversations: members.data, messages_sent: msgs.data, blocked_users: blocks.data, notifications: notes.data }, null, 2)],
        { type: "application/json" },
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `hush-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  if (!s || !profile.data) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const p = profile.data;
  const iconKey: AppIconKey = (s.app_icon as AppIconKey) in APP_ICONS ? (s.app_icon as AppIconKey) : "hush";
  const iconInfo = APP_ICONS[iconKey];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScreenHeader title="Settings" back={() => navigate({ to: "/chats" })} />
      <div className="min-h-0 flex-1 overflow-y-auto pb-10">
        <button type="button" onClick={() => setSheet("profile")} className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-muted/60">
          <UserAvatar path={p.avatar_url} name={p.display_name} seed={p.id} size={64} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-lg font-semibold">{p.display_name}</div>
            <div className="truncate text-sm text-muted-foreground">@{p.username}</div>
            {p.bio && <div className="truncate text-sm text-muted-foreground">{p.bio}</div>}
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </button>

        <InstallCard name={iconInfo.name} iconSrc={iconFiles(iconKey).preview} onHelp={() => setSheet("install")} />
        <Section title="Account">
          <Row icon={<Camera className="h-5 w-5" />} label="Profile" hint="Photo, name and about" onClick={() => setSheet("profile")} />
          <Row icon={<span className="font-display text-base font-semibold">@</span>} label="Username" hint={`@${p.username}`} />
          <Row icon={<Eye className="h-5 w-5" />} label="Email" hint={user.email ?? "—"} />
          <Row icon={<KeyRound className="h-5 w-5" />} label="Change password" onClick={() => setSheet("password")} />
        </Section>

        <Section title="Privacy">
          <Row icon={<Clock className="h-5 w-5" />} label="Last seen" hint={s.last_seen_visible ? "Visible to your contacts" : "Hidden"} right={<Switch checked={s.last_seen_visible} onCheckedChange={(v) => save({ last_seen_visible: v }).then(() => supabase.rpc("touch_presence"))} aria-label="Last seen" />} />
          <Row icon={<Wifi className="h-5 w-5" />} label="Show when I'm online" right={<Switch checked={s.online_visible} onCheckedChange={(v) => save({ online_visible: v })} aria-label="Online status" />} />
          <Row icon={<ShieldCheck className="h-5 w-5" />} label="Read receipts" hint="If off, you won't send or see read receipts" right={<Switch checked={s.read_receipts} onCheckedChange={(v) => save({ read_receipts: v })} aria-label="Read receipts" />} />
          <Row icon={<UserX className="h-5 w-5" />} label="Blocked contacts" onClick={() => setSheet("blocked")} />
          <div className="px-5 py-3.5">
            <div className="flex items-center gap-4">
              <Lock className="h-5 w-5 text-muted-foreground" />
              <span className="flex-1 font-medium">App lock</span>
            </div>
            <p className="mb-2 ml-9 text-sm text-muted-foreground">Return to the disguise after leaving the app for…</p>
          </div>
          <Segmented
            value={String(s.auto_lock_seconds)}
            onChange={(v) => save({ auto_lock_seconds: Number(v) })}
            options={[{ v: "0", l: "Instantly" }, { v: "30", l: "30 s" }, { v: "60", l: "1 min" }, { v: "300", l: "5 min" }]}
          />
          <Row icon={<KeyRound className="h-5 w-5" />} label="Change secret PIN" onClick={() => setSheet("pin")} />
          <Row icon={<ShieldAlert className="h-5 w-5" />} label="Forgot PIN?" hint="Reset it with your account password" onClick={() => setSheet("forgot-pin")} />
        </Section>

        <Section title="Appearance">
          <div className="px-5 pb-2 pt-3.5 text-sm font-medium">Theme</div>
          <Segmented<ThemePref>
            value={s.theme as ThemePref}
            onChange={(v) => save({ theme: v })}
            options={[{ v: "light", l: <><Sun className="h-4 w-4" />Light</> }, { v: "dark", l: <><Moon className="h-4 w-4" />Dark</> }, { v: "system", l: <><MonitorSmartphone className="h-4 w-4" />System</> }]}
          />
          <div className="px-5 pb-2 pt-1 text-sm font-medium">Disguise</div>
          <Segmented
            value={s.disguise}
            onChange={(v) => save({ disguise: v })}
            options={[{ v: "calculator", l: <><Calculator className="h-4 w-4" />Calculator</> }, { v: "clock", l: <><Clock className="h-4 w-4" />Clock</> }]}
          />
          {s.disguise === "calculator" ? (
            <>
              <div className="px-5 pb-2 pt-1 text-sm font-medium">Unlock with</div>
              <Segmented value={s.unlock_action} onChange={(v) => save({ unlock_action: v })} options={[{ v: "equals", l: "PIN then =" }, { v: "percent", l: "PIN then %" }]} />
            </>
          ) : (
            <p className="px-5 pb-3 text-sm text-muted-foreground">Open the Timer tab, type your PIN and press Start.</p>
          )}
          <div className="px-5 pb-2 pt-1 text-sm font-medium">App icon</div>
          <div className="grid grid-cols-4 gap-3 px-5 pb-2">
            {(Object.keys(APP_ICONS) as AppIconKey[]).map((k) => (
              <button key={k} type="button" onClick={() => save({ app_icon: k })} className="flex flex-col items-center gap-1.5">
                <img src={iconFiles(k).preview} alt="" width={56} height={56} className={cn("h-14 w-14 rounded-2xl object-cover ring-offset-2 ring-offset-background", s.app_icon === k && "ring-2 ring-primary")} loading="lazy" />
                <span className="text-center text-[11px] leading-tight text-muted-foreground">{APP_ICONS[k].label}</span>
              </button>
            ))}
          </div>
          <p className="px-5 pb-3 text-xs text-muted-foreground">
            On your phone it shows as <span className="font-semibold text-foreground">“{iconInfo.name}”</span>. Already installed? Remove the old icon, then tap Install again to see the new one.
          </p>
        </Section>

        <Section title="Chats">
          <div className="px-5 pb-2 pt-3.5 text-sm font-medium">Wallpaper</div>
          <div className="grid grid-cols-4 gap-3 px-5 pb-3">
            {(["pattern", "plain", "dusk", "mint"] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setDefaultCustomWallpaper(null);
                  save({ wallpaper: w });
                }}
                className="flex flex-col items-center gap-1.5"
              >
                <span className={cn(`wallpaper-${w}`, "clay-sm h-16 w-full rounded-2xl border border-border ring-offset-2 ring-offset-background", !defaultCustomWallpaper && s.wallpaper === w && "ring-2 ring-primary")} />
                <span className="text-[11px] capitalize text-muted-foreground">{w}</span>
              </button>
            ))}
          </div>
          <input ref={customWpInput} type="file" accept="image/*" className="hidden" onChange={onPickDefaultWallpaper} />
          <div className="flex items-center gap-2.5 px-5 pb-3.5">
            <button
              type="button"
              onClick={() => customWpInput.current?.click()}
              className={cn(
                "squish flex h-10 flex-1 items-center justify-center gap-2 rounded-2xl text-xs font-semibold",
                defaultCustomWallpaper ? "clay-primary" : "clay-sm text-foreground",
              )}
            >
              <ImagePlus className="h-4 w-4" />
              {defaultCustomWallpaper ? "Change custom photo" : "Upload personal photo"}
            </button>
            {defaultCustomWallpaper && (
              <button
                type="button"
                aria-label="Remove custom wallpaper"
                onClick={() => {
                  setDefaultCustomWallpaper(null);
                  toast.success("Custom wallpaper removed");
                }}
                className="clay-sm squish flex h-10 w-10 items-center justify-center rounded-2xl text-foreground"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 px-5 pb-2 pt-1 text-sm font-medium">
            <Type className="h-4 w-4" /> Font size
          </div>
          <Segmented value={s.font_size} onChange={(v) => save({ font_size: v })} options={[{ v: "small", l: "Small" }, { v: "medium", l: "Medium" }, { v: "large", l: "Large" }]} />
          <Row icon={<Bell className="h-5 w-5" />} label="Notifications" hint="Alerts for new messages" right={<Switch checked={s.notifications_enabled} onCheckedChange={toggleNotifications} aria-label="Notifications" />} />
          <Row icon={<Eye className="h-5 w-5" />} label="Show message previews" hint={`Inside the app only. Phone notifications always just say “${iconInfo.name}: ${iconInfo.notice}”.`} right={<Switch checked={s.notification_previews} onCheckedChange={(v) => save({ notification_previews: v })} aria-label="Message previews" />} />
          <Row icon={<Image className="h-5 w-5" />} label="Auto-download media" hint="If off, tap photos and videos to load them" right={<Switch checked={s.auto_download_media} onCheckedChange={(v) => save({ auto_download_media: v })} aria-label="Auto-download media" />} />
        </Section>

        <Section title="Security">
          <Row icon={<ShieldCheck className="h-5 w-5" />} label="Security information" onClick={() => setSheet("security")} />
          <Row icon={<Lock className="h-5 w-5" />} label="Lock now" onClick={lockApp} />
          <Row icon={<Download className="h-5 w-5" />} label="Export my data" hint="Download a copy of your account data" onClick={exportData} />
          <Row icon={<LogOut className="h-5 w-5" />} label="Sign out of all devices" onClick={() => signOut(true)} />
          <Row icon={<LogOut className="h-5 w-5" />} label="Sign out" onClick={() => signOut(false)} />
          <Row icon={<Trash2 className="h-5 w-5" />} label="Delete account" danger onClick={() => setSheet("delete")} />
        </Section>
        <p className="px-5 pt-6 text-center text-xs text-muted-foreground">
          <Palette className="mr-1 inline h-3 w-3" /> Hush · private by design
        </p>
      </div>

      <ProfileSheet open={sheet === "profile"} onOpenChange={(v) => setSheet(v ? "profile" : null)} userId={user.id} />
      <PasswordSheet open={sheet === "password"} onOpenChange={(v) => setSheet(v ? "password" : null)} email={user.email ?? ""} />
      <PinSheet open={sheet === "pin"} onOpenChange={(v) => setSheet(v ? "pin" : null)} onForgot={() => setSheet("forgot-pin")} />
      <ForgotPinSheet open={sheet === "forgot-pin"} onOpenChange={(v) => setSheet(v ? "forgot-pin" : null)} onDone={() => undefined} />
      <BlockedSheet open={sheet === "blocked"} onOpenChange={(v) => setSheet(v ? "blocked" : null)} me={user.id} />
      <BottomSheet open={sheet === "install"} onOpenChange={(v) => setSheet(v ? "install" : null)} title={`Install “${iconInfo.name}”`} description="It opens full screen from its own icon, like a normal app.">
        <div className="space-y-4 text-sm">
          <div>
            <div className="mb-1.5 font-semibold">Android (Chrome)</div>
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>Open this app in Chrome.</li>
              <li>Tap the ⋮ menu at the top right.</li>
              <li>Tap “Install app” or “Add to Home screen”, then “Install”.</li>
            </ol>
          </div>
          <div>
            <div className="mb-1.5 font-semibold">iPhone (Safari)</div>
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>Open this app in Safari.</li>
              <li>Tap the Share button.</li>
              <li>Tap “Add to Home Screen”, then “Add”.</li>
            </ol>
          </div>
          <p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">
            Changed the icon? Remove the old one from your home screen first, then install again. This installs from the web; it isn't a Play Store app.
          </p>
        </div>
      </BottomSheet>
      <BottomSheet open={sheet === "security"} onOpenChange={(v) => setSheet(v ? "security" : null)} title="How Hush protects you">
        <ul className="space-y-3 text-sm text-muted-foreground">
          <li><b className="text-foreground">Private chats.</b> Only the two people in a chat can read it — every message, photo and file is checked against access rules on the server.</li>
          <li><b className="text-foreground">Permission first.</b> Nobody can message you until you accept their chat request.</li>
          <li><b className="text-foreground">Secret PIN.</b> Your PIN is stored only as a salted bcrypt hash. Five wrong tries lock it, with longer waits after each further miss.</li>
          <li><b className="text-foreground">Encrypted in transit.</b> All traffic uses HTTPS.</li>
          <li><b className="text-foreground">Not end-to-end encrypted.</b> Messages are stored on our servers, protected by access rules, but not end-to-end encrypted.</li>
          <li><b className="text-foreground">Disguise, not a vault.</b> The calculator hides the app from casual view. Anyone with your signed-in device and PIN can open your chats.</li>
        </ul>
      </BottomSheet>
      <DeleteSheet open={sheet === "delete"} onOpenChange={(v) => setSheet(v ? "delete" : null)} />
    </div>
  );
}

function ProfileSheet({ open, onOpenChange, userId }: { open: boolean; onOpenChange: (v: boolean) => void; userId: string }) {
  const qc = useQueryClient();
  const { data: p } = useQuery(profileQuery(userId));
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [init, setInit] = useState(false);
  if (open && p && !init) {
    setName(p.display_name);
    setBio(p.bio ?? "");
    setInit(true);
  }
  if (!open && init) setInit(false);

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Edit profile">
      <div className="flex flex-col items-center">
        <button type="button" className="relative" onClick={() => file.current?.click()} aria-label="Change profile photo">
          <UserAvatar path={p?.avatar_url} name={p?.display_name ?? "?"} seed={userId} size={104} />
          <span className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          </span>
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setUploading(true);
            try {
              await uploadAvatar(userId, f);
              qc.invalidateQueries({ queryKey: qk.profile(userId) });
              toast.success("Photo updated");
            } catch (err) {
              toast.error(friendlyError(err));
            } finally {
              setUploading(false);
            }
          }}
        />
        {p?.avatar_url && (
          <button
            type="button"
            className="mt-2 text-xs font-semibold text-destructive"
            onClick={async () => {
              const path = p.avatar_url!;
              await supabase.from("profiles").update({ avatar_url: null }).eq("id", userId);
              await supabase.storage.from("avatars").remove([path]);
              qc.invalidateQueries({ queryKey: qk.profile(userId) });
            }}
          >
            Remove photo
          </button>
        )}
      </div>
      <form
        className="mt-4 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) { toast.error("Name can't be empty"); return; }
          setBusy(true);
          const { error } = await supabase.from("profiles").update({ display_name: name.trim(), bio: bio.trim() || null, updated_at: new Date().toISOString() }).eq("id", userId);
          setBusy(false);
          if (error) { toast.error(friendlyError(error)); return; }
          qc.invalidateQueries({ queryKey: qk.profile(userId) });
          toast.success("Profile saved");
          onOpenChange(false);
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="pf-name">Display name</Label>
          <Input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="h-12" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pf-bio">About</Label>
          <Textarea id="pf-bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={160} placeholder="Hey there! I'm using Hush." />
          <p className="text-right text-xs text-muted-foreground">{bio.length}/160</p>
        </div>
        <Button type="submit" size="xl" className="w-full" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Save
        </Button>
      </form>
    </BottomSheet>
  );
}

function PasswordSheet({ open, onOpenChange, email }: { open: boolean; onOpenChange: (v: boolean) => void; email: string }) {
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Change password">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          const st = passwordStrength(pw);
          if (!st.ok) return setErr(st.hint ?? "Choose a stronger password");
          if (pw !== pw2) return setErr("Passwords don't match");
          setBusy(true);
          try {
            const { error: e1 } = await supabase.auth.signInWithPassword({ email, password: cur });
            if (e1) return setErr("Current password is incorrect");
            const { error } = await supabase.auth.updateUser({ password: pw, current_password: cur } as { password: string });
            if (error) return setErr(error.message);
            toast.success("Password changed");
            setCur(""); setPw(""); setPw2("");
            onOpenChange(false);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="space-y-1.5"><Label htmlFor="cp-cur">Current password</Label><Input id="cp-cur" type="password" autoComplete="current-password" className="h-12" value={cur} onChange={(e) => setCur(e.target.value)} required /></div>
        <div className="space-y-1.5"><Label htmlFor="cp-new">New password</Label><Input id="cp-new" type="password" autoComplete="new-password" className="h-12" value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
        <div className="space-y-1.5"><Label htmlFor="cp-new2">Confirm new password</Label><Input id="cp-new2" type="password" autoComplete="new-password" className="h-12" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <Button type="submit" size="xl" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Update password</Button>
      </form>
    </BottomSheet>
  );
}

function PinSheet({ open, onOpenChange, onForgot }: { open: boolean; onOpenChange: (v: boolean) => void; onForgot: () => void }) {
  const qc = useQueryClient();
  const [cur, setCur] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Change secret PIN" description="4 to 8 digits. Used to open Hush from the disguise.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          if (!isValidPin(pin)) return setErr("New PIN must be 4 to 8 digits");
          if (pin !== pin2) return setErr("New PINs don't match");
          setBusy(true);
          const { data, error } = await supabase.rpc("set_pin", { p_new: pin, p_current: cur });
          setBusy(false);
          const res = data as unknown as PinResult | null;
          if (error) return setErr(friendlyError(error));
          if (!res?.ok) {
            if (res?.reason === "locked") return setErr(`Too many attempts. Try again after ${new Date(res.locked_until!).toLocaleTimeString()}.`);
            return setErr(`Current PIN is incorrect${res?.attempts_left !== undefined ? ` · ${res.attempts_left} tries left` : ""}`);
          }
          qc.invalidateQueries({ queryKey: ["pin-status"] });
          toast.success("Secret PIN changed");
          setCur(""); setPin(""); setPin2("");
          onOpenChange(false);
        }}
      >
        <div className="space-y-1.5"><Label htmlFor="pin-cur">Current PIN</Label><Input id="pin-cur" type="password" inputMode="numeric" autoComplete="off" className="h-12 tracking-[0.4em]" value={cur} onChange={(e) => setCur(digits(e.target.value))} required /></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor="pin-new">New PIN</Label><Input id="pin-new" type="password" inputMode="numeric" autoComplete="off" className="h-12 tracking-[0.4em]" value={pin} onChange={(e) => setPin(digits(e.target.value))} required /></div>
          <div className="space-y-1.5"><Label htmlFor="pin-new2">Confirm</Label><Input id="pin-new2" type="password" inputMode="numeric" autoComplete="off" className="h-12 tracking-[0.4em]" value={pin2} onChange={(e) => setPin2(digits(e.target.value))} required /></div>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <Button type="submit" size="xl" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save PIN</Button>
        <button type="button" className="w-full text-sm font-semibold text-primary" onClick={onForgot}>Forgot your current PIN?</button>
      </form>
    </BottomSheet>
  );
}

function BlockedSheet({ open, onOpenChange, me }: { open: boolean; onOpenChange: (v: boolean) => void; me: string }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ ...blockedQuery(me), enabled: open });
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Blocked contacts" description="Blocked people can't message you, send requests or find you in search.">
      {isLoading ? (
        <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin" />
      ) : !data?.length ? (
        <p className="py-6 text-center text-sm text-muted-foreground">You haven't blocked anyone.</p>
      ) : (
        <ul>
          {data.map((u) => (
            <li key={u.id} className="flex items-center gap-3 py-2">
              <UserAvatar path={u.avatar_url} name={u.display_name} seed={u.id} size={42} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{u.display_name}</div>
                <div className="truncate text-xs text-muted-foreground">@{u.username}</div>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                onClick={async () => {
                  const { error } = await supabase.rpc("unblock_user", { p_user: u.id });
                  if (error) { toast.error(friendlyError(error)); return; }
                  qc.invalidateQueries({ queryKey: qk.blocked });
                  qc.invalidateQueries({ queryKey: qk.chats });
                }}
              >
                Unblock
              </Button>
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );
}

function DeleteSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const del = useServerFn(deleteMyAccount);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [pw, setPw] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Delete account" description="This permanently deletes your profile, chats, messages you sent and requests. It can't be undone.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (typed !== "DELETE") return setErr('Type DELETE to confirm');
          setBusy(true);
          setErr(null);
          try {
            const res = await del({ data: { password: pw } });
            if (!res.ok) return setErr(res.error);
            await qc.cancelQueries();
            qc.clear();
            lockApp();
            await supabase.auth.signOut({ scope: "local" });
            toast("Your account was deleted");
            navigate({ to: "/auth", replace: true });
          } catch (e2) {
            setErr(friendlyError(e2));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="space-y-1.5"><Label htmlFor="del-pw">Password</Label><Input id="del-pw" type="password" autoComplete="current-password" className="h-12" value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
        <div className="space-y-1.5"><Label htmlFor="del-type">Type DELETE</Label><Input id="del-type" className="h-12" value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" /></div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <Button type="submit" variant="destructive" size="xl" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Delete my account</Button>
      </form>
    </BottomSheet>
  );
}
