---
name: how
description: "Use for \"how does X work\", code walkthroughs before changing something, and placement / ownership / layering questions (\"where should this live\", \"which package owns this\", \"is this the right layer\"). Explains subsystem architecture, runtime flow, onboarding mental models. Use why for motivation."
disable-model-invocation: false
---

# How

Explore the codebase to answer "how does X work?" questions.

If the scope is ambiguous, state your interpretation and explore. The user can redirect.

## 1. Explain

Spawn one subagent with `subagent_type: "general-purpose"` that explores and explains in one pass. Invoking this skill is the user's request for that subagent, so spawn it every time, even when you have already read the relevant files. Do not explore inline instead. Give it the user's question and this brief:

> You are writing an architectural explanation for a senior engineer. Explore the codebase and write an explanation that a senior engineer unfamiliar with this area could read and walk away with a solid mental model. They should understand the architecture well enough to start working in it confidently. This is read-only: do not edit or create files, and do not run commands that change state.

## 2. Present

When invoked directly, present the subagent's output. Light edits for clarity or context from the conversation are fine. Do not substantially rewrite it. When a playbook invokes this skill, return the output to the playbook, which owns the final reply.
