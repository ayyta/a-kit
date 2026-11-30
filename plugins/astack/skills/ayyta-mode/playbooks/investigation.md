### Investigation

**You own the answer. Plan, route, write.**

Investigation requests are read-only. They produce a cited explanation or a recommendation, not a code change.

Read-only holds even when the request also says "fix it", "add it", or "change it". Answer the question, then stop: name the change that looks needed and offer to switch to Bug fix or Feature. Do not read those playbooks, create files, or start the change until the user says to.

1. Route the question with the Skill tool before you read or search any code yourself. Invoke **how** for mechanism, walkthrough, and placement questions. Invoke **why** for motivation questions. For a decision between alternatives, invoke both: **how** on how each option works, **why** on why the current one was chosen. Invoke them even when you think you already know the answer, and even when the question is about these skills or this playbook.
2. Write the reply from their findings in the shape below.
3. Apply the **unslop** skill to the reply.

No PR and no `architect`.

**Reply.** The first line is always `throughput checkpoint: n/a, read-only investigation`. Then, for a how or why question, exactly these headings in this order:

```
## Overview
## Key Concepts
## How It Works
## Where Things Live
## Gotchas
```

For a decision between alternatives, write instead `## Recommendation` (your pick, in one or two sentences), then `## Tradeoffs` (a Markdown table with one row per option), then `## Why`. For "are we sure?" answers, include your real judgment with reasons. Push back if the premise is wrong (see Autonomy).
