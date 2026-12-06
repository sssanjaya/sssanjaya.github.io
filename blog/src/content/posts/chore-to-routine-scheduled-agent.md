---
title: "Chore to Routine: Hand a Weekly Task to a Scheduled Agent"
description: "Turn a weekly repo check into a Claude Code scheduled task: the prompt, the schedule, what it may touch, how it reports back, and the output of a real run."
date: 2026-12-06T12:07:43Z
tags: [claude-code, automation, routines, productivity]
takeaways:
  - "A Claude Code scheduled task, formerly a routine, is a saved prompt plus a trigger, the repositories it clones, a cloud environment, and the connectors it may use."
  - "What a scheduled task can reach is set by its repositories, its environment's network access, and its connectors; a Read only line in the prompt is a request, not a lock."
  - "A run marked Succeeded only means the session ended normally, so the prompt should put a verdict such as ALL CLEAR or NEEDS A LOOK on line 1 of its report."
  - "Run once on a real repository, the weekly sweep prompt counted 27 workflow runs in 7 days and found 12 failures, all from one Dependabot job with no file to update."
  - "A five-field cron expression on a cloud scheduled task is read in UTC, and anything more frequent than once per hour is rejected."
---

A weekly repo check, run once by an agent, took about a minute and found 12 failed workflow runs that nobody had opened. The same check can run every Monday as a Claude Code scheduled task, the feature that used to be called a routine. This post builds one from four parts: the prompt, the schedule, what it may touch, and how it reports back.

<figure>
  <img src="/diagrams/chore-to-routine-scheduled-agent-parts.svg" alt="Flow diagram. A chore done by hand every Monday becomes a scheduled task with four parts: a prompt that says what to check and what done looks like, a weekly trigger on Monday at 09:07, a reach of one repository with Limited network access and no connectors, and a report with the verdict on line 1. The task produces a run in a fresh clone in a cloud session, and each run is kept as a session under History." width="920" height="520" loading="lazy" />
  <figcaption>Four decisions turn a chore into a scheduled task. After that, each run is a fresh cloud session, and the result waits under History.</figcaption>
</figure>

## Pick a chore that fits

The [scheduled tasks docs](https://code.claude.com/docs/en/routines) describe the work these tasks suit as "unattended, repeatable, and tied to a clear outcome". A good first candidate also changes nothing, so a bad run costs you only a wrong report.

The chore here is the Monday repo sweep: failed workflow runs, pull requests going stale, forgotten branches, dependency findings, and whether the default branch still deploys. By hand it means five tabs and a memory of last week. As a task it is one prompt.

## Part 1: the prompt

The docs call the prompt "the most important part" because the task "runs autonomously, so the prompt must be self-contained and explicit about what to do and what success looks like". Nobody is there to answer a question, so the prompt has to settle scope, order, what to do when a check fails, and the exact shape of the answer.

```text
You run a weekly health sweep of the repository this session was cloned
from. Nobody is watching the run. Your reader opens the report on Monday
morning with five minutes to spare.

Scope
- Read only. Do not commit, push, open or close pull requests or issues,
  comment, re-run workflows, or change any setting.
- Work from the default branch as cloned. Use `gh api` for GitHub data and
  the repository's own package manager for dependency data.
- The window is the 7 days before the run starts. Print the window's start
  and end in UTC at the top of the report.

Checks, in this order
1. Workflow runs: list every run in the window whose conclusion is not
   success, grouped by workflow name, with the count and the date of the
   latest one. For each group, read the failing step's log and quote the
   one line that states the error.
2. Open pull requests: list each with its number, author, and age in days.
   Mark any older than 7 days.
3. Branches: count the branches other than the default one. List those
   whose last commit is older than 30 days.
4. Dependencies: run the package manager's outdated and audit commands
   without installing or changing anything. Report audit findings as
   counts by severity, and name any package that is a major version behind.
5. Default branch: for each workflow that triggers on a push to the
   default branch, say whether its latest run succeeded.

Rules
- Every line in the report comes from a command you ran in this session.
  Never estimate, and never carry a number over from memory.
- If a check cannot run (permission denied, command missing, network
  blocked), write "Could not check" with the exact error, and move on.
- "Nothing found" is a valid result. Write it plainly.
- Do not fix anything, even when the fix is obvious. Name it in the report.

Report format (your final message, with nothing after it)
Line 1: one of ALL CLEAR, NEEDS A LOOK, or BROKEN, then one sentence
saying why.
Then these sections, each at most 6 lines: Failed Runs, Open Pull
Requests, Branches, Dependencies, Default Branch, Could Not Check.
Last line: "Do this first:" and the single most useful action, with the
exact command or URL.
```

Three lines carry most of the weight. "Could not check" gives the agent an honest way out when a permission is missing. "Nothing found is a valid result" stops it from padding a quiet week. The verdict on line 1 is there because of how runs are labelled, covered under Part 4.

## Part 2: the schedule

Create the task at [claude.ai/code/routines](https://claude.ai/code/routines) with **New task**, or from the CLI by passing a description to `/schedule`:

```text
/schedule every Monday at 9:07am, run the weekly repo sweep
```

Claude then asks about the repositories and the prompt before it saves the task. Inside a cloud session `/schedule` is not available, so use the web page there. The [docs](https://code.claude.com/docs/en/routines#add-a-schedule-trigger) add three details that decide when a run really starts:

| Detail | What the docs say |
| :- | :- |
| Minute | A run scheduled exactly on the hour "can start several minutes late". Pick a few minutes past, such as 9:07. |
| Time zone | A preset frequency takes your local time. A five-field cron expression is read in UTC. |
| Smallest gap | "Expressions that run more often than once per hour are rejected." |

For a custom cadence, select **Custom** in the task's edit dialog and enter a cron expression. Monday at 09:07 UTC is:

```text
7 9 * * 1
```

Before trusting the schedule, click **Run now** on the task's detail page and read that first run.

## Part 3: what it may touch

The docs name the three things that decide what a scheduled task can reach: "The repositories you select", "The environment's network access and variables", and "The connectors you include". The advice that follows is one line: "Scope each of those to what the task needs."

<figure>
  <img src="/diagrams/chore-to-routine-scheduled-agent-reach.svg" alt="Table diagram with four rows. Repositories: one repository, cloned fresh on every run, no other repository in reach. Environment: the Default environment with Limited network access, so package registries and GitHub work and other hosts are blocked. Connectors: all removed, so there are no chat, mail or ticket tools to write to. Prompt scope: the words Read only in the prompt are a request, not a lock, and the run could still push a branch." width="920" height="520" loading="lazy" />
  <figcaption>The first three rows are settings and hold whatever the prompt says. The last row is only words in the prompt.</figcaption>
</figure>

For the sweep:

- **Repositories:** one. Each selected repository "is cloned at the start of a run", starting from the default branch.
- **Environment:** the Default one. It has [Limited network access](https://code.claude.com/docs/en/cloud-environments#access-levels) with **Allow package managers** checked, which covers package registries and GitHub. That is all `npm audit` and `gh api` need. A request to any other host fails with an error such as a `403`.
- **Connectors:** none. All of your connected connectors "are included by default", and Claude can use an included connector during a run, "including writes". A read-only report needs none of them, so remove them all on the **Connectors** tab.

The prompt's "Read only" line is the weakest of the four limits. Runs start in auto mode, where a classifier model allows or blocks actions instead of a person, and Claude "pushes its work to a branch prefixed with `claude/` unless your prompt directs it to push to another branch". To make a rule about pushes hold, the docs point to GitHub: "use branch protection rules or rulesets".

One more thing to know before a task writes anything: it acts as you. "Commits and pull requests carry your GitHub user", and connector actions use your linked accounts.

## Part 4: how it reports back

Every run opens as its own session in the **History** list on the task's detail page. The catch is in what the status means. A run shows as **Succeeded** when "the session ended without Claude Code reporting a failure", and the docs spell out the limit of that: the outcomes "say how the session ended, not whether Claude completed the work your prompt describes".

So the report has to carry its own verdict. With ALL CLEAR, NEEDS A LOOK, or BROKEN on line 1, opening the run tells you in a second whether to keep reading. Blocked requests and missing permissions surface in the Could Not Check section, not only deep in the transcript.

To push the report somewhere else, keep one connector and say where to post in the prompt. The docs' own backlog example ends by posting a summary to Slack.

## A real run

The prompt was given, unchanged, to a fresh agent in a Claude Code cloud session with this blog's public repository cloned, which is the same kind of session a scheduled run starts. It was started by hand, not by a trigger. It finished in 66 seconds after 7 tool calls. Its report, with a few lines trimmed:

```text
NEEDS A LOOK: 12 Dependabot security-update runs failed on 2026-12-03 and
one branch is stale; deploys, PRs and the default branch are healthy.
Window (UTC): 2026-11-29T12:03:54Z to 2026-12-06T12:03:54Z. 27 runs in
the window, 15 succeeded.

Failed Runs
- Dependabot Updates (GitHub-managed, not a repo workflow file): 12
  failures, latest 2026-12-03T11:10:33Z. All 12 are named "bundler in /.
  for addressable - Update #...".
- Failing step "Run Dependabot", error line: "ERROR <job_1751897081>
  Error during file fetching; aborting: No files found in /"
- I read the logs of the newest and oldest run; both show the same line.
  The other 10 were not opened.
- The job is a bundler security update for the gem "addressable", but
  the repository has no Gemfile or Gemfile.lock on main.

Open Pull Requests
- Nothing found. There are 0 open pull requests.

Branches
- 1 branch other than main.
- Older than 30 days: claude/gallant-dirac-rlw984, last commit
  2026-11-04T11:11:13Z (32 days).

Dependencies (npm 10.9.9, lockfile only, nothing installed)
- npm audit: critical 0, high 0, moderate 1, low 0, info 0.
- Major version behind: none.

Could Not Check
- Open Dependabot alerts, to confirm which alert drives the failing
  "addressable" jobs: "gh: Resource not accessible by integration
  (HTTP 403)".
```

The counts are easy to confirm. Running the same query by hand against the [GitHub Actions API](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-repository) shows:

```bash
gh api "repos/sssanjaya/sssanjaya.github.io/actions/runs?created=>=2026-11-29T12:03:54Z&per_page=100" \
  --jq '[.workflow_runs[].conclusion] | group_by(.) | map({(.[0]): length}) | add'
```

```json
{"failure":12,"success":15}
```

<figure>
  <img src="/diagrams/chore-to-routine-scheduled-agent-runs.svg" alt="Horizontal bar chart of 27 workflow runs between 2026-11-29 and 2026-12-06 UTC. The Dependabot bundler update for addressable failed 12 times. Deploy blog succeeded 9 times, PR build 3 times, Deploy to Pages once, the Dependabot github_actions update once and the Dependabot npm_and_yarn update once." width="920" height="470" loading="lazy" />
  <figcaption>Twelve of 27 runs failed, and all twelve are the same Dependabot job. Source: <a href="https://github.com/sssanjaya/sssanjaya.github.io/actions">the repository's Actions runs</a>, counted on 2026-12-06.</figcaption>
</figure>

Three of the prompt's rules show up in that output:

- **It said what it did not read.** Two of twelve logs were opened, and the report says so instead of claiming all twelve.
- **The 403 became a line, not a guess.** The session's GitHub access could not list Dependabot alerts, so that went under Could Not Check with the exact error.
- **The quiet check stayed quiet.** Zero open pull requests is reported as "Nothing found".

The failures themselves are the kind of thing a manual check misses: the deploys were green, so nothing looked wrong from the repository's front page.

For chores that start from a conversation and not a schedule, the same report discipline applies to [turning an incident chat into a timeline](/incident-chat-to-timeline-prompt/) and to [writing a handover note](/handover-in-ten-prompt/).

## What to do

1. Pick one weekly chore that only reads: a repo sweep, a dependency check, a list of stale tickets.
2. Write its prompt with four blocks: scope, checks in order, rules for failed checks, and a report format with a verdict on line 1.
3. Run the prompt once by hand in a normal Claude Code session and fix whatever the report gets wrong.
4. Create the task at [claude.ai/code/routines](https://claude.ai/code/routines): one repository, the Default environment, every connector removed, weekly at a few minutes past the hour.
5. Click **Run now**, open the run under **History**, and compare its report with the one from step 3.
6. Each Monday, read line 1. After a month of reports you trust, decide whether the task may open an issue or a pull request for what it finds.
