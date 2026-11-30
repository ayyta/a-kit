### Investigation

**You own the answer. Plan, route, write.**

Investigation requests are read-only. They produce a cited explanation or a recommendation, not a code change.

1. Route the question. Run the **how** skill for mechanism, walkthrough, and placement questions. Run the **why** skill for motivation questions. For a decision between alternatives, run each skill on the part of the question it answers.
2. Throughput checkpoint stays one line: `throughput checkpoint: n/a, read-only investigation`.
3. Write the output from their findings (Overview / Key Concepts / How It Works / Where Things Live / Gotchas), or a recommendation with a tradeoffs table if the request is a decision between alternatives.
4. Apply the **unslop** skill to the reply.

No PR and no `architect` unless the investigation precedes a code change. If it does, hand back to the user and re-route to Bug fix or Feature.

**Reply:** the investigation output. For "are we sure?" answers, include your real judgment with reasons. Push back if the premise is wrong (see Autonomy).
