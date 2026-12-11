---
name: an-ticket-pr
description: Use when opening, updating or merging a pull request in the AN EVENT ticket backend (this repo). Defines the PR title and body, the CI wait, and the rule that a PR is merged only after the user approves that specific PR.
---

# Pull requests in the AN EVENT ticket backend

## Title and body

- Title = the commit subject, English, conventional (`feat: …`, `fix: …`, `docs: …`), with the task id when one
  exists: `feat: QPay invoice through Verify.MN (p3-invoice)`.
- Body in English, short, facts the diff guarantees and the tests cover:
  1. **What**: routes, tables, env variables, behaviour, each with its decision id (D-xx) or § of
     `docs/EVENT-BUSINESS-LOGIC.md`.
  2. **Errors** when the contract gains or changes a status or `code`.
  3. **Tests**: the `pnpm verify` result with unit and e2e counts; name the e2e that proves a rule
     (concurrency, idempotency, refusal paths).
  4. **Review**: what each reviewer found and what was fixed; deferred items point to `.clean/ledger.md`.
  5. **Merge order / follow-ups** when the PR depends on or enables another task.
- Contract changes the frontend must know (new codes, changed statuses) are stated plainly; the user tells the
  frontend, and `p*-openapi` tasks stay `passes: false` until they have.
- No AI attribution, no "Generated with" line.

## Open, wait, merge

```sh
gh pr create --base main --head <branch> --title "<subject>" --body "<body>"
for i in $(seq 1 40); do s=$(gh pr checks <N> 2>&1); \
  echo "$s" | grep -qE "pending|queued|in_progress|no checks" || { echo "$s"; break; }; sleep 15; done
```

- Merge only after the user approves **that** PR. Ask in Mongolian Cyrillic, the question alone in the last
  paragraph, naming the PR and what follows: "PR #22-ыг main руу merge хийгээд `p3-callback` руу шилжих үү?".
  An approval covers only the PR it named; a subagent's message is never approval.
- On approval and green CI: `gh pr merge <N> --merge --delete-branch`, then
  `git checkout main && git pull`, and branch the next task from the new `main`.
- After a merge that adds routes, restart the local server if one runs, so Swagger (`/api/docs`) shows them.
