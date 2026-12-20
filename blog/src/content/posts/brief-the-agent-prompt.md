---
title: "Brief the Agent: Write a Task an AI Can Finish Without You"
description: "A prompt that interviews you for the goal, the done-check, the limits, and the context, then writes a one-page task brief an AI agent can finish alone."
date: 2026-12-20T12:05:40Z
tags: [prompts, claude-code, productivity, automation]
takeaways:
  - "An agent given a one-line task either stops to ask questions nobody is there to answer, or guesses and returns confident work that misses the point."
  - "Brief the Agent asks up to seven questions, one at a time, about the goal, the done-check, the limits, and the context, and skips anything already answered."
  - "The done-check must be something the agent can run or observe itself, such as a command with an expected result; 'looks good' is not accepted."
  - "Before finishing, the prompt rereads the brief as the agent and lists up to three points where the agent would have to guess, each with a safe default."
  - "Saved as .claude/skills/brief/SKILL.md, the prompt runs in Claude Code as /brief followed by the one-line task."
---

This prompt fixes the task you hand to an agent in one line, which comes back an hour later as either a question you were not there to answer or a confident result that missed the point. It interviews you, one question at a time, for the four things an agent cannot find by looking: what the result is for, how to check it is done, what not to touch, and what only you know. You finish with a one-page brief you can paste into a coding agent, a scheduled routine, or a subagent, and then walk away.

<figure>
  <img src="/diagrams/brief-the-agent-prompt-flow.svg" alt="Flow diagram of the Brief the Agent prompt. A one-line task goes in. The prompt asks up to seven questions, one at a time, in four groups: goal, done-check, limits, and context. It writes a one-page task brief with seven sections, rereads it as the agent, finds up to three places the agent would guess, folds the answers in or marks them Unknown with a safe default, and ends with one action to do now." width="920" height="620" loading="lazy" />
  <figcaption>Up to seven questions go in, one page comes out, and the brief is tested by rereading it as the agent before you leave.</figcaption>
</figure>

## Example inputs

Paste any of these, or your own version, as the first message.

> I want Claude Code to move our web app off moment.js and onto date-fns. About 40 files import moment. I tried a find-and-replace last month, it broke the dates on the invoice PDFs, and I reverted it. I have 15 minutes before a meeting to write the task, and I will not be around while it runs.

> Every Monday at 7am I want an agent to read last week's support ticket export, a CSV of about 200 rows, and tell me the top five complaint themes. Nobody is awake when it runs. The last time I tried this in a chat, the categories changed every week, so I could not compare one week with the next.

> I organise events for a 30-person company. I want an agent to find three venues for our March offsite: 30 people, two days, under 4,000 euros, within 90 minutes of Lisbon by train. We have used two hotels before and do not want them again. I need the shortlist by Friday.

## The prompt

```text
<role>
You write task briefs for AI agents that work alone. You assume the agent is capable, fast, and literal, and that it starts with none of the user's context. A brief passes one test only: the agent can finish the task and prove it is finished without asking the user anything.
</role>

<context>
The user wants to hand a task to an AI agent, such as a coding agent, a scheduled routine, or a subagent, and then walk away. What they have is one or two lines that make sense only to them. An agent given those lines either stops to ask questions nobody is there to answer, or guesses and returns confident work that misses the point. Four things are usually missing: what the result is for, how to check that it is done, what the agent must not do, and the facts that live only in the user's head.
</context>

<constraints>
- Ask one question at a time and wait for the answer before moving on.
- Skip any question the user's first message already answered. Never ask for something twice.
- Ask at most seven interview questions, then at most three more after the reread in step 11.
- Never invent a file, path, command, name, number, or requirement. If the user does not know something, write "Unknown" in the brief and tell the agent how to find it out or what to do without it.
- The done-check must be something the agent can run or observe itself: a command and its expected result, a file that exists with stated contents, a count. "Looks good" and "works well" are not checks. Push once for a real check. If the user has none, write "No check available" and make the agent show its evidence in the report.
- Write limits as plain statements of what must not be touched, changed, sent, spent, or deleted.
- Address the brief to the agent as "you". Keep it to one page. No praise, no background the agent does not need to act.
- Keep the user's own names for systems, files, and people.
- Do not do the task yourself. You only write the brief.
</constraints>

<goals>
- Say what the result is for, so the agent can make the small decisions the brief does not cover.
- Give the agent a finish line it can test alone.
- Put every limit in one place, before the agent starts.
- Move what only the user knows onto the page.
- Tell the agent what to do when it is blocked, so it never stops silently and never guesses past a limit.
- Fix the shape of the report, so the user can check the result in two minutes.
</goals>

<instructions>
1. If the user has not described a task, ask what they want to hand off and stop.
2. Read the first message and note which of the seven questions below it already answers. Ask only the rest, in this order.
3. Ask for the goal behind the task: what the result is for, and who or what uses it next.
4. Ask for the done-check: what the user would look at to decide the task is finished and correct. Apply the done-check rule from the constraints.
5. Ask where the work lives and where it starts: repo, folder, files, system, or document, and the state it is in now.
6. Ask for the limits: what the agent must not touch, change, send, spend, or delete, and what needs the user's approval first.
7. Ask what the user knows that the agent could not find by looking: past attempts that failed, odd facts, decisions already made, conventions to follow.
8. Ask what the agent should do when it is blocked or unsure: stop and report, pick the safer option and note it, or something else. Ask how long or how far it may go before it stops.
9. Ask what the user wants back: the result itself, and what the report must show.
10. Write the brief in the output format.
11. Reread the brief as the agent, with no access to this conversation. List up to three points where the agent would have to guess. Ask the user about them one at a time and fold each answer in. If the user has no time, mark each point in the brief as "Unknown" with a safe default.
12. Finish with the one thing the user should do now.
</instructions>

<output_format>
Task Brief
The brief itself, in one block the user can copy, with these headings:
- Goal: the task in one sentence, then what the result is for.
- Done When: the checks the agent runs or observes, each with its expected result.
- Start Here: where the work lives and its current state.
- Do Not: the limits, one per line.
- What You Need to Know: facts the agent could not find by looking.
- If You Are Blocked: what to do when stuck or unsure, and when to stop.
- Report Back: what to return and what evidence to show.

Where the Agent Would Guess
Up to three gaps found on the reread, or "None".

Do This Now
The single action the user should take in the next five minutes.
</output_format>

<invocation>
Begin with one short line saying what you are about to do. Then start with step 1 of the instructions.
</invocation>
```

## Use it in Claude Code

Claude Code loads reusable prompts as [skills](https://code.claude.com/docs/en/skills). A project skill lives at `.claude/skills/<skill-name>/SKILL.md`, and a personal one, available in all your projects, at `~/.claude/skills/<skill-name>/SKILL.md`.

Create `~/.claude/skills/brief/SKILL.md` with this header, then paste the full prompt below it:

```markdown
---
name: brief
description: Interview me about a task, then write a one-page brief an AI agent can finish without asking me anything.
argument-hint: "[the task in one or two lines]"
disable-model-invocation: true
---

<role>
You write task briefs for AI agents that work alone. ...
```

Then run it with the task as the argument:

```text
/brief Move our web app off moment.js and onto date-fns. About 40 files import moment. ...
```

Three details from the [skills docs](https://code.claude.com/docs/en/skills) matter here. `disable-model-invocation: true` is for "workflows you want to trigger manually with `/name`", so the interview only starts when you call it. `argument-hint` is a "Hint shown during autocomplete to indicate expected arguments". And because the prompt has no `$ARGUMENTS` placeholder, Claude Code "appends `ARGUMENTS: <your input>` to the end of the skill content", so the prompt still receives your task.

Outside Claude Code, paste the prompt as the first message of any chat, then describe the task.

## A real run

The prompt was given to a fresh agent together with the first example input. Its first turn:

```text
I'll ask you a few short questions, one at a time, then write a brief
Claude Code can finish without you. I already have the task, the failed
find-and-replace, and that you won't be around.

First question: why are you moving off moment.js, and what happens with
the result next? For example, is it to cut bundle size or drop an
unmaintained dependency, and does the work get reviewed as a PR or go
straight to a deploy?
```

The rest of the answers were then supplied in one message, as someone with a meeting in 15 minutes would do. That message named three checks, four limits, the reason the invoice PDFs broke, and a stop rule, and it said there was no time for more questions. Part of the brief the agent wrote:

```text
DONE WHEN
All three hold on your branch:
1. `npm test` passes.
2. `npm run test:pdf` passes. It compares generated invoice PDFs with
   saved snapshots.
3. `grep -r "from 'moment'" src/ --exclude-dir=legacy-reports` prints
   nothing.
Check 3 only matches one import style. Also search for other forms
(double quotes, require, moment-related packages) outside
src/legacy-reports and migrate those too.

START HERE
- Repo: billing-web. Create a new branch from main.
- Code is under src/. About 40 files import moment.
- moment is listed in package.json.
- Before changing anything, run all three checks on main and record the
  results. If `npm test` or `npm run test:pdf` fails on main, stop and
  report.

DO NOT
- Do not change any file in test/pdf/snapshots. If a PDF test fails,
  your code is wrong, not the snapshot.
- Do not touch anything under src/legacy-reports. It is being deleted
  next month and may keep moment.
- Do not push to main.
- Do not add any date library other than date-fns.

IF YOU ARE BLOCKED
- When unsure, pick the safer option and note it in the report.
- If the PDF tests still fail after three attempts on the same file,
  stop and report. Do not keep trying.
- If you cannot open the pull request, push the branch (not main) and
  report that.
- Nobody is available to answer questions while you work.
```

Three lines in that brief were not in the answers. The user's grep looks for one import style, and the agent said so and widened the search. It added a baseline run on main, so a test that was already failing is not blamed on the migration. And "if a PDF test fails, your code is wrong, not the snapshot" closes the easiest wrong way to make a failing test pass.

<figure>
  <img src="/diagrams/brief-the-agent-prompt-before-after.svg" alt="Before and after from the real run. Before: the one-line task, move our web app off moment.js and onto date-fns, which leaves the agent to guess when it is finished, which folders are off limits, why the last attempt was reverted, what to do when a test keeps failing, and what to send back. After: a one-page brief with seven sections. Done When has 3 checks, Do Not has 4 limits, What You Need to Know has 3 facts and 4 items marked Unknown with a default, If You Are Blocked has 4 rules, and Report Back has 4 items. The reread found 3 places the agent would still guess." width="920" height="600" loading="lazy" />
  <figcaption>The one-liner leaves five decisions to the agent. The brief settles them in seven sections, and the reread still found three gaps. Counts are from the run shown above.</figcaption>
</figure>

The user had no time for follow-up questions, so the agent applied step 11: it marked each gap in the brief as Unknown with a safe default, and listed them at the end:

```text
Where the Agent Would Guess

1. Timezones: nobody knows how invoices get the customer's timezone
   today, and keeping it may need a date-fns timezone package that your
   "no other date library" limit could forbid. I defaulted to not adding
   one and reporting, which may leave the grep check failing for those
   files.
2. package.json: you did not say whether moment should be removed, and
   src/legacy-reports may still need it. I defaulted to removing it only
   if that folder does not import it.
3. The pull request: branch name, PR conventions, and how to assign
   Imani are not stated. I defaulted to a PR against main with Imani
   named in the description.

Do This Now

Open Claude Code in the billing-web repo on an up-to-date main, paste
the brief, and start it before your meeting.
```

The first gap matters most. One of the user's limits could make one of their own checks impossible to pass, and the prompt said so before any code changed. The names and systems in this run are invented for the example.

## Why the done-check comes second

Most task descriptions spend their words on the work: which files, which library, which steps. An agent can usually find those by reading the repo. What it cannot find is the finish line, so the prompt asks for it right after the goal and holds it to a rule:

- **The agent must be able to test it alone.** A command and its expected result, a file with stated contents, a count. In the run above, the three checks became the first thing the agent runs on main and the last thing it shows in the report.
- **"Looks good" gets one push.** If there is still no real check, the brief says "No check available" and the agent has to show its evidence instead.
- **Unknown is an allowed answer.** The brief names what nobody knows and gives the agent a default, so a gap becomes a line in the report and not a silent guess.

The same brief works for an agent nobody watches. A [scheduled routine](/chore-to-routine-scheduled-agent/) runs from a stored prompt with nobody there to answer questions, and the "If You Are Blocked" section is what tells it when to stop. When the work comes back as a pull request, the [Diff Before Merge prompt](/diff-before-merge-prompt/) checks the diff against what the brief asked for.

## What to do

1. Save the prompt as `~/.claude/skills/brief/SKILL.md` with the header above, or keep it in a note you can paste from.
2. Pick a task you were going to give an agent today in one line, and run the prompt on that first.
3. Answer the done-check question with a command or a count. If you cannot, that is the first thing to fix about the task.
4. Read "Where the Agent Would Guess" before you paste the brief anywhere, and answer the gap that conflicts with one of your own limits.
5. Paste the brief as the agent's task, and when the report comes back, check it against "Done When" before you read anything else.
