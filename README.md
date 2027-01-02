# [IXO] Roster Tracker

A Next.js app that tracks alliance growth, participation, events and KvK in Kingshot kingdom #2567 from
the [MightPulse API](https://api.mightpulse.com/). It tracks IXO and its sister alliance FLO; edit
`ALLIANCES` in `lib/config.ts` to change them. Each alliance is pinned to its permanent alliance id, so a
tag change is caught instead of silently tracking someone else.

Live site: https://kingshot-two.vercel.app (Vercel). Data: Neon Postgres. Collection: GitHub Actions.

## Pages

- **`/IXO`, `/FLO`**: one page per alliance, split into tabs (shared code in `components/alliance/`):
  - **Overview**: headline numbers, the first 6 auto-generated insights (the rest fold away; each links
    to the tab with its full history), the power trend with a 48-hour view and the 7-day growth spread.
    A mass rename around one word (an alliance-wide joke name) is called out as a theme.
  - **`/members`**: the sortable, filterable member table (growth sparklines, 1/7/30-day gains, flat-power
    flags, "Last grew" from the hourly rosters, rank changes, CSV export) and recent departures. A day
    picker (`?on=YYYY-MM-DD`) shows the roster as it stood at the end of any tracked day.
  - **`/growth`**: power, headcount and median member power over time (48h/7d/30d/All), the growth
    spread, week-by-week top gainers, the Town Center mix one roster per week, and breakdowns by rank,
    Town Center and power band.
  - **`/activity`**: "Active hours" (share of members whose power changed in each hour, last 7 days, in
    the reader's time zone), the same by weekday and hour over the two weeks of hourly rosters kept, the
    share of members whose power changed each day over all history, and who has gone quiet.
  - **`/changes`**: a day-by-day log of joins (and where from), departures (and where to), returns,
    renames, rank changes, Town Center upgrades and alliance tag/name changes since tracking began,
    filterable with `?type=roster|name|rank|tc|alliance`.
  - **`/readiness`**: combat readiness from full profiles (troop tier, VIP, defense heroes, gear,
    mastery, governor gear, kingdom leaderboard ranks).
  - **`/participation`**: one row per member with 7-day growth, days without growth, placements on the
    latest kingdom event boards, KvK prep points per day and flags. Event and KvK boards only publish
    the top 100, so a blank cell means "below the board's last place", never "zero".
  - **`/bear`**: Bear Trap damage rankings over time, each run's board, who missed the latest run, and
    a suggested 5-wave split (members by average damage over their last 3 runs). The game shows these
    boards only inside the alliance and MightPulse doesn't have them, so officers add each run from
    screenshots at **`/bear/upload`** (needs `OFFICER_PASSWORD`, see Settings). The screenshots are read
    in the browser with tesseract.js (`lib/bearRead.ts`, `lib/bearOcr.ts`; its files are copied to
    `public/ocr` by `scripts/copy-ocr.mjs` before `dev` and `build`) and never uploaded. The page joins
    them into one ranking, works out the trap and day, flags missing ranks and doubtful names, and lets
    an officer fix rows, correct a stored run or delete it. Names are matched to members by current name,
    then any earlier name or confirmed reading, then loosely (case, accents, an "Arizona" prefix, a few
    wrong letters). `npm run bear -- <file>.csv --date YYYY-MM-DD --trap 1|2` still loads a
    `rank,name,damage[,uid]` CSV (`--dry-run` to check, `--replace` to redo a run).
- **`/member/[uid]`**: one member's power chart and daily log across every tracked alliance (and days
  away from them, from the lookups below), arena
  defense heroes (gear as tiles colored by rarity), troops, VIP, shield, governor gear, leaderboard ranks,
  event placements and KvK prep points. Its Timeline lists every recorded event by day: alliance joins,
  leaves and switches, renames, rank changes, Town Center and VIP levels, city moves and hero upgrades.
- **`/kingdom`**: the top 30 alliances with power, 1d/7d growth, share of the top 30, the gap to IXO
  and a trend line each (from the board stored with every snapshot).
- **`/kingdom/leaderboards`**: our kingdom's top 100 on all 26 boards, with places and score gained over a
  week, who dropped out, and how many places IXO and FLO hold on each. Member pages list the player's places.
- **`/kingdoms`**: how strong we are for our age, where we're ahead or behind, what's typical 30–180 days
  on, what won the last KvK prep phase, and the strongest and weakest kingdoms around our age.
  **`/kingdoms/[kid]`** opens any kingdom in the game.
- **`/kingdom/[aid]`**: any other alliance in the top 100, with the same Overview, Members, Growth and
  Changes tabs (plus Activity for the top 15, whose rosters are hourly; the rest are checked daily).
- **`/map`**: a zoomable map of the kingdom's 1200 × 1200 grid: every city we can find (positions,
  shields and burns from `scripts/positions.ts`, every 6 hours on the Mighty plan), alliance territories, the 74 outposts with owner, buff and protection state
  (hourly, 1 request) and zone rings inferred from where the outposts sit. Flat or tilted (game-style
  diamond) view; click an alliance tag to highlight it. `?uid=` opens on a player; the City value on a
  player page links there. City moves seen by the position lookups show in every player's Timeline.
- **`/players`**: every player we track, for scouting recruits: filter to players outside IXO/FLO or with
  no alliance and by Town Center, sort by power, 7-day growth or Town Center, with links to each
  player's page and city on the map.
- **`/compare?ids=a,b`**: up to four players side by side (members or recruits): power, kingdom rank,
  Town Center, growth pace, switches and moves, troops and heroes for members, and power over the same
  days. Opened from a player's page (Compare), from Players, or ⌘K.
- **Every player we can find**: MightPulse has no list of a kingdom's players, so `scripts/positions.ts`
  finds them in the rosters we keep (IXO, FLO, the top 100 alliances) and on 18 player leaderboards, and
  keeps each one in `roster.players` after that, even once they leave those alliances. Every lookup also
  writes a row a day to `roster.player_days` (power, Town Center, kills, VIP, alliance, city), so
  `/member/[uid]` and search work for any of them: a recruit from a small alliance or with none has the
  same power chart, timeline and daily log as a member. Cities on the map are looked up every pass;
  players with no city (removed after about 3 weeks inactive, or gone to another kingdom) once a day,
  and after a month of misses once a week.
- **`/moves`**: who joined, left or switched alliances among IXO, FLO and the top 15, with each alliance's
  net flow over 14 days. Built from `roster.roster_changes`, which every roster refresh fills by comparing
  with that alliance's previous roster.
- **Search menu** (the Search box in the top bar, or ⌘K / Ctrl+K / `/` anywhere): finds players and
  alliances as you type and jumps to any page or tab (try "flo growth"). It remembers your last five
  picks. Results come from `/api/search`.
- **`/search`**: the full list of players matching a name, old name, governor ID or player ID (the
  menu's "All players matching…" row).
- **`/calendar`**: the in-game event calendar as a day-by-day timeline (game days, UTC), what's running
  now, what starts next and what recently ended.
- **`/events`**: Officer Project, Armament Competition, All Out and Strongest Governor boards with each
  alliance's share. MightPulse captures each board once, shortly before the event ends.
- **`/kvk`**: the main findings about the matchup, daily prep scores with how often last season's kingdoms
  won from the same position (`lib/kvkOdds.ts`), and player/alliance prep-point boards for both kingdoms.
  During preparation it also follows the score hour by hour: each side's pace, what the side behind needs to
  catch up, and each of our alliances' points beside its share of our power (`lib/kvkPace.ts`). The game only
  shows current totals, so `scripts/kvk.ts` keeps a reading in `roster.kvk_progress` whenever they've moved.
- **`/kvk/prep`**: today's list, chests and time left, a message to paste in chat, a planner that spreads your
  savings over the days they count so they open the most daily chests (`lib/prepPlanner.ts`, kept in the browser
  only), goals per alliance and member from what last season's newest winners scored (`lib/kvkGoals.ts`), and
  what last season shows about each day. Point values and chest levels come from community guides
  (`lib/kvkPrep.ts`), not from the game. Day 5 runs 34 hours, until 10:00 UTC on battle day.
- **`/kvk/matchup`**: us against the opponent: odds of winning the prep phase (from every finished pair of the
  last season, by how far apart they are in strength), [IXO] against each of their top alliances, a grid of every
  top alliance against every other, who has been fighting lately, how deep each side goes, and their strongest
  players. `lib/kvkFighters.ts` reads every player on both sides (~30 full rosters, cached 3 hours) and the other
  KvK pages share it. `lib/kvkCastle.ts` holds what 71 past castle battles show; MightPulse only has castle
  results on its public kingdom pages, not in the API, so those numbers are a snapshot from 2026-12-27.
- **`/kvk/scout`**: pick a player to see who on the other side they should beat and who to avoid, within three
  Town Center levels (`lib/kvkTargets.ts`), a line per enemy alliance, and players weaker than their power suggests.
- **`/kvk/map`**: the opponent's cities on the diamond grid, coloured by how good a target each is and with the 20 best
  numbered, for one player leading (`?me=uid`, remembered in the browser) or for any of their alliance's 30 strongest. Grading is in
  `lib/kvkTargets.ts`: in Town Center range, how far ahead the leader is, then power and troop tier. Nobody has confirmed how the game
  counts TG levels for the range, so a switch covers both readings. Positions and shields come from the daily full rosters (`lib/kvkMap.ts`).
- **`/kvk/battle`**: battle day hour by hour, what each role does, troop mixes and messages to paste
  (`lib/kvkBattle.ts`, from community guides), with the whole week as a calendar file (`/kvk/calendar.ics`).
- **`/kvk/plan`** (officers only, so the other kingdom can't read it): who leads each KvK rally, who joins
  whom, and a countdown that says when each leader opens their rally so the castle attacks land
  together. Starts from a suggestion (`lib/kvkPlan.ts`): the strongest members lead and the rest are
  split evenly, by a score combining power, troops, hero gear, exclusive gear, governor gear and charms
  (`lib/fightScore.ts`: 50 = our middle member, 100 = the average of our ten strongest). One plan per alliance, in
  `roster.kvk_plans`. Below it: what changes if alliances team up for the battle, who to bring into the home
  alliance and who of ours needs protecting (`lib/kvkTeams.ts`). "Enemies to watch" is on `/kvk/matchup` too: the opponent's strongest players on the same
  score, or the likeliest opponents' strongest by power until there is one (`lib/kvkEnemies.ts`, on `/kvk`).

The top bar shows when the roster, event boards, calendar and KvK data were last refreshed (orange when
overdue, red when the latest attempt failed).

## How data is collected

`.github/workflows/collect.yml` runs in GitHub Actions with the `kingshot` environment's secrets
(`MIGHTPULSE_KEY`, `DATABASE_URL`):

| Job | Schedule (UTC) | Script | API cost |
| --- | --- | --- | --- |
| Hourly: rosters + KvK + calendar | hourly at :17 (`hourly`) | `refresh.ts`, `kvk.ts`, `calendar.ts` | ~17 + 1–20 per run |
| Full profiles + event boards | 22:37 daily, retries 01:37 and 04:37 (`--if-missing`) | `snapshot.ts`, `events.ts` | ~1 per member + 1 per new event |
| Power breakdown | with the full profiles (`power` runs it alone) | `power.ts` | 1 per IXO/FLO member (~200 a day) |

`power.ts` stores what each IXO and FLO member's power is made of (troops, buildings, research, heroes,
hero gear, governor gear, charms, pets, masters) in `roster.power_parts`, one row per tracking day. Rows go
under the day the API measured them, so an old copy never looks like a day without growth. It shows on
the player page and the alliance's Growth tab.

`kingdoms.ts` stores every kingdom's stats in `roster.kingdom_stats`: the ~300 within 150 numbers of ours
daily, the rest once a week (about 650 requests a day, 2,600 the first time; a few dozen if MightPulse's
kingdom list already carries the numbers). It stops when 2,500 daily requests are left. It also reads the
prep scores of last KvK season's pairs once (`roster.kvk_results`). `lib/kingdomNorm.ts` turns the stats into
ratings: each measure is compared with up to 80 kingdoms within about 25% of the same age, along a line
fitted to their growth, and the rating is the average percentile of four top-100 totals (alliances,
players, heroes, governor gear + charms). Total kingdom power and active players are not used, because
MightPulse only counts players it has looked up.

Leaderboards are kept in `roster.leaderboards`, one row per board per tracking day, from the map pass
(every 6 hours) and the neighbours job. Days before 2026-12-22 were rebuilt from member profiles and
cover 13 boards with a few places missing. Neighbours' boards are summarized in `roster.kingdom_tops`.

`refresh.ts` takes the kingdom board and the basic roster (power, Town Center, kills, rank, name) of
IXO, FLO and the other top 15 alliances by power, at 1 request per alliance. Each roster is stamped
with the API copy's own time (`cached_at`), and a copy we already hold is skipped, so a repeated copy
never looks like an hour in which nobody played. Once per tracking day the same job takes a census:
the basic roster of every other alliance ranked 16–100 (`CENSUS_TOP`; about 85 requests and 3,100
players, stored without avatars as `kind = 'daily'` rows in the watch tables, about 0.5 MB a day,
thinned to one roster per week after 90 days). That makes nearly every active player searchable and
followable; `--census` forces it. The daily `snapshot.ts`
adds full hero/gear/troop profiles for IXO and FLO (1 request per member). Hourly detail is kept for 14
days, then thinned to the last snapshot of each tracking day. The other top alliances are stored in
`roster.watch_snapshots` / `roster.watch_members` and get their own page (`/kingdom/[aid]`, linked from
the Kingdom table), and their rosters also show where departed IXO/FLO members went.

GitHub's schedule hasn't been firing reliably, so a Mac launchd job also starts the workflow every hour
at :20 (`scripts/trigger-github.sh`, `scripts/com.kingshot.github-trigger.plist`; log in
`data/logs/github-trigger.log`). It starts the hourly job each hour and the snapshot once per tracking day
between 22:00 and 10:00 UTC, again only if that run failed. The jobs still run on GitHub, using the Mac's
`gh` login. Remove it with `launchctl bootout gui/$(id -u)/com.kingshot.github-trigger`. A cloud
backup on cron-job.org starts the same jobs when the Mac is off; see
[docs/cloud-trigger.md](docs/cloud-trigger.md).

Run any job by hand from Actions → collect → Run workflow. KvK and the calendar need a **Mighty** key;
with a free key they make one free `/v1/usage` call and exit. Every run is recorded in `roster.runs`.

Snapshots request full member profiles (`members_full`), which cost the same as basic ones. Hero lineups
and governor gear are stored once per distinct version in `roster.profile_blobs`. Snapshots are grouped
into "tracking days" shifted 12h from UTC (`lib/days.ts`), so a late run after midnight UTC still counts
for the right day. Tables live in the `roster` schema and are created automatically on first use.

Members who leave both tracked alliances aren't dropped: after the rosters, everyone seen in IXO or FLO
in the last 60 days who isn't in either roster today is looked up by id (`lib/away.ts`, one request
each, at most once per tracking day) and stored in `roster.outside_snapshots` with the alliance they're
in now. The stats use those days too, so a member's growth, sparkline and history carry on when they
switch between IXO and FLO, leave and come back, or are caught mid-switch between the two roster calls.
The roster table marks returning members "Back", and "Left" shows where departed members are now.

Names are recorded with every snapshot and lookup, so renames are tracked without extra requests: the
roster shows "was …" under anyone renamed this week (and its search matches old names), insights list
the week's name changes, and each member page has a "Names" list with the dates each name was used.

Alliances are fetched and matched by their permanent id (`/v1/alliances/{aid}`), never by tag, because
leaders change the tag and name for fun (IXO was [BRB] "BARBZ" for a day). `IXO`/`FLO` in
`lib/config.ts`, the URLs and `roster.snapshots.tag` are this app's permanent names; the in-game tag is
stored in `snapshots.abbr` with the name in `alliance_name`. The alliance page shows "In game now as
[BRB]" while they differ, lists earlier tags and names, and insights note the change. Event boards and
KvK rows are matched to tracked alliances by id too.

## Storage

Everything lives in Neon's free tier (1 GB per project), so history is stored compactly:

- **Repeated values are kept once**: each player's latest avatar (`roster.avatars`), identity and name
  runs (`roster.players`, `roster.player_names`), alliance tags (`roster.alliance_names`) and
  leaderboard names (`roster.board_names`). History rows carry only the numbers.
- **`roster.player_days` only gets a row when something changed**, and keeps one row a week after 90 days.
- **Leaderboard ranks are number arrays** on `member_profiles` (`board_types` / `board_ranks` /
  `board_values`), not JSON: Postgres doesn't compress values under about 2 KB, so small JSON keeps every
  key name in every row.
- **Hero lineups, gear sets and troop mixes are stored once** in `roster.profile_blobs` by a canonical
  hash. A lineup is large enough for Postgres to compress, and heroes change too often for per-hero blobs
  to pay off (measured before choosing).
- Hourly rosters are thinned to daily after 14 days, the census to weekly after 90, kingdom stats to weekly after 60.
- Scrambled data is refused (`lib/guard.ts`): a roster or batch of lookups in which 10% or more of the
  players' Town Centers went down (which can't happen in the game) isn't stored, the run fails, and the
  dashboard says so. Refused rosters are kept 30 days in `roster.rejected`. Added after MightPulse served
  random values for hours on 2026-12-21; that data was moved to `roster.rejected` too.
- One-time data migrations live in `lib/migrate.ts`; `db()` runs any that haven't run yet, once, under a lock.

## Local development

`.env.local` holds `DATABASE_URL` (the Neon connection, written by `neon init`). Add the API key as an
extra line; don't overwrite the file:

```bash
npm install
echo 'MIGHTPULSE_KEY=kss_...' >> .env.local
npm run dev            # http://localhost:3000
npm run snapshot       # or: events, kvk, calendar
```

Without `DATABASE_URL`, everything uses a local Postgres at `postgresql://localhost:5432/kingshot`.
`npm run copy-db` copies that local database into `DATABASE_URL` (refuses if the target already has
snapshots; add `-- --force` to replace them).

UI: Tailwind CSS v4 + shadcn/ui, phone-first. Tokens, building blocks and layout rules are in
[docs/design-system.md](docs/design-system.md); add shadcn components with `npx shadcn@latest add <name>`.

Settings: `OFFICER_PASSWORD` turns on officer sign-in (`lib/officer.ts`), which unlocks the KvK plan and
adding and correcting Bear Trap runs; unset, nobody can use them. Use a long one, since the site is public:
10 wrong tries lock a visitor out for 15 minutes, and changing it signs everyone out. `SITE_PASSWORD` turns
on a shared password for viewing the whole site (`proxy.ts`; currently off on the live site), `DISPLAY_TZ`
sets the time zone for displayed times
(default `America/Los_Angeles`) and
`ROSTER_KID` the kingdom.

### Optional: local always-on server and Mac schedule

`scripts/com.kingshot.roster-web.plist` keeps a production build running at http://localhost:2567
(`npm run redeploy` rebuilds and restarts it). `scripts/com.kingshot.roster-tracker.plist` +
`scripts/run-daily.sh` are the old Mac schedule for snapshots; it's disabled now that GitHub Actions
collects, and can be re-enabled as a fallback with `launchctl bootstrap`.
