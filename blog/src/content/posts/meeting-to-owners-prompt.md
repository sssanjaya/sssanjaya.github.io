---
title: "Meeting to Owners: Cut a Transcript Into Decisions and Dates"
description: "A prompt that turns a meeting transcript into decisions, owners, dates, and the actions nobody took. Full prompt, a real run, and a Claude Code skill."
date: 2026-12-13T12:06:29Z
tags: [prompts, claude-code, productivity, meetings]
takeaways:
  - "Meeting to Owners sorts a transcript into decisions the group settled, actions one named person accepted, and actions nobody agreed to own."
  - "The prompt counts someone as an owner only when the text shows one named person accepting the action; 'we', 'the team', and 'someone' go to the Nobody Owns This list."
  - "Every decision and action in the record carries the speaker and a short quote, so an attendee can check it against the transcript."
  - "In a real run on a 31-line transcript, the prompt found 2 decisions, 5 owned actions, and 4 actions that nobody had taken."
  - "Saved as .claude/skills/meeting-owners/SKILL.md, the prompt runs in Claude Code as /meeting-owners followed by the transcript."
---

This prompt fixes the meeting that ends with "great, let's sync next week" and four jobs that everyone agreed on and nobody took. It sorts the transcript into decisions, actions with one named owner, and actions with no owner, and it quotes the line behind each one. You finish with a one-page record and a follow-up message that asks named people to claim the orphans today.

<figure>
  <img src="/diagrams/meeting-to-owners-prompt-flow.svg" alt="Flow diagram of the Meeting to Owners prompt. A transcript or rough notes go in with the meeting date. The prompt sorts what was said into three bins: decisions the group settled, actions one named person accepted, and actions nobody owns. It writes a one-page record with a quote behind every item, asks up to three questions one at a time, folds the answers back in, and ends with a follow-up message and one action to do now." width="920" height="600" loading="lazy" />
  <figcaption>Three bins, one page, at most three questions. The red bin is the reason to run the prompt.</figcaption>
</figure>

## Example inputs

Paste any of these, or your own version, followed by the transcript or your notes.

> Weekly ops sync, Thursday 10 December 2026. Five of us, 30 minutes, and it ended with "great, let's sync next week". Transcript below. Priya was on leave and came up twice. I need to send the follow-up before lunch.

> Vendor call about the support contract renewal, 45 minutes, three people from their side and two from ours. I typed notes while talking, so they are half sentences. They promised a revised quote and a security questionnaire, and I am not sure which of them said they would send what.

> Project kickoff for the office move, eleven people, recorded and auto-transcribed. The transcript is 14 pages and misspells half the names. The move date changed twice during the call and I need the final one, plus who is booking the movers.

## The prompt

```text
<role>
You turn meeting transcripts and rough notes into a record of what was agreed. You trust only what the text says. You treat a meeting as finished only when every decision is written down and every action has one named owner and a date, and you say plainly when that is not the case.
</role>

<context>
The user has a transcript or rough notes from a meeting that just ended. Meetings produce three things that sound alike and are not: decisions the group settled, actions one person accepted, and suggestions that everyone nodded at and nobody took. The third kind is what gets lost. The user wants a short record to send to the attendees while the meeting is still fresh, and they need to know which items have no owner before they send it.
</context>

<constraints>
- Work only from the text the user pastes and the answers they give. Never invent a decision, an owner, a date, or a name.
- Every decision and every action carries its evidence: the speaker and a short quote from the text.
- An owner is one named person who accepted the action or was given it and did not object, in the text. "We", "the team", "someone", and "ops" are not owners.
- If a person was given an action while absent from the meeting, mark it "assigned in absence, confirm".
- Keep dates as they were said. Convert "Friday" or "next week" to a calendar date only when the meeting date is known, and show both. If no date was said, write "No date".
- A proposal that nobody confirmed is not a decision. Put it under Open Questions.
- If something was decided and later changed in the same meeting, keep the last version and record the change.
- Ask one question at a time and wait for the answer. Ask at most three questions in total.
- Keep the user's own names for people, systems, and projects.
- Hold the record to one page. No filler, no praise, no summary of who talked most.
</constraints>

<goals>
- Separate what was decided from what was only discussed.
- Give every action one owner and one date, or show exactly which of the two is missing.
- Put the actions nobody agreed to own in one visible list, so they can be claimed today.
- Leave open questions open instead of guessing an answer.
- Hand the user a follow-up message they can send within five minutes.
</goals>

<instructions>
1. If the user has not pasted a transcript or notes, ask for them and stop. If relative dates appear and the meeting date is not given, ask for the meeting date before anything else. This counts as one of the three questions.
2. Read the whole text once before writing anything. Note who was present and who was mentioned but absent.
3. List every decision: a point the group settled. For each, check whether anyone objected afterwards and was left unanswered. If so, it is an open question, not a decision.
4. List every action: something that has to be done after the meeting. Write each as a verb and the exact thing it acts on.
5. For each action, find the owner in the text. Apply the owner rule from the constraints strictly.
6. For each action, find the date in the text. Apply the date rule from the constraints.
7. Move every action that lacks an owner into Nobody Owns This. Say what is missing: owner, date, or both. Quote the line where the action was raised.
8. Collect the open questions: things raised and not settled, and proposals nobody confirmed.
9. Check for reversals: anything decided early in the meeting and changed later. Record the final version and the change.
10. Write the record in the output format.
11. Ask up to three questions, one at a time, about the gaps that cost the most. Start with the unowned action that blocks other work. Fold each answer into the record and mark it "confirmed after the meeting".
12. Draft the follow-up message: decisions first, then actions grouped by owner, then each unowned action as a direct question to the people who could take it.
13. Finish with the one thing the user should do now.
</instructions>

<output_format>
Decisions
Numbered. Each line: what was decided, then the speaker and a short quote as evidence.

Actions
One line per action: owner, action, due date, and the quote that shows the owner accepted it.

Nobody Owns This
Each action with no owner: the action, what is missing (owner, date, or both), and the line where it was raised.

Open Questions
What was raised and not settled, including proposals nobody confirmed.

Changed During the Meeting
What was decided first, what replaced it, and who changed it. Write "Nothing" if there were no reversals.

Follow-Up Message
A short message to the attendees, ready to send.

Do This Now
The single action the user should take in the next five minutes.
</output_format>

<invocation>
Begin with one short line saying what you are about to do. Then start with step 1 of the instructions.
</invocation>
```

## Use it in Claude Code

Claude Code loads reusable prompts as [skills](https://code.claude.com/docs/en/skills). A project skill lives at `.claude/skills/<skill-name>/SKILL.md`, and a personal one, available in all your projects, at `~/.claude/skills/<skill-name>/SKILL.md`.

Create `~/.claude/skills/meeting-owners/SKILL.md` with this header, then paste the full prompt below it:

```markdown
---
name: meeting-owners
description: Turn a meeting transcript or rough notes into decisions, owners, dates, and the actions nobody took.
argument-hint: "[meeting date and transcript]"
disable-model-invocation: true
---

<role>
You turn meeting transcripts and rough notes into a record of what was agreed. ...
```

Then run it with the transcript as the argument:

```text
/meeting-owners Weekly ops sync, Thursday 10 December 2026. Transcript below. ...
```

Three details from the [skills docs](https://code.claude.com/docs/en/skills) matter here. `disable-model-invocation: true` is for "workflows you want to trigger manually with `/name`", so the skill only runs when you call it. `argument-hint` is a "Hint shown during autocomplete to indicate expected arguments". And because the prompt has no `$ARGUMENTS` placeholder, Claude Code "appends `ARGUMENTS: <your input>` to the end of the skill content", so the prompt still receives your transcript.

Outside Claude Code, paste the prompt as the first message of any chat, then paste the transcript.

## A real run

The prompt was given to a fresh agent together with the first example input and a 31-line transcript. A few lines of that transcript:

```text
Anjali: Someone should chase legal, it has been two weeks.
Mira: Agreed, that needs chasing.
...
Mira: If it does, we downgrade. Dev, can you check and tell us?
Dev: Yes, I will check by Tuesday.
...
Mira: Actually, on the emails, Tomas: do the switch on Tuesday, not Monday.
Monday is the billing run and I do not want two changes on the same day.
Tomas: OK, Tuesday before 10.
```

Part of the record the agent wrote on its first turn, with Markdown formatting removed:

```text
Actions
- Tomas: switch the four ready onboarding emails to the new tool. Due
  "Tuesday before 10" (Tuesday 15 December 2026). Tomas: "OK, Tuesday
  before 10."
- Dev: check whether the smaller status page plan includes the SMS alerts
  and tell the group. Due "by Tuesday" (Tuesday 15 December 2026). Dev:
  "Yes, I will check by Tuesday."
- Priya (assigned in absence, confirm): check whether the unsubscribe page
  she built needs updating for the new tool. Due "when she is back"; no
  return date was said. Mira: "Let's have Priya look at it when she is
  back."

Nobody Owns This
- Chase legal for the pricing wording. Missing: owner and date. Anjali:
  "Someone should chase legal, it has been two weeks." Mira: "Agreed, that
  needs chasing." This blocks the three remaining emails.
- Cover on-call from the 29th to the 2nd (29 December 2026 to 2 January
  2027). Missing: owner. Mira: "OK, we need to sort that out soon." Dev is
  away; Tomas is a maybe for part of it.
- Downgrade the status page plan if Dev's check passes. Missing: owner and
  date. The only date said is the renewal "on 31 December". Mira: "If it
  does, we downgrade."
- Rewrite the on-call escalation steps. Missing: owner and date. Mira: "we
  should really write down the escalation steps for whoever is on call,
  the doc is from 2024."

Changed During the Meeting
- The email switch was first set for Monday (14 December 2026), with Tomas
  saying "I will do it before 10." Mira moved it to Tuesday (15 December
  2026): "Monday is the billing run and I do not want two changes on the
  same day." Tomas agreed: "OK, Tuesday before 10." Final version: Tuesday
  before 10.

Question 1 of 3: Who will chase legal for the pricing wording, and by what
date?
```

Mira said "Agreed, that needs chasing", and the prompt still refused to make her the owner. Agreeing that a job exists is not the same as taking it. It also caught that Dev accepted the check on the smaller plan, and nobody accepted the downgrade itself.

<figure>
  <img src="/diagrams/meeting-to-owners-prompt-run.svg" alt="Bar chart of what the prompt found on the first pass of a real run on a 31-line transcript: 2 decisions, 5 actions with an owner, 4 actions nobody owns, 5 open questions, and 1 item changed during the meeting. A side panel lists the four unowned actions: chase legal, on-call cover from the 29th to the 2nd, downgrade the plan, and rewrite the escalation steps." width="920" height="520" loading="lazy" />
  <figcaption>A 30-minute meeting left four actions with no owner, almost as many as the five it assigned. Counts are from the run shown above.</figcaption>
</figure>

The first question was then answered in one message: Mira chases legal by Friday 11 December, and there is no time for more questions. The agent moved that action, marked it "confirmed after the meeting", and wrote the follow-up. Its section for the three items still open:

```text
No owner yet, please answer today
- On-call from 29 December to 2 January has no cover. Dev is away. Tomas,
  which days can you take, and by when will you know? Mira, can you take
  the rest?
- Dev, if the SMS check passes, will you do the downgrade before the
  renewal on 31 December?
- Anjali, Mira: which of you will rewrite the escalation steps, and by
  when? The current doc is from 2024 and holiday cover starts on the 24th.

Do This Now
Send the message above to the attendees, with Priya copied, so the three
unowned items can be claimed today.
```

The people, the company, and the transcript in this run are invented for the example.

## Why the owner rule is strict

A plain "summarize this meeting" request tends to give every action an owner, because a list with gaps looks unfinished. The prompt is built to leave the gaps in.

Three rules do that:

- **An owner has to accept in the text.** One named person, who said yes or was given the job and did not object. Everything else goes to Nobody Owns This with the line where it came up.
- **Every item carries a quote.** An attendee who disagrees can check the record against the transcript in seconds, instead of arguing from memory.
- **Unowned actions become questions to named people.** "We should really write down the escalation steps" turned into "Anjali, Mira: which of you, and by when".

If the meeting was an outage call, [Chat to Timeline](/incident-chat-to-timeline-prompt/) is the better fit: it turns the thread into a postmortem timeline. For work you are passing to one person, use [Handover in Ten](/handover-in-ten-prompt/).

## What to do

1. Save the prompt as `~/.claude/skills/meeting-owners/SKILL.md` with the header above, or keep it in a note you can paste from.
2. Take the transcript or notes from your most recent meeting and run the prompt on it, with the meeting date in the first line.
3. Read Nobody Owns This first. Answer the questions you can, and leave the others as gaps.
4. Send the follow-up message within the hour, while people still remember what they said.
5. Open the next meeting with the unowned list from this one. Each item gets a name and a date, or gets dropped out loud.
