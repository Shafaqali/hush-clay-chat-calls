import { Button } from "@/components/ui/button";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2, Send, Type } from "lucide-react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/hush/BottomSheet";
import { postStatus, STATUS_BACKGROUNDS, statusBgClass, statusKeys, type StatusBg } from "@/lib/status";
import { cn } from "@/lib/utils";

export function AddStatusSheet({ open, onOpenChange, me }: { open: boolean; onOpenChange: (v: boolean) => void; me: string }) {
  const qc = useQueryClient();
  const photoInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"text" | "photo">("text");
  const [text, setText] = useState("");
  const [bg, setBg] = useState<StatusBg>("jade");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setText("");
    setBg("jade");
    setPhoto(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setMode("text");
  };

  const pickPhoto = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast.error("Please choose an image");
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setPhoto(f);
    setPreview(URL.createObjectURL(f));
    setMode("photo");
  };

  const submit = async () => {
    if (busy) return;
    if (mode === "text" && !text.trim()) {
      toast.error("Write something first");
      return;
    }
    if (mode === "photo" && !photo) {
      toast.error("Choose a photo first");
      return;
    }
    setBusy(true);
    try {
      await postStatus(me, { caption: text, bg, ...(mode === "photo" && photo ? { photo } : {}) });
      toast.success("Status posted");
      qc.invalidateQueries({ queryKey: statusKeys.all });
      onOpenChange(false);
      reset();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not post status");
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }} title="Add status" description="Visible to your accepted contacts for 24 hours.">
      <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />

      {/* Mode toggle */}
      <div className="mb-4 grid grid-cols-2 gap-2">
        <Button variant="ghost" type="button" onClick={() => setMode("text")} className={cn("squish flex items-center justify-center gap-2 rounded-2xl py-2.5 text-sm font-semibold", mode === "text" ? "clay-primary text-primary-foreground" : "clay-sm text-muted-foreground")}>
          <Type className="h-4 w-4" /> Text
        </Button>
        <Button variant="ghost" type="button" onClick={() => photoInput.current?.click()} className={cn("squish flex items-center justify-center gap-2 rounded-2xl py-2.5 text-sm font-semibold", mode === "photo" ? "clay-primary text-primary-foreground" : "clay-sm text-muted-foreground")}>
          <ImagePlus className="h-4 w-4" /> Photo
        </Button>
      </div>

      {mode === "photo" && preview ? (
        <div className="mb-4 overflow-hidden rounded-3xl">
          <img src={preview} alt="Status preview" className="max-h-64 w-full object-cover" />
        </div>
      ) : mode === "text" ? (
        <div className={cn("mb-4 flex min-h-40 items-center justify-center rounded-3xl p-6", statusBgClass(bg))}>
          <p className="text-center font-display text-xl font-semibold text-status-foreground ">{text || "Your status…"}</p>
        </div>
      ) : null}

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 300))}
        placeholder={mode === "photo" ? "Add a caption…" : "Write your status…"}
        rows={2}
        className="clay-pressed mb-4 w-full resize-none rounded-2xl bg-background px-4 py-3 text-sm outline-none placeholder:text-muted-foreground"
      />

      {mode === "text" && (
        <div className="mb-4 flex items-center justify-center gap-3">
          {STATUS_BACKGROUNDS.map((b) => (
            <Button variant="ghost"
              key={b.id}
              type="button"
              aria-label={b.label}
              onClick={() => setBg(b.id)}
              className={cn("squish h-9 w-9 rounded-full", b.className, bg === b.id && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}
            />
          ))}
        </div>
      )}

      <Button variant="ghost" type="button" onClick={submit} disabled={busy} className="clay-primary squish flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold text-primary-foreground disabled:opacity-60">
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
        Share status
      </Button>
    </BottomSheet>
  );
}
