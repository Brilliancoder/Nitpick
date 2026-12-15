# Contributing to Nitpick

Thanks for wanting to help. Nitpick is a small project, so a short issue first saves everyone time.

## Before you start

Open an issue describing what you plan to change, or comment on an existing one, and wait to be assigned. That avoids two people building the same thing.

## What gets merged

Nitpick's whole point is catching real problems and ignoring taste. Hold the code to the same standard:

1. Report bugs, logic errors, security issues and data loss. Not naming, formatting or personal preference.
2. Keep pull requests focused. One change per PR is much easier to review than five.
3. Add a test when you fix a bug in the CLI or the parsing logic, so it stays fixed.
4. Run `npm run typecheck` and `npm run build` before pushing, and commit the rebuilt `dist/`. CI fails if `dist/` does not match `src/`.

## AI assistance

If a substantial part of your change was produced with an AI tool, say so in the pull request description and name the tool. You are still responsible for the code you submit, so read it before you push it.

## Signing the CLA

Every contribution needs a signed Contributor License Agreement before it can be merged. The CLA lets the project stay MIT-licensed now and able to change licence later without hunting down every contributor.

The CLA Assistant bot comments on your first pull request. Reply in a new comment with exactly:

```
I have read the CLA Document and I hereby sign the CLA
```

The check turns green within a minute, and one signature covers every pull request you open afterwards. If it does not update, comment `recheck`. The full text is in [CLA.md](CLA.md).

## Checks that must pass

1. `Typecheck, build, dist in sync` from CI
2. `CLA Assistant` once you have signed

Neither is optional, and a red check means the PR cannot merge.
