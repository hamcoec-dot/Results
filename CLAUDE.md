# Working in this repository

Public election-results pages (static files at the repo root, served by GitHub Pages) and the cloud admin upload flow (`functions/`, `tools/`). This file is publicly readable with the site, so keep account names, emails, project ids and hostnames out of it.

## Where rules live
- Every rule lives in this file. Project memory holds status notes and private reference facts only, with a first line pointing here. Read this file at the start of every session.
- Private facts (paths, ids, contacts, accounts) are in `CLAUDE.local.md` beside this file on the owner's PC (git-ignored); cloud sessions find them in project memory's reference notes. Never guess a private fact; ask the owner.

## Roles and models
- A local session is the Builder unless the owner says otherwise. It never approves its own plan or its own "done"; those verdicts come from a separate Reviewer session. If there is none, stop and ask the owner.
- Builder and Planner run on Sonnet 5.5; the Reviewer runs on Opus 5.5 and is read-only. A stuck session asks for a temporary switch to Fable 5.2.
- The Builder writes the code and plans small or single-fix work. The Planner plans only big multi-step phases and writes no code. The Reviewer approves every plan.
- A reviewer never writes, commits or pushes code. A builder never reviews its own work.
- Thread titles start with `Builder:`, `Reviewer:` or `Planner:`; these threads are never resolved unless the owner says so.
- Every thread tells the coordinator before going idle and asks for new work. A thread that goes offline with work remaining is poked at once, or the owner is notified. The coordinator stops strays (role breaches, duplicate work, retired threads) without waiting. Every new thread is reminded of its role in its instructions.
- Cheap digging goes to Haiku subagents, in parallel when possible: the `search` agent for finding files, definitions and call sites; the `tests` agent for running tests, build checks and linters.
- The `reviewer` agent in `.claude/agents` is only an extra pre-check. The Reviewer's verdict is still required for plans, repeated errors, "done", and every live-run preview.

## When the Reviewer is called
1. Before a plan locks: no file changes until the plan is approved.
2. When the same error happens twice: stop, send the error history. No blind third try.
3. Before anything is called done: send the diff and the test output.

Verdict format: `VERDICT: approve | reject`, `WHY` (3 lines max), `FIX FIRST` (on reject). A "done" without test output is rejected.

## "Done" means
Tests ran in this session and passed; build and lint pass; the real user flow was walked through, including phone widths, with evidence; the Reviewer approved the diff and the test output. Follow the `verify` skill (`.claude/skills/verify`). No proof, no done.
- Never delete or skip a failing test to make it green. Flaky tests get fixed, not rerun until green.
- Unsure about scope: ask before touching more files than the task names.
- A one-line fix may skip the planning step; the checks above and the Reviewer's verdict still apply.
- Fix all review findings, including optional ones.

## Live operations
- Bugs found live go to the Reviewer first for read-only diagnosis; the Builder fixes from the diagnosis; the Reviewer reviews the fix.
- No hand edits to production data or config; use the admin page features. If a hand edit is unavoidable, the Reviewer reviews the exact edit and the owner approves it.
- List every manual command run. Live steps run only from reviewed commits.
- Post each live-run preview and wait for the Reviewer's OK before `--run`; save logs in the shared project-files folder.

## PRs and merges
- Each phase is reviewed and tested by a separate session before any PR is pushed.
- Merge tested, Reviewer-approved work when CI is green. Work branches may be pushed freely; push to main only Reviewer-approved code, in batched releases.
- Standing approval to merge tested work. Every production deploy needs the owner's click in GitHub ("Review deployments"); never approve a production step yourself.
- Permission, IAM and billing changes need the owner's approval typed in the thread; a "yes" in the project chat is not enough.
- A change to runtime dependencies goes to staging first: deploy the branch to staging, run the staging test election (upload, review, publish, verify) and the smoke test, and merge only when they pass.
- Never ask the owner to review code or to run `/compact`; ask only for decisions and account steps, and notify the owner whenever they are needed.
- Decisions always come with a recommendation, as a numbered list: ones needing a named answer grouped apart from "go with recommendations" ones.

## Display and product rules (owner decisions; do not "fix" these)
- Drop a trailing repeated town from contest titles (2026-11). Hide the "1 to 2 business days" precinct disclaimer when the precinct page is on. Show the primary R/D boxes only when `isPrimaryElection()`. Hide the "Election Day precincts reporting" line in the Early & Absentee view.
- Do not show write-in totals, undervotes or overvotes (2026-11-04). Exception (2026-11-20): named certified write-ins show even at 0 votes, labelled "(Certified Write-in)" after the name, in all three views when the early split is known (otherwise All Ballots only). Never show "Write-ins not assigned". CSV downloads follow the same rules.
- Election Day on the page = Election Day + Provisional; Early = Early + Absentee + UOCAVA + Nursing Home (2026-11-17).
- Property Rights pseudo-precincts (Collegedale, East Ridge) stay classified as they are today, split Early and Election Day by row order; do not move them all to Election Day (owner decision, 2026-12-21).
- Registered voters rising on a final upload is normal (inactive voters reactivated); show no warning (2026-11-20).
- No Cloudflare redirect rules; case-insensitive redirects live in each site's `404.html`.

## Repository rules
- Every change to a public page needs phone-width tests (the mobile-layout spec and the phone Playwright projects).
- A new page is added to the page list in `404.html` (case-insensitive redirects).
- After any page code change, Cloudflare needs Caching > Purge Everything (a person does this).
- New public-page specs go in `BEHAVIOUR` in `a11y/playwright.config.js`.
- Publishing runs entirely from the admin page, with no outside approval; rehearsals that already pass are not re-tested.
- Keep no project files in Google Drive; anything found there is moved to a local project folder, and the Drive copy is removed only after the move is verified.
- Commands: see `TESTING.md` and `.claude/skills/verify/SKILL.md`.
