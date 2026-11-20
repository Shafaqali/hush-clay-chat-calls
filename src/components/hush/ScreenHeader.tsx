import { ArrowLeft } from "lucide-react";
import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ScreenHeader({
  title,
  subtitle,
  back,
  right,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: boolean | (() => void);
  right?: ReactNode;
  className?: string;
}) {
  const router = useRouter();
  return (
    <header className={cn("flex h-16 shrink-0 items-center gap-2 bg-background/90 px-3 backdrop-blur-md", className)}>
      {back && (
        <button
          type="button"
          aria-label="Back"
          onClick={() => (typeof back === "function" ? back() : router.history.back())}
          className="clay-sm squish flex h-10 w-10 items-center justify-center rounded-full text-foreground"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      )}
      <div className={cn("min-w-0 flex-1", !back && "pl-2")}>
        <h1 className="truncate font-display text-lg font-semibold leading-tight">{title}</h1>
        {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {right && <div className="flex items-center gap-2">{right}</div>}
    </header>
  );
}

export function IconButton({
  label,
  onClick,
  children,
  className,
  badge,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  badge?: number;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn("clay-sm squish relative flex h-10 w-10 items-center justify-center rounded-full text-foreground", className)}
    >
      {children}
      {!!badge && (
        <span className="clay-primary absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 py-16 text-center animate-fade-in">
      <div className="clay mb-4 flex h-16 w-16 items-center justify-center rounded-[22px] text-primary">{icon}</div>
      <h2 className="font-display text-base font-bold">{title}</h2>
      {body && <p className="mt-1.5 max-w-xs text-sm text-muted-foreground">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-3 px-4 py-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="clay-sm flex items-center gap-3 rounded-[24px] px-4 py-3">
          <div className="h-12 w-12 animate-pulse rounded-full bg-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-1/3 animate-pulse rounded-full bg-muted" />
            <div className="h-3 w-2/3 animate-pulse rounded-full bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
