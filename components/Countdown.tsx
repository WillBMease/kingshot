"use client";
// "2 days 4 h", ticking down. Shows the server's time until the browser takes over.
import { useSyncExternalStore } from "react";

const MIN = 60_000;
const subscribe = (f: () => void) => { const t = setInterval(f, 15_000); return () => clearInterval(t); };
const minute = () => Math.floor(Date.now() / MIN) * MIN;

export function left(ms: number): string {
  const m = Math.max(0, Math.ceil(ms / MIN)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${d} ${d === 1 ? "day" : "days"} ${h} h` : h ? `${h} h ${m % 60} min` : `${m} min`;
}

export function Countdown({ to, now }: { to: number; now: number }) {
  const at = useSyncExternalStore(subscribe, minute, () => now);
  return <span className="whitespace-nowrap" suppressHydrationWarning>{left(to - at)}</span>;
}
