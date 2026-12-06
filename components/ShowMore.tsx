"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

// Literal class strings so Tailwind generates them: rows past the limit are hidden until expanded.
const HIDE = {
  phone: { 5: "max-md:[&_tbody_tr:nth-child(n+6)]:hidden", 10: "max-md:[&_tbody_tr:nth-child(n+11)]:hidden" },
  wide: { 10: "md:[&_tbody_tr:nth-child(n+11)]:hidden", 15: "md:[&_tbody_tr:nth-child(n+16)]:hidden", 25: "md:[&_tbody_tr:nth-child(n+26)]:hidden" },
} as const;

/**
 * Wraps a long table so it shows its first rows (10 on phones, 25 on wider screens by default) with a
 * "Show all" button underneath. Rows are only hidden, so sorting and filtering still cover the whole
 * list and the first rows are always the top of the current order. `rows` is the number of body rows.
 */
export function ShowMore({ rows, noun = "rows", phone = 10, wide = 25, children }: {
  rows: number; noun?: string; phone?: 5 | 10; wide?: 10 | 15 | 25; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  if (rows <= phone) return <>{children}</>;

  const collapse = () => {
    setOpen(false);
    // keep the reader at the table instead of far below it
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
  };

  return (
    <div ref={top} className="scroll-mt-24">
      <div className={cn(!open && [HIDE.phone[phone], HIDE.wide[wide]])}>{children}</div>
      <Button
        type="button"
        variant="ghost"
        onClick={open ? collapse : () => setOpen(true)}
        aria-expanded={open}
        className={cn(
          "h-10 w-full rounded-none rounded-b-xl border-t text-[13px] text-muted-foreground hover:text-foreground",
          rows <= wide && "md:hidden",
        )}
      >
        {open
          ? <>Show fewer <ChevronUp /></>
          : <>Show all {rows} {noun} <ChevronDown /></>}
      </Button>
    </div>
  );
}
