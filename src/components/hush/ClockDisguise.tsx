import { useEffect, useMemo, useRef, useState } from "react";
import { Delete, Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLongPress } from "@/hooks/use-long-press";

const CITIES = [
  { city: "London", tz: "Europe/London" },
  { city: "New York", tz: "America/New_York" },
  { city: "Dubai", tz: "Asia/Dubai" },
  { city: "Tokyo", tz: "Asia/Tokyo" },
];

function useNow(interval = 1000) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), interval);
    return () => clearInterval(id);
  }, [interval]);
  return now;
}

function timerLabel(digits: string) {
  const d = digits.padStart(6, "0");
  return `${d.slice(0, d.length - 4)}h ${d.slice(-4, -2)}m ${d.slice(-2)}s`;
}

function toSeconds(digits: string) {
  const d = digits.padStart(6, "0");
  return parseInt(d.slice(0, d.length - 4), 10) * 3600 + parseInt(d.slice(-4, -2), 10) * 60 + parseInt(d.slice(-2), 10);
}

function fmtRemaining(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h > 0 ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function ClockDisguise({ onAttempt, onSecretHold }: { onAttempt: (pin: string) => void; onSecretHold?: () => void }) {
  const [tab, setTab] = useState<"clock" | "timer">("clock");
  const now = useNow();
  const hold = useLongPress(() => onSecretHold?.(), 2500);

  // Timer
  const [digits, setDigits] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const endRef = useRef<number>(0);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const left = Math.max(0, Math.round((endRef.current - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) {
        setRunning(false);
        try {
          navigator.vibrate?.([200, 100, 200]);
        } catch {
          /* ignore */
        }
      }
    }, 250);
    return () => clearInterval(id);
  }, [running]);

  const start = () => {
    if (!digits) return;
    if (digits.length >= 4 && digits.length <= 8) onAttempt(digits);
    const secs = toSeconds(digits);
    if (secs <= 0) return;
    endRef.current = Date.now() + secs * 1000;
    setRemaining(secs);
    setRunning(true);
  };

  const zones = useMemo(
    () =>
      CITIES.map((c) => ({
        ...c,
        time: now ? new Intl.DateTimeFormat([], { hour: "2-digit", minute: "2-digit", timeZone: c.tz }).format(now) : "--:--",
      })),
    [now],
  );

  return (
    <div className="flex h-full flex-col bg-calc-bg text-calc-display">
      <div className="flex-1 overflow-y-auto">
        {tab === "clock" ? (
          <div className="flex flex-col items-center px-6 pt-16">
            <div {...hold} className="select-none text-center">
              <div className="font-display text-[5.5rem] font-light leading-none tracking-tight tabular-nums">
                {now ? now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--:--"}
              </div>
              <div className="mt-1 font-display text-3xl font-light text-calc-muted tabular-nums">
                {now ? String(now.getSeconds()).padStart(2, "0") : "--"}
              </div>
              <div className="mt-3 text-sm text-calc-muted">
                {now ? now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }) : ""}
              </div>
            </div>
            <ul className="mt-12 w-full divide-y divide-calc-fn">
              {zones.map((z) => (
                <li key={z.tz} className="flex items-center justify-between py-4">
                  <span className="text-base">{z.city}</span>
                  <span className="font-display text-2xl font-light tabular-nums">{z.time}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex flex-col items-center px-6 pt-10">
            {remaining !== null ? (
              <>
                <div className="mt-10 font-display text-7xl font-light tabular-nums">{fmtRemaining(remaining)}</div>
                <div className="mt-10 flex gap-6">
                  <button
                    type="button"
                    aria-label="Reset timer"
                    onClick={() => {
                      setRunning(false);
                      setRemaining(null);
                      setDigits("");
                    }}
                    className="calc-key h-16 w-16 bg-calc-fn text-calc-fn-foreground"
                  >
                    <RotateCcw className="h-6 w-6" />
                  </button>
                  <button
                    type="button"
                    aria-label={running ? "Pause" : "Resume"}
                    onClick={() => {
                      if (running) setRunning(false);
                      else if (remaining > 0) {
                        endRef.current = Date.now() + remaining * 1000;
                        setRunning(true);
                      }
                    }}
                    className="calc-key h-16 w-16 bg-calc-op text-calc-op-foreground"
                  >
                    {running ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="font-display text-5xl font-light tabular-nums" aria-live="polite">
                  {timerLabel(digits)}
                </div>
                <div className="mt-8 grid w-full max-w-xs grid-cols-3 gap-3">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0"].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setDigits((d) => (d + k).replace(/^0+/, "").slice(0, 8))}
                      className="calc-key aspect-square bg-calc-key text-calc-key-foreground"
                    >
                      {k}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label="Delete digit"
                    onClick={() => setDigits((d) => d.slice(0, -1))}
                    className="calc-key aspect-square bg-calc-fn text-calc-fn-foreground"
                  >
                    <Delete className="h-6 w-6" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={start}
                  disabled={!digits}
                  className="mt-6 h-14 w-40 rounded-full bg-calc-op font-semibold text-calc-op-foreground transition active:scale-95 disabled:opacity-40"
                >
                  Start
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <nav className="grid grid-cols-2 border-t border-calc-fn pb-safe">
        {(["clock", "timer"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn("py-4 text-sm font-semibold capitalize", tab === t ? "text-calc-op" : "text-calc-muted")}
          >
            {t}
          </button>
        ))}
      </nav>
    </div>
  );
}
