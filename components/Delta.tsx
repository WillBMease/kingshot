import { fmt } from "@/lib/format";

/** A signed change: ▲ green / ▼ red / muted dash. Arrow + color, so it never relies on color alone. */
export function Delta({ value, format = fmt }: { value: number | null | undefined; format?: (n: number) => string }) {
  if (value == null) return <span className="zero">–</span>;
  if (value === 0) return <span className="zero">0</span>;
  return value > 0
    ? <span className="up">▲ {format(value)}</span>
    : <span className="down">▼ {format(-value)}</span>;
}
