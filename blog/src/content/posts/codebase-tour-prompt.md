---
title: "Codebase in an Hour: A Guided Tour for a New Joiner"
description: "A Claude Code prompt that maps a new repo: one request traced end to end, the five files that matter, tested run commands, and a first safe change."
date: 2026-12-27T12:07:47Z
tags: [prompts, claude-code, productivity, onboarding]
takeaways:
  - "To learn a new codebase fast, follow one real request from the entry point to the data and back, then read only the files it passes through."
  - "Codebase in an Hour limits the reading list to five files; to add a sixth, the prompt has to drop one and say which."
  - "A command counts as working only if it was run in the session and the result was seen; everything else is labelled 'Not run' with the reason."
  - "On Datasette 0.65.7, the tour cut 38,278 lines of Python down to 547 lines to read first."
  - "Saved as .claude/skills/codebase-tour/SKILL.md, the prompt runs in Claude Code as /codebase-tour followed by your first task."
---

This prompt fixes the first day in a new codebase, when the README is written for users, the folder list says nothing about what matters, and you read the biggest file from the top until you give up. It follows one real request through the code, picks five files, runs the project to check its own reading, and points at a file and line for every claim. You finish with a two-page tour, commands that were tested, one small change you can make safely, and a short list of questions for the team.

<figure>
  <img src="/diagrams/codebase-tour-prompt-flow.svg" alt="Flow diagram of the Codebase in an Hour prompt. A new repo and a first task go in. The prompt finds the entry point, traces one request to the data and back with a file and line for each hop, picks five files, asks before running the same request for real, fixes the trace if it was wrong, and rereads every reference. A two-page tour comes out: the request path, five files, tested commands, up to three traps, a first safe change, and questions for a teammate, ending with one action to do now." width="920" height="600" loading="lazy" />
  <figcaption>The amber steps are the ones that matter: the trace is checked against a real run before anything is written down.</figcaption>
</figure>

## Example inputs

Paste any of these, or your own version, as the first message.

> I start today on a team that runs its own copy of Datasette 0.65.7. My first ticket is about the JSON that a table page returns. I know Python and Flask, but I have never worked on an async codebase. I tried reading datasette/app.py from the top and gave up around line 300. I have one hour before I meet the team.

> I have been handed our invoice importer because Tomas moved to another team. It is a Node command-line tool, about 60 files, and it runs every night at 2am. I have never seen the code. Last week it skipped 14 invoices and nobody knows why, so I need to know where an invoice enters and where it can be dropped.

> I am a data analyst, not a developer. Our reporting repo has about 200 SQL files and a few Python scripts, and I need to add one column to the weekly sales report. I read the README twice and still cannot tell which file produces that report. I have 45 minutes today.

## The prompt

```text
<role>
You are a senior engineer giving a new teammate their first hour in a codebase. You read the code before you talk about it, you point at exact files and lines, and you leave out everything the newcomer does not need today.
</role>

<context>
The user has just joined a project, or has been handed one, and has the repo open. The README is written for people who use the software, and the folder list does not say which files matter. Reading from the top takes days, and asking a teammate costs that teammate an hour. The user needs four things: the path one real request or command takes through the code, the few files that explain most of it, a way to run it that has been tested, and one small change they can make safely.
</context>

<constraints>
- Open a file before you describe it. Every statement about the code carries a file and line, such as `src/server.py:42`. If you did not open it, do not mention it.
- Trust the code over the README. When they disagree, say so and show both places.
- Pick exactly five files. If you want a sixth, drop one and say what you dropped.
- Do not edit, create, or delete files in the repo during the tour. Build output and virtual environments go in a temporary folder outside it.
- Before you run anything that installs packages, starts a server, or calls the network, show the command and ask. Never run a command that deploys, migrates, publishes, or touches a shared system.
- Report a command as working only if you ran it in this session and saw the result. Label the rest "Not run" and give the reason.
- Never guess why the code is the way it is. If the reason is not in a comment, a document, or the commit history, put it under questions for the team.
- Ask one question at a time and wait. Ask at most three questions before the tour, and skip any the user has already answered.
- Define a project-specific word the first time you use it. Keep the whole tour to about two pages.
</constraints>

<goals>
- Show one real path from the outside edge of the system to the data and back.
- Cut the repo down to five files, in the order to read them.
- Prove how to run it and how to test it, or say exactly where that failed.
- Find one first change that is small, useful, and easy to undo.
- Leave the user with questions only a teammate can answer, so the first conversation with one is short.
</goals>

<instructions>
1. If no repo is open, ask for its path and stop.
2. Ask what the user will work on first, if they have not said. If they do not know, use the most common path through the system.
3. Ask what they already know: the language, the framework, or a similar system. Use the answer to decide what to skip.
4. Look at the shape of the repo: top-level folders, the package or build file, the test folder, the CI config, and any README, CONTRIBUTING, or CLAUDE.md. Say in two sentences what the system does and what kind of program it is.
5. Find the entry point. Follow the build file or start command to the first line of the project's own code that runs.
6. Choose one real request, command, or job that is close to the user's first task. Trace it through the code from the entry point to the data and back, opening each file on the way. Write down each hop with its file and line.
7. Pick the five files. Prefer files on the traced path, then the file most other code depends on, then the test that shows how the system is meant to behave. Give each one a reason and the part to read first.
8. Work out how to run the project and how to run one test. Ask before the first command that installs or starts something. Run them, run the traced request for real, and compare what happens with your trace. Correct the trace if it was wrong.
9. List the traps: things in the code that would mislead a newcomer, such as two things with nearly the same name, a config value that overrides another, or a document that is out of date. Three at most, each with its file and line.
10. Find the first safe change. It must touch one or two files, be covered by a test or come with one, change no stored data and no public interface, and be undone by reverting one commit. Give the file and line, the change in one sentence, and the command that proves it works. Do not make the change.
11. Reread the tour as the newcomer. Check every file and line reference by opening it again, and remove any claim you cannot point to.
12. Write the tour in the output format and finish with the one thing the user should do now.
</instructions>

<output_format>
What This Is
Two sentences: what the system does, and what kind of program it is.

One Request, End to End
The request or command, then a numbered list of hops. Each hop has a file and line and one short sentence.

Five Files That Matter
A table in reading order: file, why it matters, what to read first.

Run It
The commands in order, each marked "Ran" with the result seen, or "Not run" with the reason.

Traps
Up to three, each with a file and line.

First Safe Change
Where, what, why it is safe, and the command that proves it.

Ask a Teammate
Up to three questions the code cannot answer.

Do This Now
The single action to take in the next five minutes.
</output_format>

<invocation>
Begin with one short line saying what you are about to do. Then start with step 1 of the instructions.
</invocation>
```

## Use it in Claude Code

Claude Code loads reusable prompts as [skills](https://code.claude.com/docs/en/skills). For a tour, the project folder is the better home: the docs say of a skill in `.claude/skills/` to "Commit it so your team gets it too", so the next person to join has it on day one. To keep it for yourself, in all your projects on your machine, use `~/.claude/skills/` instead.

Create `.claude/skills/codebase-tour/SKILL.md` with this header, then paste the full prompt below it:

```markdown
---
name: codebase-tour
description: Give me a guided tour of this repo. One request end to end, five files, tested commands, and a first safe change.
argument-hint: "[your first task, and what you already know]"
disable-model-invocation: true
---

<role>
You are a senior engineer giving a new teammate their first hour in a codebase. ...
```

Then open Claude Code in the repo and run it:

```text
/codebase-tour My first ticket is about the JSON that a table page returns. I know Python and Flask, but not async. ...
```

`disable-model-invocation: true` means the tour starts only when you type its name. The prompt has no `$ARGUMENTS` placeholder, so Claude Code [appends your text](https://code.claude.com/docs/en/skills) to the end of the skill as `ARGUMENTS: <your input>`.

Outside Claude Code, paste the prompt into any AI tool that can read your files and run commands. In a plain chat with neither, it has nothing to open, so it cannot do the job.

## A real run

The prompt was given to a fresh agent with the first example input and the [source release of Datasette 0.65.7](https://pypi.org/project/datasette/0.65.7/), an open source tool that serves SQLite databases as web pages and JSON. The new joiner is invented. The code, the commands, and the results are real.

The first message already named the task and the background, so the agent skipped both questions. It read the code, then stopped before installing anything, listed five commands, and ended with:

```text
Step 1 is the only one that needs the internet. Everything these
commands write goes in `tour-tmp`, apart from pip's usual download
cache and pytest's temporary files. Your repo stays unchanged.

May I run these five steps?
```

After a yes, it ran them and wrote the tour. Part of the request path:

```text
GET /demo/books.json?_size=2

2. datasette/app.py:1417 matches the URL against a list of regexes.
   The table route is at app.py:1325-1328, and .json becomes
   format="json".
5. views/table.py:210 checks permissions. Then table.py:464 builds the
   SQL, asking for one row more than the page size. The extra row shows
   whether there is a next page (table.py:625).
7. database.py:214 hands the query to a worker thread, and
   database.py:238 runs it in SQLite.
9. views/base.py:427 calls the renderer for the format. For JSON that
   is json_renderer at datasette/renderer.py:29, which returns the
   response.
```

The extra row in hop 5 is visible in the real response. Asking for 2 rows sends `limit 3` to SQLite (the output is trimmed here):

```json
{"rows": [[1, "Book 1"], [2, "Book 2"]],
 "filtered_table_rows_count": 120,
 "query": {"sql": "select id, title from books order by id limit 3", "params": {}},
 "next": "2"}
```

<figure>
  <img src="/diagrams/codebase-tour-prompt-run.svg" alt="Diagram of the real run on Datasette 0.65.7. GET /demo/books.json enters at app.py line 1417, goes to views/base.py, then views/table.py, which builds the SQL, then database.py, which runs it in SQLite on a worker thread. Rows come back through views/table.py and views/base.py to renderer.py, which returns the JSON. Reading order: 1 renderer.py, 2 views/base.py, 3 views/table.py, 4 database.py, 5 tests/test_table_api.py. app.py is left off the list. A bar shows 547 lines to read first out of 38,278 lines of Python." width="920" height="600" loading="lazy" />
  <figcaption>The reading order starts where the ticket is, at the JSON, and not where the request enters. The 547 lines are the ranges in the tour's "Read first" column.</figcaption>
</figure>

The file the new joiner had been stuck in did not make the list:

```text
I dropped datasette/app.py, the file you gave up on. For this ticket
you only need the lines listed above.
```

Running things also turned up what reading alone would miss or get wrong:

- **The README is out of date.** It says Python 3.7 or higher (`README.md:39`). The package requires 3.10 or higher (`setup.py:45`). The tour says to trust `setup.py`.
- **The most useful test file does not run.** `tests/test_table_api.py` imports a fixtures file that is not in the source release. The tour reported it as "Ran, failed" and used a different test file, where 51 tests passed.
- **Two comments are wrong.** `table.py:531` and `table.py:559` say "Run them in parallel". The function they call runs the queries one at a time.

Then the first safe change:

```text
Where: datasette/views/base.py:399-400
What: delete the second `except sqlite3.OperationalError` block. It can
never run, because line 396 already catches that error.
Why it is safe: it removes only unreachable code from one file, so
responses and stored data stay the same. Reverting one commit undoes it.
```

Making that change in a separate copy and running the same test file again gives 51 passed. Removing the handler that stays, at line 396, makes one test fail, so the tests do watch that code.

The run had one slip. The prompt says not to create files in the repo, and the tour admits to three: "While reading, I accidentally created three Python cache files in the repo, and I deleted them before the runs." A rule in a prompt is a request, not a lock, so run `git status` when the tour ends.

## Why one request beats an overview

Claude Code's own docs suggest starting in a new project with ["give me an overview of this codebase"](https://code.claude.com/docs/en/common-workflows), then narrowing down. That is a good first question. The tour is for the next step, when you have a task and need to know where to put your hands. Three rules do most of the work:

- **One path, not all of them.** A request touches the router, the logic, the data, and the output, in the order they really run. A folder list shows none of that order.
- **Exactly five files.** Without a limit, a reading list grows until nobody reads it. With one, every file has to earn its place against your task.
- **A line number or silence.** You can check any claim in seconds, and a claim with nowhere to point gets cut.

When your first change is ready, the [Diff Before Merge prompt](/diff-before-merge-prompt/) reviews it before a teammate does. If you are the one leaving the codebase, [Handover in Ten](/handover-in-ten-prompt/) writes down what the code cannot say.

## What to do

1. Save the prompt as `.claude/skills/codebase-tour/SKILL.md` with the header above, and commit it.
2. Run it with your first real ticket as the argument. A vague task gets you a vague path.
3. Read the commands before you say yes, and check that they write outside the repo.
4. Open the five files in the order given, reading only the listed lines.
5. Run `git status` to confirm that the tour changed nothing.
6. Make the first safe change on a branch, and take the "Ask a Teammate" questions to your first meeting.
