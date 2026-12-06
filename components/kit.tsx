// App-level building blocks on top of shadcn/ui. Pages compose these instead of styling from scratch,
// so spacing, type and colour stay consistent. See docs/design-system.md.
import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, Info, TriangleAlert } from "lucide-react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Page title row: display-font title, optional muted subtitle, optional actions on the right. */
export function PageHeader({ title, sub, back, actions, className }: {
  title: ReactNode; sub?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; className?: string;
}) {
  return (
    <header className={cn("mb-4 sm:mb-5", className)}>
      {back && (
        <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-3.5" />{back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="font-display text-2xl leading-tight tracking-wide sm:text-[28px]">{title}</h1>
          {sub && <p className="mt-1 text-[13px] text-muted-foreground">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/** The alliance tag in brand colour, e.g. <Tag>IXO</Tag> → [IXO]. */
export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("text-brand", className)}>[{children}]</span>;
}

/** A titled card section. `flush` drops the content padding so tables can run edge to edge. */
export function Section({ title, description, action, flush, className, contentClassName, children, id }: {
  title?: ReactNode; description?: ReactNode; action?: ReactNode; flush?: boolean;
  className?: string; contentClassName?: string; children: ReactNode; id?: string;
}) {
  return (
    <Card id={id} className={cn("mb-4 gap-3 sm:gap-4", flush && "pb-0", className)}>
      {(title || description || action) && (
        <CardHeader>
          {title && <CardTitle className="font-display text-base tracking-wide sm:text-[17px]">{title}</CardTitle>}
          {description && <CardDescription className="text-[13px]">{description}</CardDescription>}
          {action && <CardAction>{action}</CardAction>}
        </CardHeader>
      )}
      <CardContent className={cn(flush && "px-0", contentClassName)}>{children}</CardContent>
    </Card>
  );
}

/** Responsive grid of headline numbers: 2 per row on phones, up to `cols` on wide screens. */
export function StatGrid({ children, cols = 5, className }: { children: ReactNode; cols?: 3 | 4 | 5; className?: string }) {
  const wide = { 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5" }[cols];
  return <div className={cn("mb-4 grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3", wide, className)}>{children}</div>;
}

/** One headline number. */
export function Stat({ label, value, foot, className }: { label: ReactNode; value: ReactNode; foot?: ReactNode; className?: string }) {
  return (
    <Card size="sm" className={cn("gap-1 px-3 sm:px-4", className)}>
      <div className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{label}</div>
      <div className="font-mono text-xl leading-tight font-semibold sm:text-[26px]">{value}</div>
      {foot && <div className="text-xs text-muted-foreground">{foot}</div>}
    </Card>
  );
}

/** Explanatory note: quiet, with an info icon. Brand colour stays reserved for "us". */
export function Note({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("mb-4 flex gap-2.5 rounded-lg border bg-card/60 px-3 py-2.5 text-[13px] text-muted-foreground [&_strong]:text-foreground", className)}>
      <Info aria-hidden className="mt-0.5 size-4 flex-none" />
      <span>{children}</span>
    </p>
  );
}

/** Problem banner (failed job, stale data). Put the headline in <strong>. */
export function Problem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="alert" className={cn("mb-4 flex gap-2.5 rounded-lg bg-bad-soft px-3 py-2.5 text-[13px] [&_strong]:text-bad", className)}>
      <TriangleAlert aria-hidden className="mt-0.5 size-4 flex-none text-bad" />
      <span>{children}</span>
    </p>
  );
}

/** Centered muted text for "no data yet" states. Inside a Section, or standalone (`card`). */
export function Empty({ children, card }: { children: ReactNode; card?: boolean }) {
  const text = <div className="py-6 text-center text-muted-foreground">{children}</div>;
  return card ? <Card className="mb-4 px-4">{text}</Card> : text;
}

/** Loading placeholder sized like the content it replaces. */
export function Placeholder({ className }: { className?: string }) {
  return <div className={cn("mb-4 h-32 animate-pulse rounded-xl bg-card ring-1 ring-foreground/10", className)} />;
}

/** Small uppercase label above a group inside a section. */
export function Subhead({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={cn("mt-1 mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase", className)}>{children}</h3>;
}

/** Two columns on large screens, stacked on smaller ones. */
export function Columns({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid gap-x-4 lg:grid-cols-[3fr_2fr]", className)}>{children}</div>;
}
