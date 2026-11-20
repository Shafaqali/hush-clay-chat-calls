import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, SwitchCamera, Video, VideoOff } from "lucide-react";
import { toast } from "sonner";
import { acceptCall, flipCamera, hangUp, toggleCamera, toggleMute, useCall } from "@/lib/call";
import { clock, endedText } from "@/lib/call-format";
import { UserAvatar } from "@/components/hush/UserAvatar";
import { cn } from "@/lib/utils";

function useElapsed(since: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [since]);
  return since ? now - since : 0;
}

function MediaEl({ stream, video, muted, className }: { stream: MediaStream | null; video: boolean; muted?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) void el.play().catch(() => {});
  });
  return video ? (
    <video ref={ref} autoPlay playsInline muted={muted} className={className} />
  ) : (
    <audio ref={ref} autoPlay muted={muted} />
  );
}

function Control({ label, onClick, active, danger, accept, children }: { label: string; onClick: () => void; active?: boolean; danger?: boolean; accept?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className={cn(
          "flex h-16 w-16 items-center justify-center rounded-full transition active:scale-95",
          danger ? "bg-destructive text-destructive-foreground" : accept ? "bg-call-accept text-call-foreground" : active ? "bg-call-foreground text-call-bg" : "bg-call-control text-call-foreground",
        )}
      >
        {children}
      </button>
      <span className="text-xs text-call-foreground/80">{label}</span>
    </div>
  );
}

export function CallScreen() {
  const c = useCall();
  const elapsed = useElapsed(c.phase === "active" ? c.startedAt : null);
  if (c.phase === "idle" || !c.peer) return null;

  const isVideo = c.type === "video";
  const remoteHasVideo = isVideo && !!c.remote?.getVideoTracks().length && c.phase === "active";
  const status =
    c.phase === "incoming" ? `Incoming ${isVideo ? "video" : "voice"} call`
    : c.phase === "outgoing" ? "Ringing…"
    : c.phase === "connecting" ? "Connecting…"
    : c.phase === "active" ? clock(elapsed)
    : endedText(c.endStatus ?? "ended", c.iAmCaller);

  const run = (fn: () => Promise<unknown> | unknown) => async () => {
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    }
  };

  return (
    <div className="fixed inset-0 z-[60] mx-auto flex max-w-[480px] flex-col overflow-hidden bg-call-bg text-call-foreground" role="dialog" aria-label="Call">
      {/* Remote media */}
      {remoteHasVideo ? (
        <MediaEl stream={c.remote} video className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <MediaEl stream={c.remote} video={false} />
      )}
      {remoteHasVideo && <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-call-bg/80 to-transparent" />}

      {/* Local preview */}
      {isVideo && c.local && !c.cameraOff && c.phase !== "ended" && (
        <MediaEl
          stream={c.local}
          video
          muted
          className={cn(
            "absolute z-10 rounded-2xl object-cover shadow-lg",
            c.facing === "user" && "-scale-x-100",
            c.phase === "active" ? "right-4 top-4 h-44 w-28" : "inset-0 h-full w-full rounded-none opacity-60",
          )}
        />
      )}

      <div className={cn("relative z-10 flex flex-col items-center px-6 pt-16 text-center", remoteHasVideo && "items-start pt-6 text-left")}>
        {!remoteHasVideo && (
          <div className={cn("rounded-full", c.phase === "incoming" || c.phase === "outgoing" ? "animate-pulse" : "")}>
            <UserAvatar path={c.peer.avatar} name={c.peer.name} seed={c.peer.id} size={112} />
          </div>
        )}
        <h2 className={cn("font-display text-2xl font-semibold", !remoteHasVideo && "mt-5")}>{c.peer.name}</h2>
        <p className="mt-1 text-sm text-call-foreground/80" aria-live="polite">{status}</p>
      </div>

      <div className="relative z-10 mt-auto px-6 pb-12 pb-safe">
        {c.phase === "incoming" ? (
          <div className="flex items-end justify-around">
            <Control label="Decline" danger onClick={run(() => hangUp())}>
              <PhoneOff className="h-7 w-7" />
            </Control>
            {isVideo && (
              <Control label="Voice only" onClick={run(() => acceptCall(true))}>
                <Phone className="h-6 w-6" />
              </Control>
            )}
            <Control label="Accept" accept onClick={run(() => acceptCall())}>
              {isVideo ? <Video className="h-7 w-7" /> : <Phone className="h-7 w-7" />}
            </Control>
          </div>
        ) : c.phase === "ended" ? (
          <div className="flex justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-call-control">
              <PhoneOff className="h-7 w-7" />
            </div>
          </div>
        ) : (
          <div className="flex items-end justify-around">
            <Control label={c.muted ? "Unmute" : "Mute"} active={c.muted} onClick={toggleMute}>
              {c.muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            </Control>
            {isVideo && (
              <Control label={c.cameraOff ? "Camera on" : "Camera off"} active={c.cameraOff} onClick={toggleCamera}>
                {c.cameraOff ? <VideoOff className="h-6 w-6" /> : <Video className="h-6 w-6" />}
              </Control>
            )}
            {isVideo && (
              <Control label="Flip" onClick={run(flipCamera)}>
                <SwitchCamera className="h-6 w-6" />
              </Control>
            )}
            <Control label="End" danger onClick={run(() => hangUp())}>
              <PhoneOff className="h-7 w-7" />
            </Control>
          </div>
        )}
      </div>
    </div>
  );
}
