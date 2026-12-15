# Nitpick — Project Handoff & Blueprint

## Project Summary
- **Name:** `nitpick` (GitHub App: `Nitpick-Bot`)
- **Goal:** 100% free, open-source AI code & PR reviewer that works both as a **local CLI** (`npx nitpick`) and a **GitHub Action**, catching real bugs and security issues with zero style nitpicks.
- **Tech Stack:** TypeScript, Node 20, `@vercel/ncc`, `@actions/core`, `@actions/github`, `@octokit/auth-app`, `openai` SDK.
- **Free AI Providers:** Defaults to GitHub Models (`https://azure.com` with `GITHUB_TOKEN`), also supports Gemini, Groq, OpenRouter, or local Ollama via `AI_BASE_URL` and `AI_API_KEY`.

## Completed Steps
1. Created GitHub App (`Nitpick-Bot`) with `Pull requests: Read & write`, `Commits: Read and write` and `Contents: Read-only`.
2. Generated App ID and `.pem` private key (keep private key out of git!).
3. Created `nitpick` repository on GitHub (MIT License), yet to do the README.md.

## Next Steps (When Opening a New Chat)
Paste this prompt into a fresh chat on your personal laptop:
> "I'm building Nitpick, a free TypeScript CLI + GitHub Action AI PR reviewer backed by my GitHub App. I already have my App ID, private key, and repo set up. Give me the final `package.json`, `action.yml`, `src/index.ts`, and `.github/workflows/nitpick.yml` so I can test it on a live PR."
