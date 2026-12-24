# My replacements for pstack references

These apply when following a pstack skill. They override pstack's skill text and its Claude Code adapter.

## Skills

| When pstack says | Use instead |
| --- | --- |
| `create-skill` (Cursor built-in) | the `astack:create-skill` skill |
| `deslop` from `cursor-team-kit` | the `astack:deslop` skill |
| `control-cli` or `control-ui` from `cursor-team-kit` | the project's `verify-<app>` skill if it has one, else the `run` skill |

## Models

Role lines are in `pstack-models.md`. Any other pstack subagent runs with `model: "sonnet"` and `effort: "high"`, even where a skill names a different default.
