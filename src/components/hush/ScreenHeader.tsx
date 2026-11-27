import { ArrowLeft } from "lucide-react";
import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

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
    <header className={cn("flex min-h-20 shrink-0 items-center gap-3 bg-background/90 px-5 py-4 backdrop-blur-md", className)}>
      {back && (
        <Button
          variant="bubble"
          size="icon"
          type="button"
          aria-label="Back"
          onClick={() => (typeof back === "function" ? back() : router.history.back())}
          className="h-10 w-10 rounded-full"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-display text-xl font-semibold leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 truncate text-xs text-muted-foreground">{subtitle}</p>}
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
    <Button
      variant="bubble"
      size="icon"
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn("relative h-10 w-10 rounded-full", className)}
    >
      {children}
      {!!badge && (
        <span className="clay-primary absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Button>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 py-16 text-center animate-fade-in">
      <div className="clay-sm mb-5 flex h-16 w-16 items-center justify-center rounded-full text-primary">{icon}</div>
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
