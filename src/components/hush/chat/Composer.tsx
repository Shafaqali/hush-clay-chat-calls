import { useEffect, useRef, useState } from "react";
import { FileText, Image as ImageIcon, Mic, Paperclip, Send, Smile, Square, Trash2, X, Pencil, Reply } from "lucide-react";
import { toast } from "sonner";
import { EMOJIS } from "./emoji";
import { duration, fileSize } from "@/lib/format";
import { kindForFile, type UIMessage } from "@/hooks/use-conversation";
import { cn } from "@/lib/utils";

const MAX_BYTES = 25 * 1024 * 1024;

export function Composer({
  replyTo,
  replyAuthor,
  editing,
  onCancelContext,
  onSendText,
  onSendFile,
  onEdit,
  onTyping,
}: {
  replyTo: UIMessage | null;
  replyAuthor: string;
  editing: UIMessage | null;
  onCancelContext: () => void;
  onSendText: (text: string) => void;
  onSendFile: (file: File, caption: string, durationMs?: number) => void;
  onEdit: (text: string) => Promise<void>;
  onTyping: () => void;
}) {
  const [text, setText] = useState("");
  const [emoji, setEmoji] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pending, setPending] = useState<{ file: File; url: string | null } | null>(null);
  const [rec, setRec] = useState<{ start: number; elapsed: number } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const discard = useRef(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      setText(editing.content ?? "");
      ta.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    if (replyTo) ta.current?.focus();
  }, [replyTo]);

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 140) + "px";
  }, [text]);

  useEffect(() => {
    if (!rec) return undefined;
    const id = setInterval(() => setRec((r) => (r ? { ...r, elapsed: Date.now() - r.start } : r)), 200);
    return () => clearInterval(id);
  }, [rec?.start]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (f: File | undefined) => {
    setMenu(false);
    if (!f) return;
    if (f.size > MAX_BYTES) { toast.error("Files must be 25 MB or smaller"); return; }
    const k = kindForFile(f);
    setPending({ file: f, url: k === "image" || k === "video" ? URL.createObjectURL(f) : null });
  };

  const submit = async () => {
    const t = text.trim();
    if (editing) {
      if (!t) return;
      try {
        await onEdit(t);
        setText("");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not edit");
      }
      return;
    }
    if (pending) {
      onSendFile(pending.file, t);
      setPending(null);
      setText("");
      return;
    }
    if (!t) return;
    onSendText(t);
    setText("");
    setEmoji(false);
  };

  const startRec = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      { toast.error("Voice recording isn't supported in this browser"); return; }
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      discard.current = false;
      const start = Date.now();
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const ms = Date.now() - start;
        setRec(null);
        if (discard.current || ms < 700) return;
        const type = r.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const file = new File(chunks.current, `voice-${new Date().toISOString().replace(/[:.]/g, "-")}.${ext}`, { type });
        onSendFile(file, "", ms);
      };
      recorder.current = r;
      r.start(250);
      setRec({ start, elapsed: 0 });
    } catch {
      toast.error("Microphone access was blocked");
    }
  };

  const stopRec = (send: boolean) => {
    discard.current = !send;
    recorder.current?.stop();
    recorder.current = null;
  };

  const canSend = !!text.trim() || !!pending;

  return (
    <div className="shrink-0 bg-background pb-safe">
      {(replyTo || editing) && (
        <div className="flex items-center gap-2 px-3 pt-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border-l-4 border-primary bg-muted px-3 py-1.5">
            {editing ? <Pencil className="h-4 w-4 shrink-0 text-primary" /> : <Reply className="h-4 w-4 shrink-0 text-primary" />}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-primary">{editing ? "Edit message" : `Replying to ${replyAuthor}`}</div>
              <div className="truncate text-xs text-muted-foreground">{(editing ?? replyTo)?.content ?? (editing ?? replyTo)?.attachment_name ?? "Attachment"}</div>
            </div>
          </div>
          <button type="button" aria-label="Cancel" onClick={() => { onCancelContext(); if (editing) setText(""); }} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {pending && (
        <div className="mx-3 mt-2 flex items-center gap-3 rounded-2xl bg-muted p-2 animate-pop-in">
          {pending.url && pending.file.type.startsWith("image/") ? (
            <img src={pending.url} alt="" className="h-16 w-16 rounded-xl object-cover" />
          ) : pending.url ? (
            <video src={pending.url} className="h-16 w-16 rounded-xl object-cover" muted />
          ) : (
            <span className="flex h-16 w-16 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <FileText className="h-7 w-7" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{pending.file.name}</div>
            <div className="text-xs text-muted-foreground">{fileSize(pending.file.size)} · add a caption below</div>
          </div>
          <button type="button" aria-label="Remove attachment" onClick={() => setPending(null)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-background">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {emoji && (
        <div className="mx-3 mt-2 grid max-h-48 grid-cols-10 gap-0.5 overflow-y-auto rounded-2xl bg-muted p-2 animate-pop-in">
          {EMOJIS.map((e) => (
            <button key={e} type="button" className="flex aspect-square items-center justify-center rounded-lg text-xl hover:bg-background" onClick={() => setText((t) => t + e)}>
              {e}
            </button>
          ))}
        </div>
      )}

      <div className="relative flex items-end gap-2.5 px-3 py-2.5">
        {rec ? (
          <div className="clay-sm flex h-12 flex-1 items-center gap-3 rounded-full px-4">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" />
            <span className="font-display tabular-nums">{duration(rec.elapsed)}</span>
            <span className="flex-1 text-sm text-muted-foreground">Recording…</span>
            <button type="button" aria-label="Discard recording" onClick={() => stopRec(false)} className="text-destructive">
              <Trash2 className="h-5 w-5" />
            </button>
          </div>
        ) : (
          <div className="clay-sm flex min-h-12 min-w-0 flex-1 items-end rounded-[28px] border border-border/50 pl-1.5 pr-1.5 focus-within:border-primary/40">
            <button type="button" aria-label="Emoji" onClick={() => setEmoji((v) => !v)} className={cn("flex h-12 w-10 shrink-0 items-center justify-center text-muted-foreground", emoji && "text-primary")}>
              <Smile className="h-5 w-5" />
            </button>
            <textarea
              ref={ta}
              rows={1}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                onTyping();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={pending ? "Add a caption" : "Message"}
              maxLength={4000}
              className="max-h-36 min-w-0 flex-1 resize-none bg-transparent py-3 text-[15px] leading-6 outline-none placeholder:text-muted-foreground"
              aria-label="Message"
            />
            {!editing && (
              <button type="button" aria-label="Attach" onClick={() => setMenu((v) => !v)} className="flex h-12 w-10 shrink-0 items-center justify-center text-muted-foreground">
                <Paperclip className="h-5 w-5" />
              </button>
            )}
          </div>
        )}

        {menu && (
          <div className="absolute bottom-16 right-16 z-10 w-52 overflow-hidden rounded-2xl border border-border bg-popover p-1 shadow-soft animate-pop-in">
            <button type="button" onClick={() => mediaInput.current?.click()} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-muted">
              <ImageIcon className="h-5 w-5 text-primary" /> Photo or video
            </button>
            <button type="button" onClick={() => docInput.current?.click()} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-muted">
              <FileText className="h-5 w-5 text-primary" /> Document
            </button>
          </div>
        )}
        <input ref={mediaInput} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={docInput} type="file" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />

        {rec ? (
          <button type="button" aria-label="Send voice message" onClick={() => stopRec(true)} className="clay-primary squish flex h-12 w-12 shrink-0 items-center justify-center rounded-full">
            <Square className="h-4 w-4 fill-current" />
          </button>
        ) : canSend || editing ? (
          <button type="button" aria-label={editing ? "Save edit" : "Send"} onClick={submit} className="clay-primary squish flex h-12 w-12 shrink-0 items-center justify-center rounded-full">
            <Send className="h-5 w-5" />
          </button>
        ) : (
          <button type="button" aria-label="Record voice message" onClick={startRec} className="clay-primary squish flex h-12 w-12 shrink-0 items-center justify-center rounded-full">
            <Mic className="h-5 w-5" />
          </button>
        )}
      </div>
    </div>
  );
}
