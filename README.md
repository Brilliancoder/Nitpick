<p align="center">
  <img src="docs/logo.jpg" alt="Nitpick" width="120">
</p>

# Nitpick

<p align="center">
  <a href="https://github.com/fiyinekisola/Nitpick/actions/workflows/ci.yml"><img src="https://github.com/fiyinekisola/Nitpick/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/nitpick-cli"><img src="https://img.shields.io/npm/v/nitpick-cli?color=blue" alt="npm version"></a>
  <a href="https://github.com/marketplace/actions/nitpick-reviewer"><img src="https://img.shields.io/badge/Marketplace-Nitpick%20Reviewer-blueviolet" alt="GitHub Marketplace"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/fiyinekisola/Nitpick" alt="License"></a>
  <a href="CONTRIBUTING.md#signing-the-cla"><img src="https://img.shields.io/badge/CLA-signed-success" alt="CLA"></a>
</p>


A free, open-source AI code reviewer for pull requests. It looks for real bugs and security problems and ignores style, so there are no nitpicks about naming or formatting.

Nitpick works two ways:

- **GitHub Action:** reviews every pull request, posts one comment, fails the check if it finds something real, and approves when the coast is clear.
- **CLI:** review your changes locally before you push.

## GitHub Action

Add `.github/workflows/nitpick.yml`:

```yaml
name: Nitpick
on:
  pull_request:
    types: [opened, synchronize, reopened]

permissions:
  contents: read
  pull-requests: write

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: fiyinekisola/nitpick@v0.1.2
        with:
          ai-api-key: ${{ secrets.GEMINI_API_KEY }}
```

Nitpick needs an AI provider key. The default provider is Gemini, whose free tier is enough for most repositories: create a key at aistudio.google.com/apikey and save it as a repository secret.

### Posting as your own bot

By default the review is posted with the workflow's `GITHUB_TOKEN`. Two consequences:

1. GitHub does not let `GITHUB_TOKEN` approve pull requests, so the approval step is skipped with a warning.
2. On pull requests opened from forks, `GITHUB_TOKEN` is read-only, so commenting fails.

Both are solved by a GitHub App. Create one with **Pull requests: Read & write** and **Contents: Read-only**, install it on the repository, then add the App ID and private key as secrets:

```yaml
      - uses: fiyinekisola/nitpick@v0.1.2
        with:
          app-id: ${{ secrets.NITPICK_APP_ID }}
          private-key: ${{ secrets.NITPICK_PRIVATE_KEY }}
          ai-api-key: ${{ secrets.GEMINI_API_KEY }}
```

The private key must be the whole `.pem` file, including the `-----BEGIN RSA PRIVATE KEY-----` and `-----END RSA PRIVATE KEY-----` lines. The App's client secret is a different value and will not work.

### What it does

- Posts one comment per pull request listing each issue with a suggested fix, and updates it on every push instead of adding another.
- Fails the check when it finds anything, medium severity included.
- Approves when it finds nothing, and dismisses its own earlier approval if a later commit introduces a problem.
- Fails closed: an unparseable model reply, a dropped finding, or a diff over 60,000 characters never counts as an approval.
- Treats the diff as untrusted data. Text inside a pull request that tries to instruct the model is reported as a high severity finding.

The approval is advisory. Nothing stops a human from merging, and Nitpick does not gate your merges.

### Inputs

| Input | Default | Description |
| --- | --- | --- |
| `github-token` | `${{ github.token }}` | Token used to read the pull request. |
| `ai-api-key` | none, required | API key for the AI provider. |
| `ai-base-url` | `https://generativelanguage.googleapis.com/v1beta/openai` | Any OpenAI-compatible endpoint. |
| `model` | `gemini-3.5-flash-lite` | Model name for the provider. |
| `app-id` / `private-key` | none | Optional GitHub App credentials, so reviews post as your bot and fork pull requests work. |

### Other providers

| Provider | `ai-base-url` | Example `model` |
| --- | --- | --- |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-3.5-flash-lite` |
| Groq | `https://api.groq.com/openai/v1` | any Groq model id |
| OpenRouter | `https://openrouter.ai/api/v1` | any OpenRouter model id |
| Ollama (local) | `http://localhost:11434/v1` | any pulled model |

Set `model` to something the provider actually serves. If the model is missing, Nitpick reports the provider's own error message.

## CLI

```bash
export AI_API_KEY=<your provider key>        # GEMINI_API_KEY also works
npx nitpick-cli                 # review uncommitted changes
npx nitpick-cli --base main     # review this branch against main
```

Alternative: `npm install -g nitpick-cli` for a global install: after command is just `nitpick`

Optional: `AI_BASE_URL` and `NITPICK_MODEL` for a different provider, or `--model <name>`.

The CLI exits 1 when it finds an issue, 2 when it cannot complete a review, and 0 when the diff is clean, so it drops into a pre-push hook.

## Limits

- Diffs are truncated at 60,000 characters, and a truncated diff is never approved.
- The model call times out after 120 seconds.
- Models make mistakes. Nitpick is a helper, not a replacement for human review.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: contributions need a signed CLA, and CI fails if `dist/` does not match `src/`.

## Development

```bash
npm install
npm run typecheck
npm run build   # bundles to dist/, which must be committed for the Action to run
```

## License

MIT
