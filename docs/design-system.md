# Design system

Tailwind CSS v4 + [shadcn/ui](https://ui.shadcn.com) (Radix, "nova" style), themed with the app's own
palette. The app is dark only (`<html class="dark">`); there is no light theme.

## Where things live

| Path | What |
| --- | --- |
| `app/globals.css` | Theme tokens (CSS variables) and their Tailwind names; nothing page-specific |
| `components/ui/*` | shadcn components, added with `npx shadcn@latest add <name>`. Edit them freely: they're ours |
| `components/kit.tsx` | App building blocks: `PageHeader`, `Tag`, `Section`, `StatGrid`/`Stat`, `Note`, `Problem`, `Empty`, `Placeholder`, `Subhead`, `Columns` |
| `components/table-kit.tsx` | Table helpers on top of `ui/table`: `TH`, `NUM`, `EDGE`, `STICKY`, `CARD_GRID`, `ShareBar`, `SortHead` |
| `components/Delta.tsx` | `Delta` (▲ green / ▼ red change) and `RankMove` |
| `components/Avatar.tsx` | `Avatar` and `MemberLink` (avatar + name + id, links to the member page) |
| `lib/utils.ts` | `cn()` for merging class names |

## Tokens

Use these as Tailwind colours (`bg-*`, `text-*`, `border-*`, `fill-*`, `stroke-*`):

| Token | Use |
| --- | --- |
| `background`, `foreground`, `card`, `muted-foreground`, `border` | shadcn basics: page, text, cards, secondary text, lines |
| `brand` / `brand-soft` | Brass accent: our alliance, the active tab, the `[TAG]` in titles, highlighted rows (`bg-brand-soft`) |
| `info` / `info-soft` | Neutral highlight: new members, selected nav item, "events" calendar category |
| `good`, `warn`, `bad` (+ `-soft`) | Growth / needs attention / decline or failure. Always pair colour with an arrow, icon or word |
| `series`, `grid` | Chart line and gridlines |
| `well` | Recessed tile inside a card (hero cards), row hover |

Badges have matching variants: `<Badge variant="good|warn|bad|info|brand|muted">`.

Fonts: `font-display` (Cinzel) for page and section titles only, `font-sans` (Inter) for text,
`font-mono` (JetBrains Mono) for numbers. Numbers are tabular everywhere.

## Phone first, more on a laptop

Most visits are quick checks on a phone; deeper digging happens on a laptop. So:

- **Design at 375px wide first**, then add with `sm:` (640px), `md:` (768px), `lg:` (1024px).
- **Headline numbers first.** `StatGrid` is 2 per row on phones and 5 on laptops.
- **Tables:** keep the 3–4 columns that answer the quick question visible on phones (who, how much,
  which way it's moving, any flag). Hide the rest with `hidden md:table-cell` (or `lg:`) on both the
  `<th>` and `<td>`. Keep the first column sticky (`sticky left-0 z-10 bg-card`) so wide tables still
  scroll sideways with names visible. Truncate long names (`MemberLink` does) instead of wrapping.
- **Long tables** go inside `<ShowMore rows={n} noun="members">` (`components/ShowMore.tsx`): the first
  10 rows on phones and 25 on wider screens, with a "Show all" button. Don't use scroll boxes inside
  the page; they trap the thumb on phones.
- **Sections** stack on phones; side-by-side layouts use `Columns` or `md:grid-cols-2`.
- **Tap targets** at least 32px tall; filter chips scroll sideways instead of wrapping into many rows.
- **Hover-only details** (`title`, tooltips) are extras. Anything important must be visible without hover.

## Conventions

- Compose pages from `components/kit.tsx` and shadcn components; reach for raw Tailwind only for
  layout inside them. Don't add page-specific CSS to `globals.css`.
- `Section` wraps each block in a card with a display-font title. Use `flush` for edge-to-edge tables.
- Status colours carry meaning; don't use them for decoration.
- No coloured left-border stripes on cards or callouts. Carry tone with a small icon next to the text
  (see `Note`, `Problem`, `Insights`), and separate items with hairlines or spacing, not boxes.
- Inline sparklines in table rows are hand-rolled SVG (`Sparkline`).

## Charts

Recharts through shadcn's `components/ui/chart.tsx`. Ready-made charts:

| Component | Where | Shows |
| --- | --- | --- |
| `TrendChart` (`components/TrendChart.tsx`) | alliance overview, member page | one value over time (area + crosshair tooltip with day-over-day change) |
| `GrowthDistribution` (`components/charts.tsx`) | alliance overview | how many members gained how much % over 7 days |
| `PowerRace` (`components/charts.tsx`) | kingdom | power over time for us + the 4 strongest alliances |

Rules (from the data-viz checklist):

- **One measure per chart, one y-axis.** Two measures → two charts.
- **Single series** use `var(--series)`. **Multi-series** use `--cat-1` … `--cat-5` in that fixed order, with
  our alliance always `--cat-1` (brand brass). The order was checked for colour-blind separation on the
  card surface; don't reorder or add a 6th colour (group the rest as "Other").
- **Status colours** (`good`/`warn`/`bad`) are not series colours.
- Multi-series charts get a legend; every chart gets a tooltip (`ChartTip`) and a table nearby with the
  same numbers. Tooltips open on tap, so nothing needs hover.
