# a-kit

Read `README.md` → "Rules for this repo" before changing anything under `plugins/`.

## Before opening or pushing a PR

1. Bump `version` in `plugins/<name>/.claude-plugin/plugin.json` for every plugin the PR changes: patch for fixes and wording, minor for new skills or agents, major for removals or renames.
2. Bump from the version on `origin/main`, not your local checkout. Run `git fetch origin main` first.
3. Run `node scripts/check-plugin-versions.mjs` and make it pass.

One bump per PR is enough. Later commits on the same PR don't need another.

A hook in `.claude/settings.json` runs the check before `gh pr create` and `git push` and blocks them when it fails.
