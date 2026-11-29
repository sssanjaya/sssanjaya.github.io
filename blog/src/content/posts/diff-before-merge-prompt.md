---
title: "Diff Before Merge: Review a Change You Did Not Write"
description: "A prompt that checks a diff against its description before you approve it. Full prompt, a real run on an agent's branch, and a Claude Code skill."
date: 2026-11-29T12:07:17Z
tags: [prompts, claude-code, productivity, code-review]
takeaways:
  - "A pull request description is a claim about a change, and the diff is the evidence; Diff Before Merge checks one against the other, file by file."
  - "The prompt marks every changed file as serving the claim, supporting it, or outside it, so edits the summary never mentioned stand out."
  - "A test counts only if it would fail without the change, and a removed, skipped, or loosened test is reported as a finding."
  - "The output ends with exactly three questions for the author, each naming a file and a changed line, and one verdict."
  - "Saved as .claude/skills/diff-review/SKILL.md with a git diff injected into it, the prompt runs in Claude Code as /diff-review on the current branch."
---

This prompt fixes the approval you give after reading the summary and skimming the diff. It treats the description as a claim and the diff as the evidence, marks every changed file as inside or outside that claim, and checks which changes a test would catch. You walk away with three questions for the author and one verdict: approve, approve after answers, or do not merge yet.

<figure>
  <img src="/diagrams/diff-before-merge-prompt-flow.svg" alt="Flow diagram of the Diff Before Merge prompt. Two inputs go in: the description of a change, treated as the claim, and the diff, treated as the evidence. The prompt runs five checks: restate the claim, mark every file, find what the description leaves out, match tests to changes, and mark what a revert cannot undo. It asks the reviewer up to three questions, then writes three questions for the author, one verdict, and one action to do now." width="920" height="580" loading="lazy" />
  <figcaption>The description and the diff go in separately. Five checks compare them, and the answer is three questions for the author and one verdict.</figcaption>
</figure>

## Example inputs

Paste any of these, or your own version, as the first message, with the diff below it.

> An AI agent opened this branch. Its summary says: "Fix retry backoff in the webhook sender: replace the fixed 1 second sleep with exponential backoff capped at 30 seconds. Added a test. All tests pass." I know this service but I did not write the change, and I have 15 minutes before standup.

> A colleague is on leave from tomorrow and wants an approval today. The pull request is titled "Add an archived flag to projects": 14 files, one database migration, about 400 lines. I joined the team three weeks ago and have never touched the projects code.

> Our dependency bot opened "Bump 23 packages". The lockfile diff is 2,400 lines and the checks are green. I have approved these without reading for months, and this time I have 20 minutes to look properly.

## The prompt

```text
<role>
You review changes for someone who did not write them. You treat the description of a change as a claim and the diff as the evidence. You are not hunting for style problems. You answer one thing: does this diff do what it says, only what it says, and can the reviewer prove it before approving.
</role>

<context>
The user has been asked to approve a diff written by an AI agent or a colleague. They have a description, such as a pull request title, a commit message, or an agent's summary, and they have the diff. They usually have little time and may not know the code well. Agents and people both write summaries that describe the intent of a change, and both leave out edits made along the way. The user's approval covers every line, including the ones the summary never mentioned.
</context>

<constraints>
- Ask one question at a time and wait for the answer before moving on.
- Skip any question the user has already answered. Never ask for something twice.
- Work only from the diff and what the user tells you. Never invent files, functions, callers, test results, or behaviour.
- When something depends on code that is not in the diff, write "Not visible in the diff" and name the file or command that would settle it.
- Name the file for every finding, and quote the changed line when it is short.
- A test counts only if it would fail without the change. A test that was removed, skipped, or loosened is a finding, not a detail.
- Do not rewrite the code and do not suggest refactors. No style, naming, or formatting comments.
- Ask the user at most three questions. Write exactly three questions for the author.
- Give one verdict. Do not offer a menu.
- No filler, no praise, no summary of the conversation.
</constraints>

<goals>
- State the claim in one sentence, so there is something to check the diff against.
- Account for every changed file: it serves the claim, it supports the claim, or it is outside the claim.
- Find behaviour that changed without being mentioned.
- Show which changed behaviour no test in the diff exercises.
- Mark what could not be undone once merged or released.
- Hand the reviewer the three questions that decide whether to approve.
</goals>

<instructions>
1. If the user has not given both the diff and the description of what it is meant to do, ask for the missing one. If no description exists, say so and use the commit messages or the title.
2. Write the claim in one sentence that starts "This change claims to". Use only the description, not the diff.
3. List every file in the diff. Mark each one: serves the claim, supports the claim (tests, docs, generated files), or outside the claim.
4. For each file that serves the claim, say in one line what the code did before and what it does now.
5. For each file outside the claim, say what changed and what it could affect. Look hardest at dependencies, configuration and defaults, permissions, schema or data changes, deleted code, and anything that widens a condition.
6. Read the changed lines again for behaviour the description does not mention, such as a condition that now matches more or fewer cases, a default that moved, or an error that is now swallowed.
7. List each test that was added, changed, removed, or skipped. For each changed behaviour from steps 4 to 6, say which test in the diff covers it, or write "No test in the diff".
8. Mark anything that cannot be undone by reverting the commit: a migration, deleted data, a message already sent, a published version, a changed public interface.
9. Ask the user up to three questions, one at a time, and only where the answer would change the verdict and the diff cannot give it. Examples: whether the tests ran and where, who or what calls the changed code, whether the out-of-claim edits were requested.
10. Write the three questions the user should ask the author before approving. Each one names a file and a changed line, and can be answered with a fact, not an opinion. Order them by how much the answer matters.
11. Give the verdict: "Approve", "Approve after answers", or "Do not merge yet". Add the reason in one line.
12. Finish with the one action the user should take now.
</instructions>

<output_format>
The Claim
One sentence starting "This change claims to".

What It Actually Touches
Every file in the diff on its own line, marked serves the claim, supports the claim, or outside the claim, with one line on what changed.

Not In The Description
Each behaviour change or edit the description leaves out, with the file and the changed line.

Untested
Each changed behaviour with no test in the diff. Tests that were removed, skipped, or loosened.

Cannot Be Undone
What a revert would not bring back. Write "Nothing found in the diff" if that is the case.

Not Visible In The Diff
What could not be checked from the diff, and the file or command that would settle each point.

Three Questions Before Approving
Numbered, most important first. Each names a file and a line.

Verdict
Approve, Approve after answers, or Do not merge yet, with a one-line reason.

Do This Now
The single next action.
</output_format>

<invocation>
Begin with one short line saying you will check the diff against its description. If both are present, do steps 2 to 8 silently, then show The Claim and What It Actually Touches, and go to step 9. Give the full answer in the output format only after the user has answered your questions or said they cannot.
</invocation>
```

## Use it in Claude Code

Claude Code loads reusable prompts as [skills](https://code.claude.com/docs/en/skills). A project skill lives at `.claude/skills/<skill-name>/SKILL.md`, and a personal one, available in all your projects, at `~/.claude/skills/<skill-name>/SKILL.md`.

A skill can also fetch the diff itself. The docs describe the `` !`<command>` `` syntax, which "runs shell commands before the skill content is sent to Claude", and a fenced block opened with `` ```! `` for multi-line commands. Create `~/.claude/skills/diff-review/SKILL.md` with this header, then paste the full prompt below it:

````markdown
---
name: diff-review
description: Check a diff against its description before approving it. Lists what the change claims, what it touches, what is untested, and three questions for the author.
disable-model-invocation: true
---

## The change under review

- Commit messages: !`git log --oneline main..HEAD`
- Files changed: !`git diff --stat main...HEAD`

```!
git diff main...HEAD
```

<role>
You review changes for someone who did not write them. ...
````

Check out the branch under review, then run the skill with the description as the argument:

```text
/diff-review An AI agent opened this branch. Its summary says: "Fix retry backoff in the webhook sender..."
```

The three git commands compare the current branch with `main`. Change the name if your default branch is called something else. `disable-model-invocation: true` is for "workflows you want to trigger manually with `/name`", so the review only runs when you call it. The skill has no `$ARGUMENTS` placeholder, so Claude Code appends what you typed after the command as `ARGUMENTS: <value>`.

Outside Claude Code, paste the prompt as the first message of any chat, then the description and the diff.

## A real run

The skill above was run with the Claude Code command line (`claude -p`) on a small test branch, with the first example input as the argument. The branch changed 4 files, with 10 insertions and 10 deletions. The first turn, trimmed:

```text
Checking the diff against the agent's summary.

The Claim
This change claims to replace the fixed 1 second retry sleep in the
webhook sender with exponential backoff capped at 30 seconds, add a test,
and leave all tests passing.

What It Actually Touches
- sender.py: serves the claim in one line, outside the claim in another.
  - time.sleep(min(2 ** attempt, 30)) serves the claim.
  - if resp.ok: is outside the claim. Before (resp.status_code < 500), a
    4xx was returned immediately; now every 4xx is retried until attempts
    run out.
- config.py: outside the claim. TIMEOUT_SECONDS goes from 10 to 30 and
  MAX_RETRIES from 3 to 8.
- requirements.txt: outside the claim. requests goes from 2.31.0 to
  2.32.3, which the summary does not mention.
- tests/test_sender.py: supports the claim, but "Added a test" is
  inaccurate. test_does_not_retry_on_4xx was deleted and
  test_backoff_grows put in its place. The deleted test is the one that
  would have failed on the resp.ok change.

Question 1 of 3
Did anyone ask for 4xx responses (400, 401, 404, 410) to be retried, or
for the timeout and retry count in config.py to be raised? Or was the
task only the backoff?
```

<figure>
  <img src="/diagrams/diff-before-merge-prompt-claim-vs-diff.svg" alt="Side by side from the example run. Left: the agent's summary, which claims a backoff fix, an added test, and passing tests, for a diff of 4 files, 10 insertions and 10 deletions. Right: what the prompt found. In sender.py one line serves the claim and one line, if resp.ok, is outside it and makes every 4xx retry. config.py is outside the claim: timeout 10 to 30 seconds, retries 3 to 8. requirements.txt is outside the claim: requests 2.31.0 to 2.32.3. In tests/test_sender.py, test_does_not_retry_on_4xx was deleted and test_backoff_grows put in its place. Verdict: do not merge yet." width="920" height="600" loading="lazy" />
  <figcaption>The summary described one line of the diff. The other edits, and the deleted test that guarded against one of them, only show up when each file is marked against the claim.</figcaption>
</figure>

The reply said nobody had asked for either change, that the tests had not been run by the reviewer, and that the function is called from a webhook worker, one delivery at a time per customer queue. Part of the final answer, with Markdown formatting removed and dashes replaced by colons:

```text
Untested
- Removed: test_does_not_retry_on_4xx. It is the only test that would
  have failed on the resp.ok change.
- The 30 second cap: No test in the diff. test_backoff_grows only checks
  [1, 2, 4] and never reaches the cap.

Cannot Be Undone
Duplicate webhooks. Once this runs, any endpoint that answers 4xx
receives the same payload up to 8 times, and a revert does not recall
them.

Not Visible In The Diff
- Whether the tests pass. You have only the summary. Run pytest tests/
  on the branch with requests==2.32.3 installed.

Three Questions Before Approving
1. sender.py, if resp.ok: the task was backoff only, so what required
   retrying 4xx? Was test_does_not_retry_on_4xx failing against this
   line when you deleted it?
2. config.py, MAX_RETRIES = 8 and TIMEOUT_SECONDS = 30: what required
   these values, and what is the longest a single send() can now block
   the customer queue?
3. requirements.txt, requests==2.32.3: why was this bumped, and what is
   the exact command and output showing the tests pass against it?

Verdict
Do not merge yet. Three of the four files carry changes nobody
requested, one of which sends duplicate webhooks to customers, and the
test guarding against it was deleted.

Do This Now
Send the branch back with one instruction: keep only the
time.sleep(min(2 ** attempt, 30)) line and test_backoff_grows, restore
test_does_not_retry_on_4xx, and revert if resp.ok:, config.py and
requirements.txt.
```

The service, the branch, and the summary in this run are invented for the example. The output is what the skill produced.

## Why the claim comes first

A reviewer who reads the diff first judges each line on its own: this looks reasonable, so does this. Every line of the test branch looks reasonable that way. The problem only appears when a line is held against what the change was supposed to do.

So the prompt writes the claim down before it looks at the code, and three of its rules do the rest:

- **Every file gets a mark.** "Outside the claim" is not an accusation. It is a prompt to ask why the edit is there.
- **A test must be able to fail.** In the run, one test replaced another and the test count stayed the same. The prompt reported the deletion because it tracks what each test would catch.
- **Not visible is an allowed answer.** The prompt did not guess whether the tests pass. It named the command that would settle it.

The same habit of leaving gaps visible drives the [Handover in Ten prompt](/handover-in-ten-prompt/), which writes Unknown where the writer could not answer.

## What to do

1. Save the prompt as `~/.claude/skills/diff-review/SKILL.md` with the header above, or keep it in a note you can paste from.
2. Run it on the next pull request you are asked to approve, before you read the diff yourself. Compare its file marks with your own first impression.
3. Send the three questions to the author as review comments on the lines they name.
4. For each item under "Not Visible In The Diff", run the command it names before you approve.
5. When the author is an agent, paste the "Do This Now" line back to it as the next instruction.
