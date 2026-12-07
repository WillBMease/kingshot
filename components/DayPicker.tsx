"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/utils";

/** A dropdown of tracked days that sets `?on=` (the newest day clears it). */
export function DayPicker({ days, value, label }: { days: string[]; value: string; label: string }) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const latest = days.at(-1);
  return (
    <label className="inline-flex items-center gap-2 text-[13px] text-muted-foreground">
      {label}
      <select
        value={value}
        onChange={(e) => start(() => router.push(e.target.value === latest ? path : `${path}?on=${e.target.value}`, { scroll: false }))}
        className={cn("h-8 rounded-md border bg-card px-2 font-mono text-xs text-foreground", pending && "opacity-60")}
      >
        {[...days].reverse().map((d) => <option key={d} value={d}>{d === latest ? `${d} (latest)` : d}</option>)}
      </select>
    </label>
  );
}
