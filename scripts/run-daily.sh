#!/bin/zsh
# Local scheduled job (launchd, several times each afternoon): take a roster snapshot unless today's
# tracking day already has one, then store any new event boards. Once the GitHub Actions workflow
# is running against the cloud database, unload this job so the two don't both snapshot.
cd "$(dirname "$0")/.." || exit 1
mkdir -p data/logs
{
  echo "=== $(date -u +%FT%TZ)"
  /opt/homebrew/bin/node --env-file-if-exists=.env.local scripts/snapshot.ts --if-missing
} >> data/logs/run.log 2>&1
code=$?
/opt/homebrew/bin/node --env-file-if-exists=.env.local scripts/events.ts >> data/logs/run.log 2>&1
if [[ $code -ne 0 ]]; then
  msg=$(grep -E 'FAILED|failed' data/logs/run.log | tail -1 | cut -c1-200)
  /usr/bin/osascript -e "display notification \"${msg//\"/\'}\" with title \"IXO snapshot failed\" subtitle \"Will retry later today\"" 2>/dev/null
fi
exit $code
