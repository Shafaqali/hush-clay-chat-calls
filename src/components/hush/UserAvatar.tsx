import { cn } from "@/lib/utils";
import { useSignedUrl } from "@/lib/api";
import { initials } from "@/lib/format";

const HUES = [168, 210, 25, 290, 60, 340, 120, 250];

function hueFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return HUES[h % HUES.length];
}

export function UserAvatar({
  path,
  name,
  seed,
  size = 48,
  online,
  className,
}: {
  path: string | null | undefined;
  name: string;
  seed?: string | undefined;
  size?: number;
  online?: boolean | undefined;
  className?: string | undefined;
}) {
  const { data: url } = useSignedUrl("avatars", path);
  const hue = hueFor(seed ?? name);
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }}>
      {url ? (
        <img src={url} alt="" className="h-full w-full rounded-full object-cover" width={size} height={size} />
      ) : (
        <div
          aria-hidden
          className="flex h-full w-full items-center justify-center rounded-full font-semibold"
          style={{
            // Deterministic per-user tint derived from the theme's chroma range
            background: `oklch(0.86 0.06 ${hue})`,
            color: `oklch(0.32 0.08 ${hue})`,
            fontSize: size * 0.38,
          }}
        >
          {initials(name) || "?"}
        </div>
      )}
      {online && (
        <span
          className="absolute bottom-0 right-0 block rounded-full border-2 border-background bg-online"
          style={{ width: Math.max(10, size * 0.26), height: Math.max(10, size * 0.26) }}
          aria-label="Online"
        />
      )}
    </div>
  );
}
