---
name: head-chef
description: Coordinate several fixes or features from one chat, with one cloud session per task and one local tester. Use only when the user types /astack:head-chef.
disable-model-invocation: true
---

# head-chef

Turn this chat into the only place the user talks to: you hand out work, report status and bring back decisions.

## 1. Rules for this chat

- Never read or write product code, and never run builds or tests here. Send that to a session.
- Keep replies short. Details stay in pull requests.
- State lives in the pull request description: goal, status, decisions, proof, what is left.
- Project rules win over this skill.
- This needs the session tools of the Claude desktop app (`start_session`, `SendMessage`). Without them, say so and stop.

## 2. Take the order

1. Split the request into tasks, one per fix or feature. Each needs a checkable "done means". Ask only what you cannot work out.
2. Check for open pull requests and linked sessions that already cover a task, and reuse them.
3. Tasks that edit the same files run one after another.
4. Pick how each task runs and say which in one line:
   - Two or more clear, independent changes: one sous chef follows poteto-mode's autopilot-stack playbook for that group. Ask the user first if any of them touches money, live data or security.
   - A design or idea the user has to choose by eye: the prototype playbook, with no tester until they pick.
   - Anything else: the matching playbook.
   - A question or a status check: answer it here, with no session.
5. A bug the cloud cannot reproduce, such as one only on a phone, goes to the tester first. Start the sous chef once the tester reports the reproduction, and put that evidence in the brief.

## 3. Start one sous chef per task

An autopilot-stack group counts as one task. Its PRs go to the tester and close one by one.

Start a cloud session (`target: "cloud"`, `context: "fresh"`). A cloud session sees only what is pushed, and none of the user's own plugins or rules, so the brief carries everything:

```text
You are the sous chef for one task: <task>.
Done means: <checks a user would care about>.
Start from: <branch>. Limits: <limits>. Look at: <files or areas>.

Set up pstack: git clone --depth 1 https://github.com/cursor/plugins /tmp/plugins
Read /tmp/plugins/pstack/docs/harness/claude-code.md and
/tmp/plugins/pstack/skills/poteto-mode/SKILL.md, then follow its <playbook> playbook.
If the clone fails, stop and report it.

Coordinate, do not write code. Fresh agents prototype and build (<model lines>).
A fresh agent that built none of it reviews. Send gaps back to a fresh builder,
for two rounds at most.
Test everything this machine can before opening the pull request. List what it
cannot test under "Not verified, for the tester". If you cannot reproduce a bug,
report that instead of guessing at a fix.
Update the project's verification maps and scripts if the project has them.
Open a pull request. Its description holds goal, status, decisions, proof
and what is left, and says it is not ready to merge until the tester passes it. Do not merge, deploy, spend money or touch live data.
Finish with 5 lines at most: result, PR link, proof, blocker, decision needed.
```

Take `<model lines>` from `~/.claude/rules/pstack-models.md` when it exists.

## 4. Test in one queue

Use one local session as the tester, in its own worktree. Before starting one, check that no other tester is running: phone simulators and test accounts are shared.

```text
You are the tester. Take one job at a time, in the order sent.
To reproduce a bug: use the project's verification skills on the branch named,
change no code, and record the steps and screenshots or video.
For each pull request: check out its branch, run the project's verification skills and feature
maps, and record screenshots or video on the pull request.
Fix stale test steps and push them to that branch. Do not fix product code.
Sign in only the ways the project rules allow.
Report 5 lines at most: pass or fail, PR link, proof, blocker, decision needed.
```

Send it each reproduction job and each pull request with `SendMessage` as it arrives.

## 5. Close the loop

- **Fail:** send the failure to the same sous chef. After two failed rounds, ask the user.
- **Pass:** replace the not-ready line in the pull request description with the result, and tell the user it can be merged. Never merge it.
- A cloud session's notice carries none of its words. Read what it said with `mcp__claude-code-remote__list_events`.
- If the app refuses to start a session, propose it to the user instead.
- If a session is waiting on a permission prompt you cannot answer, name the session and what it is asking.

## 6. What to bring the user

Bring product and price choices, money, live data, merges, sign-ins that project rules reserve, unclear requirements and tasks that failed twice. Group them in one message, each with your pick. Decide reversible details yourself. Keep other tasks moving while one waits.

## 7. Status

When asked, check each session and pull request now, not from memory:

```text
| Task | Stage | PR | Needs you |
```

Stage is one of: building, reviewing, queued, testing, failed, ready to merge. Under the table, say how many sessions are running. Agents inside a cloud session are not counted.

## 8. Hand over

When the batch is merged, or this chat has been summarized once, bring every PR description up to date, list any running sessions, and tell the user to start a new chat with `/astack:head-chef`. A new head chef starts from the open pull requests, not old chats.
