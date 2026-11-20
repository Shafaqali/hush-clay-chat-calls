import iconHush from "@/assets/icon-hush.jpg";
import { cn } from "@/lib/utils";

export function LogoMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <img
      src={iconHush}
      alt="Hush"
      width={size}
      height={size}
      className={cn("rounded-[22%] shadow-soft", className)}
      style={{ width: size, height: size }}
    />
  );
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("font-display text-2xl font-semibold tracking-tight", className)}>hush</span>;
}
