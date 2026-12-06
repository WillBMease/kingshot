# Cloud backup trigger (cron-job.org)

GitHub's own schedule for `collect.yml` fires only some hours, and the Mac trigger
(`scripts/trigger-github.sh`) stops when the Mac is off or asleep. cron-job.org is a free service that
calls a URL on a schedule. Here it starts the same GitHub workflow, so collection keeps going when the
Mac is off. Either trigger can be down; the other covers.

Backup snapshots use `if_missing`, so they do nothing when the day already has a snapshot. The two jobs
run at :50, away from the Mac's :20.

## 1. Create a GitHub token (only for this)

1. Go to https://github.com/settings/personal-access-tokens/new (Fine-grained token).
2. **Token name:** `kingshot cron-job.org`. **Expiration:** the longest offered. Put a reminder in
   your calendar to renew it, since the backup silently stops working when it expires.
3. **Repository access:** *Only select repositories* → `WillBMease/kingshot`.
4. **Permissions → Repository permissions → Actions:** *Read and write*. Leave everything else at
   *No access*. This token can start, rerun and cancel workflow runs in this repo; it can't read the
   secrets or change code.
5. **Generate token** and copy it. Paste it only into cron-job.org (step 2), not into chat or a file.

## 2. Create the two cron jobs

Sign up at https://cron-job.org, then **Create cronjob** twice. Both jobs use the same settings except
the title, schedule and request body:

| Setting | Value |
| --- | --- |
| URL | `https://api.github.com/repos/WillBMease/kingshot/actions/workflows/collect.yml/dispatches` |
| Execution schedule | *Custom*, time zone **UTC** (see the table below) |
| Notify me when execution fails | on |
| Advanced → Request method | `POST` |
| Advanced → Headers | `Authorization: Bearer <your token>`<br>`Accept: application/vnd.github+json`<br>`X-GitHub-Api-Version: 2022-11-28`<br>`Content-Type: application/json` |

| Title | Custom schedule (UTC) | Request body |
| --- | --- | --- |
| `kingshot snapshot backup` | minutes `50`, hours `23` and `3`, every day | `{"ref":"main","inputs":{"job":"snapshot","if_missing":"true"}}` |
| `kingshot kvk backup` | minutes `50`, hours `0,3,6,9,12,15,18,21`, every day | `{"ref":"main","inputs":{"job":"kvk"}}` |

A successful call returns **HTTP 204** (no content). 401 means the token is wrong or expired; 403
means it's missing the Actions permission; 422 means the request body has a typo.

## Cost

- **MightPulse API:** a skipped backup snapshot costs nothing, and each KvK run costs 1–20 of the 30,000
  daily requests.
- **GitHub Actions:** free while the repo is public. A private repo gets 2,000 minutes a month, and each
  run is billed as at least 1 minute. The Mac (hourly), GitHub's schedule and these backups add up to
  about 1,900 minutes a month at most, if GitHub's schedule fired every hour (it usually doesn't).

## Turning it off

In cron-job.org, disable or delete the job. In GitHub settings, delete the token.
