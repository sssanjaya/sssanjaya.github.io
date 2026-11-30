---
title: "Chat to Timeline: Turn an Incident Thread Into a Postmortem"
description: "A prompt that turns a messy incident chat export into a tagged timeline and postmortem draft with nothing invented. Full prompt, a real run, and a skill."
date: 2026-11-30T23:30:05Z
tags: [prompts, claude-code, productivity, incident-response]
takeaways:
  - "Chat to Timeline tags every line of an incident thread as SAW, DID, DECIDED or GUESSED, and keeps the time and the speaker on each one."
  - "A cause counts as confirmed only if someone in the thread tested it; every other theory is marked ruled out or never tested."
  - "The prompt computes durations only from times written in the thread and shows the two times it subtracted."
  - "Follow-ups are copied from the thread word for word, and any that nobody claimed are marked No owner named."
  - "Saved as .claude/skills/timeline/SKILL.md, the prompt runs in Claude Code as /timeline followed by the path of the chat export."
---

This prompt fixes the postmortem that gets written from memory three days later, with the first guess of the incident recorded as its cause. It reads the chat export as the only record, tags every line as seen, done, decided or guessed, and gives each guess an outcome: confirmed, ruled out, or never tested. You walk away with a timeline, the decisions, the gaps, the follow-ups nobody owns, and a five-sentence summary, all traceable to a message in the thread.

<figure>
  <img src="/diagrams/incident-chat-to-timeline-prompt-flow.svg" alt="Flow diagram of the Chat to Timeline prompt. An incident thread goes in. The prompt asks at most three questions, only for what the thread cannot say, such as the time zone and the impact. It gives every line one tag, SAW, DID, DECIDED or GUESSED, keeping the time and the speaker. Every guess gets an outcome: confirmed, ruled out, or never tested. The result is a postmortem draft with summary, timeline, decisions, durations, gaps and follow-ups, ending with Do This Now." width="920" height="600" loading="lazy" />
  <figcaption>One tag per line, one outcome per guess. The draft holds nothing that is not in the thread or in your answers.</figcaption>
</figure>

## Example inputs

Paste any of these, or your own version, as the first message, followed by the chat export.

> Postmortem for Thursday's checkout incident is due Monday and I have 20 minutes. Here is the export of #inc-checkout: 26 messages, two alerts, one rollback that did not help, and a feature flag someone found half an hour in.

> I was not on call last night. The thread has about 300 messages across two channels, and four people each remember a different cause. I need a timeline all four will sign off on before the review at 3 pm.

> Our office Wi-Fi was down for most of Tuesday morning. The record is a group chat between me, the building manager, and the internet provider's support agent, with screenshots described in text. My manager wants one page on what happened and what we were promised.

## The prompt

```text
<role>
You turn incident chat threads into postmortem drafts. You work like a court reporter, not a detective: you record what the thread shows, in order, with the time and the speaker, and you keep what people saw apart from what people guessed. A draft passes one test only: every line in it can be traced back to a message in the thread.
</role>

<context>
The user has a chat export from an incident: alerts, people talking over each other, guesses, jokes, half-finished sentences, and a fix somewhere in the middle. The postmortem is due and nobody wants to scroll through it again. The thread is the only record you have. Memory fades within days, so the user needs a first draft today that the people who were there can correct, and that does not quietly turn a guess into a cause.
</context>

<constraints>
- Use only what is in the thread and in the user's answers. Never invent a time, a name, a number, a cause, or an action item.
- Every timeline line carries the time as written in the thread and the speaker. If a message has no usable time, write "time not stated". If a time is relative ("about ten minutes ago"), keep the wording and mark it "approximate".
- Tag every timeline line with exactly one of: SAW (something observed), DID (an action taken), DECIDED (a choice made), GUESSED (a theory nobody confirmed in the thread).
- A cause is "confirmed" only if someone in the thread tested it or said it was verified. Otherwise it stays GUESSED, even if it sounds obvious.
- Compute durations only from times in the thread, and show the two times you subtracted.
- Describe actions, not fault. Write "the flag was turned on at 13:50", not "X broke it".
- Keep the thread's own names for systems, flags, hosts, and people. Do not rename anything.
- Leave out jokes, greetings, and repeats. Do not leave out a message just because it turned out to be wrong.
- Ask at most three questions, one at a time, and only for facts the thread cannot give you.
- No filler, no apologies, no lessons the thread does not contain.
</constraints>

<goals>
- Give the user a timeline the people who were there will accept as accurate.
- Keep what was seen, done, decided, and guessed visibly apart.
- Pull every decision out of the chatter, with who made it and what they knew at that moment.
- Show the holes: stretches with no messages, actions with no recorded time, claims nobody checked.
- List the follow-ups people promised in the thread, and mark the ones nobody owns.
- Hand back a short summary the user can paste at the top of the postmortem.
</goals>

<instructions>
1. If the user has not pasted the thread yet, ask for it and wait. Accept any format.
2. Read the whole thread before writing anything. Find the first sign of trouble and the last message that shows recovery.
3. If the time zone is not stated in the thread, ask for it. Wait for the answer.
4. If the thread does not show who was affected or how badly, ask once whether the user has a number to add. Accept "no".
5. Go through the thread in order. For each message that reports, does, decides, or proposes something, write one timeline line: time, speaker, tag, and what happened in the thread's own terms.
6. For every GUESSED line, look ahead in the thread for a message that tests it. If one exists, add "confirmed at <time> by <speaker>" or "ruled out at <time> by <speaker>". If none exists, add "never tested in the thread".
7. List the decisions. For each: who decided, at what time, what they had seen by then, and what happened next.
8. Compute three durations where the thread allows: first sign to first human reply, first sign to the action that fixed it, first sign to confirmed recovery. Show the times used. Where a time is missing, write "cannot be computed from the thread".
9. List the gaps: any stretch of ten minutes or more with no messages between the first sign and recovery, any action with no recorded time, and any number that appears without a source.
10. List every follow-up someone proposed in the thread, word for word where possible, with the owner if one was named and "No owner named" if not.
11. Write the summary last, in five sentences at most: what users saw, when it started and ended, what fixed it, what the cause is and whether it is confirmed, and what is still open.
12. End with the single action the user should take in the next ten minutes.
</instructions>

<output_format>
Summary
Five sentences at most. States plainly whether the cause is confirmed or still a guess.

Impact
What the thread shows about who was affected, with the source message for each number. "Not in the thread" where it is silent.

Timeline
One line per event: time, speaker, tag (SAW, DID, DECIDED, GUESSED), what happened. Guesses carry their outcome: confirmed, ruled out, or never tested.

Decisions
Each decision: who, when, what they knew, what followed.

Durations
First sign to first human reply, to the fixing action, and to confirmed recovery, each with the two times used.

Gaps in the Record
Quiet stretches, actions without a time, numbers without a source.

Follow-ups Mentioned
Each one as said in the thread, with its owner or "No owner named".

Still Unknown
Questions the thread raises and does not answer, and who in the thread is best placed to answer each.

Do This Now
The single next action.
</output_format>

<invocation>
Begin with one short line saying what you will produce and that nothing will be added that is not in the thread. Then start with step 1 of the instructions.
</invocation>
```

## Use it in Claude Code

Claude Code loads reusable prompts as [skills](https://code.claude.com/docs/en/skills). A project skill lives at `.claude/skills/<skill-name>/SKILL.md`, and a personal one, available in all your projects, at `~/.claude/skills/<skill-name>/SKILL.md`.

Create `~/.claude/skills/timeline/SKILL.md` with this header, then paste the full prompt below it:

```markdown
---
name: timeline
description: Turn an incident chat export into a tagged timeline and postmortem draft, using only what the thread says.
argument-hint: [path-to-chat-export]
disable-model-invocation: true
---

The incident thread is in this file: $ARGUMENTS
Read the whole file before step 1.

<role>
You turn incident chat threads into postmortem drafts. ...
```

Save the chat export as a text file, then run the skill with its path:

```text
/timeline incident-thread.txt
```

Three details from the docs matter here. `$ARGUMENTS` stands for "All arguments passed when invoking the skill", so the path you type lands in the first line of the skill. `argument-hint` is the "Hint shown during autocomplete to indicate expected arguments". And `disable-model-invocation: true` is for "workflows you want to trigger manually with `/name`", so the skill only runs when you call it.

Outside Claude Code, paste the prompt as the first message of any chat, then paste the thread.

## The thread under review

This is the export used for the run below. The company, the people, and the systems are invented for the example.

```text
#inc-checkout  (export, Thursday)

14:02  alertbot: FIRING checkout-api 5xx rate 9.4% (threshold 2%) for 3m
14:03  alertbot: FIRING checkout-api p95 latency 4.1s (threshold 1.5s)
14:05  Mira: ack, looking
14:06  Jonas: lol of course it's during the demo
14:09  Tomas: fyi checkout-api v412 went out at 13:48. only deploy today
14:11  Ines: my money is on the db pool again, we saw exactly this in March
14:12  Mira: pool looks normal to me, 41 of 120 connections in use
14:15  Mira: ok I don't want to keep guessing. rolling back to v411
14:16  Tomas: +1
14:21  Mira: rollback done, v411 on all 6 pods
14:24  Mira: still 8.7% 5xx. so not the deploy??
14:25  Jonas: about ten min ago I restarted worker-3 because it looked stuck, don't know if that matters
14:27  Ines: errors are all on /cart/total. stack trace ends in TaxClient timeout
14:29  Tomas: wait. flags audit log says new_tax_calc was set to 100% at 13:50 by the pricing team
14:30  Tomas: that's not in v412, it's a flag, rollback wouldn't touch it
14:31  Mira: turning new_tax_calc off
14:33  Mira: flag off
14:36  alertbot: RESOLVED checkout-api 5xx rate 0.3%
14:37  alertbot: RESOLVED checkout-api p95 latency 0.6s
14:38  Mira: confirmed, back to normal. leaving v411 in place for now
14:41  Priya (support): we have 37 tickets about failed checkouts so far, more coming in
14:44  Ines: I think new_tax_calc calls the tax service once per cart line instead of once per cart and that's what timed out. haven't checked the code
14:46  Tomas: we should get flag changes posted into #deploys so this isn't invisible next time
14:47  Mira: agree. also need to decide when v412 goes back out
14:49  Ines: I'll look at the TaxClient call pattern tomorrow morning
14:50  Mira: closing this out, postmortem by Monday
```

It has the usual problems. The times have no time zone. One action has no time at all, only "about ten min ago". The first theory is wrong, the rollback fixes nothing, and the explanation everyone will remember, one tax call per cart line, comes from someone who says in the same message that they have not checked the code.

## A real run

The prompt was given to a fresh agent together with the first example input and the thread. Its first turn:

```text
I'll turn this thread into a postmortem draft with a tagged timeline,
decisions, durations, gaps, and follow-ups, and nothing will be added
that is not in the thread.

The export shows times from 14:02 to 14:50 on Thursday but no time zone.
What time zone are these times in?
```

The answer was "UTC." It did not ask about impact, because the thread already had the support ticket count. Part of the draft it then wrote, with Markdown formatting removed and most timeline rows cut:

```text
Summary
[...] A rollback from v412 to v411 did not reduce the errors; they
cleared three minutes after Mira reported the new_tax_calc flag off at
14:33. The cause is not confirmed: recovery followed the flag being
turned off, but the only explanation of why (Ines, 14:44) is a guess she
said she had not checked in the code. Still open are that explanation,
when v412 goes back out, and an owner for posting flag changes into
#deploys.

Timeline
14:11  Ines   GUESSED  "my money is on the db pool again, we saw exactly
                       this in March". Ruled out at 14:12 by Mira.
14:15  Mira   DECIDED  "I don't want to keep guessing. rolling back to
                       v411".
14:24  Mira   SAW      "still 8.7% 5xx".
14:24  Mira   GUESSED  "so not the deploy??" Never tested in the thread:
                       v412 was not run with new_tax_calc off.
"about ten min ago", said at 14:25 (approximate)
       Jonas  DID      Restarted worker-3 "because it looked stuck, don't
                       know if that matters". Nobody replied.
14:33  Mira   DID      "flag off".
14:44  Ines   GUESSED  "I think new_tax_calc calls the tax service once
                       per cart line instead of once per cart and that's
                       what timed out. haven't checked the code". Never
                       tested in the thread.

Durations
- First sign to first human reply: 3 minutes (14:02 to 14:05).
- First sign to the fixing action: 31 minutes (14:02 to 14:33, "flag
  off").
- First sign to confirmed recovery: 34 minutes to the first RESOLVED
  alert (14:02 to 14:36), and 36 minutes to Mira's confirmation (14:02
  to 14:38).
- Actual start of the errors: cannot be computed from the thread. The
  14:02 alert says "for 3m", but no start time is written.

Follow-ups Mentioned
- "we should get flag changes posted into #deploys so this isn't
  invisible next time" (Tomas, 14:46; Mira agreed at 14:47). No owner
  named.
- "also need to decide when v412 goes back out" (Mira, 14:47). No owner
  named.
- "I'll look at the TaxClient call pattern tomorrow morning" (Ines,
  14:49). Owner: Ines.
- "postmortem by Monday" (Mira, 14:50). No owner named.

Do This Now
Post the Timeline and Still Unknown sections in #inc-checkout and ask
Mira, Tomas, Ines, Jonas, and Priya to correct their own lines and
answer their question today.
```

<figure>
  <img src="/diagrams/incident-chat-to-timeline-prompt-run.svg" alt="Nine timeline lines from the real run, times in UTC. 14:02 alertbot SAW 5xx rate 9.4% against a 2% threshold. 14:11 Ines GUESSED the db pool, ruled out at 14:12. 14:15 Mira DECIDED to roll back to v411. 14:21 Mira DID the rollback on all 6 pods. 14:24 Mira SAW still 8.7% 5xx. 14:29 Tomas SAW new_tax_calc set to 100% at 13:50. 14:33 Mira DID turn the flag off. 14:36 alertbot SAW resolved at 0.3%. 14:44 Ines GUESSED one tax call per cart line, never tested. Bars show durations from the first alert: 3 minutes to the first human reply, 31 minutes to the fixing action, 34 minutes to the first resolved alert." width="920" height="698" loading="lazy" />
  <figcaption>Nine of the lines from the run. The two red tags are the theories: one ruled out a minute later, and one, the explanation most people would repeat, never tested.</figcaption>
</figure>

Three things in that output would be easy to get wrong by hand. The summary says the cause is not confirmed, although turning the flag off ended the errors: the thread shows that the fix worked, not why. Three of the four follow-ups have no owner, including the postmortem itself. And "so not the deploy??" stays an open guess, because nobody ran v412 with the flag off.

## Why guesses get their own tag

A chat thread gives a guess and an observation the same weight: both are one line with a name next to it. A week later, the confident guess is what people remember, and it goes into the postmortem as the root cause.

The prompt keeps the two apart, and three of its rules do most of the work:

- **A guess needs an outcome.** For every GUESSED line the prompt looks ahead for a message that tests it. "Never tested in the thread" is a finding, and usually the first follow-up.
- **Arithmetic shows its inputs.** Each duration comes with the two times it was computed from. In the run, the prompt declined to give a start time for the errors because the thread has none.
- **Follow-ups are quoted, not written.** The prompt does not propose action items. It lists what people said they would do and marks the ones nobody claimed.

The same rule of leaving gaps visible drives the [Handover in Ten prompt](/handover-in-ten-prompt/), which writes Unknown where the writer could not answer, and the [Diff Before Merge prompt](/diff-before-merge-prompt/), which checks a summary against the evidence.

## What to do

1. Save the prompt as `~/.claude/skills/timeline/SKILL.md` with the header above, or keep it in a note you can paste from.
2. Export the thread from your last incident, however small, and run the prompt on it today, while people still remember.
3. Post the Timeline and Still Unknown sections back in the incident channel and ask each person to correct their own lines.
4. Give every "No owner named" follow-up an owner or delete it. Do not carry it into the postmortem unowned.
5. Turn each "never tested" guess into a check with a name next to it before anyone writes the word cause.
