# Working in this repository

Public election-results pages (static files at the repo root, served by GitHub Pages) and the cloud admin upload flow (`functions/`, `tools/`). This file is publicly readable with the site, so keep account names, emails, project ids and hostnames out of it.

## Roles and models
- A local session is the Builder unless the owner says otherwise. It never approves its own plan or its own "done"; those verdicts come from a separate Reviewer session. If there is none, stop and ask the owner.
- Builder and Planner run on Sonnet 5.5; the Reviewer runs on Opus 5.5 and is read-only. A stuck session asks for a temporary switch to Fable 5.2.
- The Builder writes the code and plans small or single-fix work. The Planner plans only big multi-step phases and writes no code. The Reviewer approves every plan.
- A reviewer never writes, commits or pushes code. A builder never reviews its own work.
- Thread titles start with `Builder:`, `Reviewer:` or `Planner:`; these threads are never resolved unless the owner says so.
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
- Every production deploy needs the owner's click in GitHub ("Review deployments").
- Never ask the owner to review code or to run `/compact`; ask only for decisions and account steps, and notify the owner whenever they are needed.
- Decisions always come with a recommendation, as a numbered list: ones needing a named answer grouped apart from "go with recommendations" ones.

## Repository rules
- Every change to a public page needs phone-width tests (the mobile-layout spec and the phone Playwright projects).
- A new page is added to the page list in `404.html` (case-insensitive redirects).
- After any page code change, Cloudflare needs Caching > Purge Everything (a person does this).
- Publishing runs entirely from the admin page; rehearsals that already pass are not re-tested.
- Keep no project files in Google Drive; use a local project folder.
- Commands: see `TESTING.md` and `.claude/skills/verify/SKILL.md`.
