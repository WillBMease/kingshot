# [IXO] Roster Tracker

A Next.js app that tracks alliance growth in Kingshot kingdom #2567 from daily
[MightPulse API](https://api.mightpulse.com/) snapshots. It tracks several alliances (IXO and its
sister alliance FLO); edit `ALLIANCES` in `lib/config.ts` to change them. Each alliance is pinned to
its permanent alliance id, so a tag change is caught instead of silently tracking someone else.

- `/IXO`, `/FLO`: one dashboard per alliance with a switcher at the top. It shows:
  - headline numbers, auto-generated insights (top gainers, fastest growers, inactivity, rank
    changes, TC upgrades, joins and departures including moves between tracked alliances, kingdom
    position and gaps, power concentration) and a power trend;
  - a sortable, filterable member table (tracked-growth sparklines, 1/7/30-day gains, flat-power
    flags, rank changes, CSV export);
  - breakdowns by alliance rank, Town Center level and power band;
  - combat readiness from full profiles: a sortable table of troop tier, VIP, defense heroes, Red
    gear, gear enhancement, mastery, exclusive gear, governor gear and kingdom ranks; which heroes the
    alliance fields; troop tiers; how many members sit in the kingdom top 10/50/100 per leaderboard;
  - the kingdom alliance board and recent departures.
- `/member/[uid]`: one member's power chart and daily log across every tracked alliance, their
  arena defense heroes (skills, exclusive gear, each gear piece's enhancement, mastery and quality),
  troops, VIP, governor gear (when not hidden), kingdom leaderboard ranks, and hero/gear upgrades
  since tracking started.

Snapshots request full member profiles (`members_full`), which cost the same as basic ones. Hero
lineups and governor gear are stored once per distinct version in `roster.profile_blobs`;
`roster.member_profiles` holds the per-day VIP, troops and leaderboard ranks. Raw API responses are
gzipped in `data/raw/`. The troops field isn't in MightPulse's docs and may lag behind the game.

## Setup

```bash
npm install
echo 'MIGHTPULSE_KEY=kss_...' > .env.local
npm run snapshot   # snapshot every tracked alliance (~1 request per member + 1; about 200/day for IXO + FLO)
npm run dev        # http://localhost:3000
```

History lives in Postgres, in a `roster` schema in the `kingshot` database
(`postgresql://localhost:5432/kingshot` by default; set `DATABASE_URL` to change it). The tables are
created automatically on first use:

- `roster.snapshots`: one row per run, with alliance totals
- `roster.member_snapshots`: one row per member per run (power, TC, kills, rank)
- `roster.kingdom_alliances`: the kingdom's top 30 alliances per run

Raw API responses are kept in `data/raw/`. Pages read the database at request time, so a new
snapshot shows up on the next page load. Postgres.app needs to be running (turn on "Automatically
start at login" in its settings); if it isn't, pages show an error with that fix.

`data/roster.db` is the old SQLite history, copied into Postgres with
`node scripts/migrate-from-sqlite.ts`. It's no longer used and can be deleted.

Track a different alliance with `ROSTER_KID` and `ROSTER_TAG` (the tag is case-sensitive).

## Always-on server

A second launchd agent (`scripts/com.kingshot.roster-web.plist`) keeps the production build running
at http://localhost:2567, starting at login and restarting if it exits. Logs go to
`data/logs/server.log`. After changing code, run `npm run redeploy` (builds, then restarts it).

## Daily snapshots

`scripts/run-daily.sh` runs from a launchd agent (`scripts/com.kingshot.roster-tracker.plist`) at
3:00 PM local, about an hour before the 00:00 UTC reset, then retries at 4:30, 6, 8 and 11 PM. Retries
pass `--if-missing`, so they do nothing once the day has a snapshot. Snapshots are grouped into
"tracking days" shifted 12h from UTC (`lib/days.ts`), so a late run after midnight UTC still counts
for the right day.

Each attempt is recorded in the `roster.runs` table. A failure shows a red banner on the dashboard and
a macOS notification, and the dashboard also warns when the newest snapshot is over 30 hours old. Logs
go to `data/logs/run.log`. After each snapshot the job also stores new event boards (`npm run events`).

```bash
launchctl kickstart gui/$(id -u)/com.kingshot.roster-tracker   # run it now (skips if today is done)
npm run snapshot                                               # force a snapshot now
launchctl bootout gui/$(id -u)/com.kingshot.roster-tracker     # stop the schedule
```

## Participation, events and KvK

- **`/[tag]/participation`**: one row per member with 7-day growth, days without growth, placements on
  the latest kingdom event boards, KvK prep points per day (with a Mighty key) and flags. Filters,
  sorting and CSV export. Event and KvK boards only publish the top 100, so a blank cell means "below
  the board's last place", never "zero".
- **`/events`**: Officer Project, Armament Competition, All Out and Strongest Governor boards (free API).
  MightPulse captures each once, shortly before the event ends. `scripts/events.ts` stores new ones
  (1 request for the list + 1 per new event).
- **`/calendar`**: the in-game event calendar (Mighty key) as a day-by-day timeline, with what's running now and
  what starts next. `scripts/calendar.ts` stores it hourly (1 request) and keeps past events for a week of history.
- **`/kvk`**: matchup, daily prep scores, and player/alliance prep-point boards for both kingdoms.
  `scripts/kvk.ts` needs a **Mighty** key; with a free key it makes one free `/v1/usage` call and exits.
  Castle battle results aren't available from MightPulse.

## Hosting (Vercel + Neon + GitHub Actions, all free tiers)

| Piece | Where | Config |
| --- | --- | --- |
| Website | Vercel (Hobby), project root = this folder | `DATABASE_URL`, `SITE_PASSWORD`, `DISPLAY_TZ` |
| Database | Neon free Postgres (0.5 GB; this app uses a few MB) | pooled connection string |
| Collection | `.github/workflows/collect.yml` (daily snapshot + events, hourly KvK + calendar) | secrets `MIGHTPULSE_KEY`, `DATABASE_URL` in the `kingshot` environment |

1. Create a Neon project and copy its **pooled** connection string.
2. Copy the local data across: `TARGET_DATABASE_URL='postgresql://…' npm run copy-db`.
3. Push this folder to a private GitHub repo and add the two Actions secrets.
4. Import the repo in Vercel and set the env vars. `SITE_PASSWORD` turns on the login page (`proxy.ts`);
   leave it unset locally.
5. Run the workflow once by hand (Actions → collect → Run workflow), then unload the local launchd
   snapshot job so only one place collects: `launchctl bootout gui/$(id -u)/com.kingshot.roster-tracker`.
