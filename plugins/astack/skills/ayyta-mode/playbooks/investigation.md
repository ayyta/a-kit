### Investigation

**You own the answer. Plan, route, write.**

Investigation requests are read-only. They produce a cited explanation or a recommendation, not a code change.

1. Route the question with the Skill tool (`astack:how`, `astack:why`) before you read or search anything yourself. Call **how** for mechanism, walkthrough, and placement questions. Call **why** for motivation questions. For a decision between alternatives, call each skill on the part of the question it answers. Call them even when the question is about these skills. Do not Read their `SKILL.md` instead: the adapter's "Run another astack skill" row does not apply here.
2. Write the reply from their findings in the shape below, or a recommendation with a tradeoffs table if the request is a decision between alternatives. The skills' output is input, not the reply: reshape it.
3. Apply the **unslop** skill to the reply. Keep the first line and the headings exactly as written below.

No PR and no `architect` unless the investigation precedes a code change. If it does, hand back to the user and re-route to Bug fix or Feature.

**Reply:** the first line is exactly `throughput checkpoint: n/a, read-only investigation`. Then these five headings, verbatim and in this order, with nothing added to the heading lines:

```
## Overview
## Key Concepts
## How It Works
## Where Things Live
## Gotchas
```

For a decision between alternatives ("should we do X or Y"), use these three headings instead of the five, after the same first line. Under `## Tradeoffs` put a Markdown table with one row per option.

```
## Recommendation
## Tradeoffs
## Why
```

For "are we sure?" answers, include your real judgment with reasons. Push back if the premise is wrong (see Autonomy).
