@AGENTS.md

# Coordination between Claude accounts (read before ANY work)

> **Özet (TR):** Bu repoda iki ayrı Claude hesabı aynı anda çalışıyor. İşe başlamadan
> önce GitHub'da açık `in-progress` issue'lara ve açık PR'lara bak; işini bir issue
> üzerinden "claim" et (etiket + yorum); başkasının açık PR'ındaki dosyalara dokunma;
> migration numarasını main + açık PR'lara göre seç; her deploy ve canlı DB migration'ını
> issue #80 "Deploy log"a yaz; iş bitince claim'i bırak. 24 saat hareketsiz claim devralınabilir.

Two separate Claude accounts work on this repository at the same time and cannot
see each other's chats. **GitHub is the only shared memory.** Every change must be
visible there *before* work starts, so the other side never does the same thing or
edits the same files in parallel.

| Side | Label | Who |
|------|-------|-----|
| A | `claude-a` | Claude in the claude.ai project "Seminer App" |
| B | `claude-b` | The other Claude account |

If you don't know which side you are, ask the user once and remember it.
Humans working by hand use only `in-progress` plus an assignee.

## 1. Before you start: look

```bash
gh api 'repos/mersahin/seminer-app/issues?labels=in-progress&state=open' --jq '.[]|"#\(.number) \(.title) [\(.labels|map(.name)|join(","))]"'
gh api 'repos/mersahin/seminer-app/pulls?state=open' --jq '.[]|"#\(.number) \(.head.ref) \(.title)"'
gh api 'repos/mersahin/seminer-app/issues/80/comments?per_page=100' --jq '.[-3:][]|.body'   # deploy log, last entries
git fetch origin main && git log --oneline -10 origin/main
```

If the work you're asked for (or something touching the same files) is already
claimed by the other side: **don't start it**. Comment on that issue with what you
need, and tell the user. Build on top of it only after it is merged.

## 2. Claim: one issue per piece of work

1. Find the issue, or create one (short title, what and why).
2. Add labels `in-progress` + your side (`claude-a` / `claude-b`).
3. Comment:
   ```
   CLAIM claude-a
   branch: claude/<topic>
   files/areas: src/app/admin/leads/*, drizzle (new migration)
   started: 2026-12-19 14:00 Europe/Berlin
   ```
4. Do the claim **before** writing code. One issue ↔ one branch ↔ one PR.
   The PR body says `Closes #<issue>`.

Small fixes (typo, one-line bug) still get an issue — it takes 20 seconds and is
the only way the other side sees it.

## 3. While working

- **Files of an open PR from the other side are off-limits.** If you must touch one,
  comment on that PR first and say exactly what you change; prefer waiting for its merge.
- Shared hot spots — announce in your claim comment if you touch them:
  `src/db/schema.ts`, `drizzle/**`, `src/components/admin/AdminNav.tsx`,
  `CHANGELOG.md`, `wrangler.jsonc`, `package.json`/`package-lock.json`, `.github/**`.
- Merge `origin/main` into your branch often (at least before opening the PR and
  before merging). Never force-push or rewrite the other side's branch.
- Long work (> 1 day): comment a one-line progress note daily, otherwise the claim
  counts as stale.

## 4. Database migrations (most dangerous collision)

- Migration numbers are global. Before `npm run db:generate`, check the highest
  number on `origin/main` **and** in every open PR (`gh api repos/mersahin/seminer-app/pulls/<n>/files --jq '.[].filename' | grep drizzle/`).
  Write the number you take into your claim comment (`migration: 0018`).
- If two branches end up with the same number, the later one to merge renames and
  regenerates (`drizzle/meta/_journal.json` + snapshot). CI (`scripts/check-migrations.mjs`)
  fails on duplicate numbers or a journal that doesn't match the SQL files.
- A migration must be applied to the **test and live** database *before* the code
  that needs it is deployed live (PR #76/#77 had to be reverted because of this).
  Log it on the deploy log issue.

## 5. Deploys and live DB → deploy log issue #80

Every deploy (test or live), rollback, and migration on the test/live database gets a
comment on **issue #80 "Deploy log"**:

```
[claude-a] START live
commit: abc1234 (PR #81)
migrations: 0018_xxx applied to test + live
note: lead follow-up page
```
then a `DONE` (or `ROLLBACK`) comment. Before deploying, read the last comments:
if the other side has a `START` without `DONE` in the last 30 minutes, wait.
Rules from the user that still apply: test env first, then live; never deploy
live without passing tests on the test env.

## 6. Release

- PR merged → remove `in-progress` (the issue closes via `Closes #n`).
- PR closed unmerged or work abandoned → remove `in-progress` and your side's label,
  comment `RELEASED: <why>`.
- **Stale claim:** no commit, comment or PR activity for 24 h → the other side may
  take it over with a comment `TAKEOVER claude-b: stale since <date>`, then swap the
  side label. Continue on the existing branch if it has useful work.

## 7. What the other side did

`git log origin/main`, `CHANGELOG.md`, closed PRs and the deploy log issue are the
record. Read the last few entries at the start of a session. Don't keep separate
worklog files in the repo; they only cause merge conflicts.

## 8. Project rules both sides must follow (from the owner)

These were decided by the repo owner in earlier sessions. They apply to every side.

- **Branding:** the product brand is "Almanya'da Emlak". The legal company name appears
  only in Impressum/Datenschutz, never in emails, sender names, page titles or UI.
- **Deploy order:** test environment (`opennextjs-cloudflare deploy --env test`,
  test.almanyada-emlak.com) first, check it, then live. Never live without a passing
  test-env check. Merging to `main` does not by itself deploy (the deploy workflow
  skips without Cloudflare secrets) — whoever deploys logs it on #80.
- **Merge when green:** a PR with green CI may be merged without waiting for approval.
  Squash merge. After merging, deploy per the rule above if the change is user-facing.
- **Forms never lose input:** on any validation or server error, every field is
  refilled with what the user typed.
- **Workers DB limit:** more than ~5 concurrent DB queries in one request hangs on
  Cloudflare Workers. Batch or serialize; don't `Promise.all` large query sets.
- **Admin navigation:** new admin pages go into `SECTIONS` in
  `src/components/admin/AdminNav.tsx`; keep labels short (an e2e test checks the
  nav fits on one line at 1024–1600 px).
- **Keep the repo current:** each change updates `CHANGELOG.md` (dated entry) and
  README where relevant, and closes or comments on its issue.
- **Public repo:** the repository is often public. Never commit secrets, tokens,
  personal phone numbers or emails, and keep PR/issue text free of private details.
- **Read-only integrations:** WhatsApp (WAHA) access is read-only; never send messages
  from code or scripts without the owner's explicit ask.
- **Tests:** `npm test` (vitest, needs `TEST_DATABASE_URL`) and `npx playwright test`
  (e2e, see `e2e/`). Add or update tests with each feature.
