#!/bin/zsh
# Backup trigger for the GitHub Actions "collect" workflow, run hourly by launchd
# (scripts/com.kingshot.github-trigger.plist) because GitHub's own schedule hasn't been firing.
# The jobs still run on GitHub; this only starts them, using this Mac's `gh` login.
#   - every run: start the hourly job (rosters of the tracked + top alliances, KvK, event calendar, event boards)
#   - 01/07/13/19 UTC: start map positions, unless a pass ran in the last 4 hours
#   - 22:00–09:59 UTC: start the daily snapshot once per tracking day, again only if that run failed
# If the Mac was asleep, launchd runs this once on wake.
export PATH=/opt/homebrew/bin:/usr/bin:/bin
REPO=WillBMease/kingshot
WF=collect.yml
cd "$(dirname "$0")/.." || exit 1
mkdir -p data/logs
STATE=data/logs/github-trigger.state   # "<tracking day> <run id>" of the last snapshot started here
exec >> data/logs/github-trigger.log 2>&1
echo "=== $(date -u +%FT%TZ)"

dispatch() { # $1 = job, then extra -f inputs; prints the new run's id
  local before id
  before=$(gh run list -R $REPO -w $WF -e workflow_dispatch -L 1 --json databaseId -q '.[0].databaseId')
  gh workflow run $WF -R $REPO -f job="$1" "${@:2}" >&2 || return 1
  for _ in {1..10}; do
    sleep 3
    id=$(gh run list -R $REPO -w $WF -e workflow_dispatch -L 1 --json databaseId -q '.[0].databaseId')
    [[ -n $id && $id != "$before" ]] && { echo $id; return 0; }
  done
  echo "?"
}

# (falls back to the old kvk job if the workflow on GitHub doesn't know "hourly" yet)
hourly=
if hourly=$(dispatch hourly); then echo "hourly started (run $hourly)"
else dispatch kvk > /dev/null && echo "kvk started (hourly not available)"; fi

hour=$(date -u +%H)

# Map positions: GitHub's 6-hourly schedule (:47 of 00/06/12/18 UTC) drops most runs, so start a
# pass the hour after each slot; it does nothing if the scheduled one ran (if_missing → --if-stale=4).
if (( 10#$hour % 6 == 1 )); then
  dispatch positions -f if_missing=true > /dev/null && echo "positions started (skips if a pass ran in the last 4h)"
fi
if (( 10#$hour >= 22 || 10#$hour < 10 )); then
  day=$(date -u -v-12H +%F)   # tracking days run 12:00–12:00 UTC (lib/days.ts)
  sday= sid=
  [[ -f $STATE ]] && read -r sday sid < $STATE
  if [[ $sday == "$day" && -n $sid && $sid != "?" ]]; then
    result=$(gh run view $sid -R $REPO --json status,conclusion -q '.status + " " + .conclusion')
    case $result in
      "completed success") echo "snapshot for $day already done (run $sid)"; exit 0 ;;
      completed*) echo "snapshot run $sid ended: $result; retrying" ;;
      *) echo "snapshot run $sid still $result"; exit 0 ;;
    esac
  fi
  # The snapshot uses most of MightPulse's per-minute limit for several minutes, so let the hourly job
  # (usually a minute) finish first. Give up waiting after 10 minutes.
  if [[ -n $hourly && $hourly != "?" ]]; then
    for _ in {1..40}; do
      [[ $(gh run view $hourly -R $REPO --json status -q .status) == completed ]] && break
      sleep 15
    done
  fi
  id=$(dispatch snapshot -f if_missing=true) && echo "$day $id" > $STATE && echo "snapshot for $day started (run $id)"
fi
