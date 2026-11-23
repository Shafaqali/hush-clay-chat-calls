import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Eye, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useSignedUrl } from "@/lib/api";
import { chatTime } from "@/lib/format";
import { deleteStatus, markStatusViewed, statusBgClass, statusKeys, statusViewersQuery, type StatusGroup, type StatusUpdate } from "@/lib/status";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/hush/UserAvatar";

const DURATION = 5000;

function StatusMedia({ status }: { status: StatusUpdate }) {
  const { data: url } = useSignedUrl("statuses", status.media_path);
  if (status.media_path) {
    return url ? (
      <img src={url} alt="" className="max-h-full max-w-full rounded-2xl object-contain" />
    ) : (
      <div className="h-40 w-40 animate-pulse rounded-2xl bg-status-foreground/10" />
    );
  }
  return (
    <div className={cn("flex h-full w-full items-center justify-center px-8", statusBgClass(status.bg_color))}>
      <p className="text-center font-display text-2xl font-semibold leading-snug text-status-foreground ">{status.caption}</p>
    </div>
  );
}

function ViewersList({ status }: { status: StatusUpdate }) {
  const { data } = useQuery(statusViewersQuery(status.id));
  return (
    <div className="w-full max-w-sm rounded-2xl bg-status-backdrop/60 p-3 backdrop-blur-md">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-status-foreground/80">
        <Eye className="h-3.5 w-3.5" /> Seen by {data?.length ?? 0}
      </p>
      {data?.length ? (
        <ul className="max-h-40 space-y-2 overflow-y-auto">
          {data.map((v) => (
            <li key={v.viewer_id} className="flex items-center gap-2 text-sm text-status-foreground">
              <UserAvatar path={v.profile?.avatar_url} name={v.profile?.display_name ?? "?"} size={28} />
              <span className="flex-1 truncate">{v.profile?.display_name ?? "Unknown"}</span>
              <span className="text-xs text-status-foreground/60">{chatTime(v.viewed_at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-status-foreground/50">No views yet</p>
      )}
    </div>
  );
}

export function StatusViewer({
  groups,
  groupIndex,
  me,
  onClose,
  onGroupChange,
}: {
  groups: StatusGroup[];
  groupIndex: number;
  me: string;
  onClose: () => void;
  onGroupChange: (i: number) => void;
}) {
  const qc = useQueryClient();
  const group = groups[groupIndex];
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [showViews, setShowViews] = useState(false);
  const timer = useRef<number | null>(null);
  const isMine = group?.owner.id === me;
  const status = group?.items[index];

  const goNext = useCallback(() => {
    if (!group) return;
    if (index < group.items.length - 1) {
      setIndex(index + 1);
    } else if (groupIndex < groups.length - 1) {
      onGroupChange(groupIndex + 1);
      setIndex(0);
    } else {
      onClose();
    }
  }, [group, index, groupIndex, groups.length, onClose, onGroupChange]);

  const goPrev = useCallback(() => {
    if (index > 0) setIndex(index - 1);
    else if (groupIndex > 0) {
      onGroupChange(groupIndex - 1);
      setIndex(0);
    }
  }, [index, groupIndex, onGroupChange]);

  // Reset per-status progress + record the view
  useEffect(() => {
    if (!status || !group) return;
    setProgress(0);

    if (!isMine && !group.viewed.has(status.id)) {
      void markStatusViewed(status.id, me).then(() => qc.invalidateQueries({ queryKey: statusKeys.all })).catch(() => toast.error("Could not mark status as viewed"));
    }
    if (showViews) return;
    const started = Date.now();
    timer.current = window.setInterval(() => {
      const p = (Date.now() - started) / DURATION;
      if (p >= 1) {
        if (timer.current) window.clearInterval(timer.current);
        goNext();
      } else {
        setProgress(p);
      }
    }, 50);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [status?.id, showViews]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!group || !status) return null;

  const remove = async () => {
    try {
      await deleteStatus(status);
      toast.success("Status deleted");
      qc.invalidateQueries({ queryKey: statusKeys.all });
      onClose();
    } catch (e) {
      toast.error("Could not delete status");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-status-backdrop/95" role="dialog" aria-label="Status viewer">
      {/* Progress bars */}
      <div className="flex gap-1 px-3 pt-3">
        {group.items.map((s, i) => (
          <div key={s.id} className="h-1 flex-1 overflow-hidden rounded-full bg-status-foreground/25">
            <div
              className="h-full rounded-full bg-status-foreground transition-none"
              style={{ width: i < index ? "100%" : i === index ? `${Math.min(100, progress * 100)}%` : "0%" }}
            />
          </div>
        ))}
      </div>

      {/* Header */}
      <div className="flex items-center gap-3 px-3 py-3">
        <UserAvatar path={group.owner.avatar_url} name={group.owner.display_name} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-status-foreground">{isMine ? "My status" : group.owner.display_name}</p>
          <p className="text-xs text-status-foreground/60">{chatTime(status.created_at)}</p>
        </div>
        {isMine && (
          <Button variant="ghost" type="button" aria-label="Delete status" onClick={remove} className="squish flex h-10 w-10 items-center justify-center rounded-full text-status-foreground/80 hover:bg-status-foreground/10">
            <Trash2 className="h-5 w-5" />
          </Button>
        )}
        <Button variant="ghost" type="button" aria-label="Close" onClick={onClose} className="squish flex h-10 w-10 items-center justify-center rounded-full text-status-foreground/80 hover:bg-status-foreground/10">
          <X className="h-5 w-5" />
        </Button>
      </div>

      {/* Body */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <StatusMedia status={status} />
        {/* Tap zones */}
        <Button variant="ghost" type="button" aria-label="Previous" className="absolute inset-y-0 left-0 h-full w-1/3 rounded-none p-0 hover:bg-transparent" onClick={goPrev} />
        <Button variant="ghost" type="button" aria-label="Next" className="absolute inset-y-0 right-0 h-full w-1/3 rounded-none p-0 hover:bg-transparent" onClick={goNext} />
        {groupIndex > 0 && (
          <Button variant="ghost" type="button" aria-label="Previous person" onClick={() => { onGroupChange(groupIndex - 1); setIndex(0); }} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-status-backdrop/40 p-2 text-status-foreground/70">
            <ChevronLeft className="h-5 w-5" />
          </Button>
        )}
        {groupIndex < groups.length - 1 && (
          <Button variant="ghost" type="button" aria-label="Next person" onClick={() => { onGroupChange(groupIndex + 1); setIndex(0); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-status-backdrop/40 p-2 text-status-foreground/70">
            <ChevronRight className="h-5 w-5" />
          </Button>
        )}
      </div>

      {/* Footer: caption for photo statuses, views for mine */}
      <div className="flex flex-col items-center gap-2 px-4 pb-6 pb-safe pt-2">
        {status.media_path && status.caption && <p className="max-w-md text-center text-sm text-status-foreground/90">{status.caption}</p>}
        {isMine &&
          (showViews ? (
            <ViewersList status={status} />
          ) : (
            <Button variant="ghost" type="button" onClick={() => setShowViews(true)} className="flex items-center gap-1.5 rounded-full bg-status-foreground/10 px-4 py-2 text-xs font-semibold text-status-foreground">
              <Eye className="h-4 w-4" /> Views
            </Button>
          ))}
      </div>
    </div>
  );
}
