import { fmt } from "@/lib/format";

/** A signed change: ▲ green / ▼ red / muted dash. Arrow + color, so it never relies on color alone. */
export function Delta({ value, format = fmt }: { value: number | null | undefined; format?: (n: number) => string }) {
  if (value == null) return <span className="text-muted-foreground">–</span>;
  if (value === 0) return <span className="text-muted-foreground">0</span>;
  return value > 0
    ? <span className="text-good">▲ {format(value)}</span>
    : <span className="text-bad">▼ {format(-value)}</span>;
}

/** Rank movement arrow (lower number = better), e.g. kingdom rank #5 → #4 shows ▲. */
export function RankMove({ now, was, label = (n) => `#${n}`, higherIsBetter = false }: {
  now: number | null | undefined; was: number | null | undefined; label?: (n: number) => string; higherIsBetter?: boolean;
}) {
  if (now == null || was == null || now === was) return null;
  const up = higherIsBetter ? now > was : now < was;
  return <span className={up ? "text-good" : "text-bad"} title={`was ${label(was)}`}>{up ? "▲" : "▼"}</span>;
}
