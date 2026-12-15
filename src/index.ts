import * as core from "@actions/core";
import * as github from "@actions/github";
import { createAppAuth } from "@octokit/auth-app";
import OpenAI from "openai";
import { execSync } from "node:child_process";

const MAX_DIFF_CHARS = 60_000;
const DEFAULT_BASE_URL = "https://models.github.ai/inference";
const DEFAULT_MODEL = "openai/gpt-4.1";
const COMMENT_MARKER = "<!-- nitpick-review -->";
const APPROVAL_MARKER = "<!-- nitpick-approval -->";

type Severity = "critical" | "high" | "medium";
interface Finding {
  file: string;
  line: number;
  severity: Severity;
  title: string;
  explanation: string;
  suggestion?: string;
}
interface ReviewResult {
  summary: string;
  findings: Finding[];
}

const SYSTEM_PROMPT = `You are Nitpick, a senior engineer reviewing a code diff.
Report ONLY real problems: bugs, logic errors, security vulnerabilities, data loss,
race conditions, unhandled errors that will crash, and leaked secrets.
NEVER comment on style, naming, formatting, missing docs, or personal preference.
Only flag lines that were added or changed in the diff. Do not invent issues; if the
diff looks fine, return no findings.

Respond with JSON only, in this exact shape:
{"summary": "one or two sentences", "findings": [
  {"file": "path/from/diff", "line": <line number in the NEW file>,
   "severity": "critical" | "high" | "medium",
   "title": "short title", "explanation": "why it is a problem",
   "suggestion": "how to fix it (optional)"}
]}`;

function parseResult(raw: string): ReviewResult {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  let data: any;
  try {
    data = JSON.parse(cleaned);
  } catch {
    return { summary: "Nitpick could not parse the model's response.", findings: [] };
  }
  const findings: Finding[] = (Array.isArray(data.findings) ? data.findings : []).filter(
    (f: any) =>
      f &&
      typeof f.file === "string" &&
      Number.isInteger(f.line) &&
      f.line > 0 &&
      ["critical", "high", "medium"].includes(f.severity) &&
      typeof f.title === "string" &&
      typeof f.explanation === "string"
  );
  return { summary: String(data.summary ?? ""), findings };
}

async function reviewDiff(
  diff: string,
  baseURL: string,
  apiKey: string,
  model: string
): Promise<ReviewResult> {
  const client = new OpenAI({ baseURL, apiKey });
  const truncated =
    diff.length > MAX_DIFF_CHARS
      ? diff.slice(0, MAX_DIFF_CHARS) + "\n\n[diff truncated]"
      : diff;
  const res = await client.chat.completions.create({
    model,
    temperature: 0.1,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `Review this diff:\n\n${truncated}` },
    ],
  });
  return parseResult(res.choices[0]?.message?.content ?? "{}");
}

function formatFinding(f: Finding): string {
  const icon = f.severity === "critical" ? "🔴" : f.severity === "high" ? "🟠" : "🟡";
  let body = `${icon} **${f.title}** (${f.severity})\n\n${f.explanation}`;
  if (f.suggestion) body += `\n\n**Suggested fix:** ${f.suggestion}`;
  return body;
}

function buildComment(result: ReviewResult): string {
  if (result.findings.length === 0) {
    return `${COMMENT_MARKER}\n### ✅ Nitpick review\n\nNo real issues found. ${result.summary}`;
  }
  const order: Severity[] = ["critical", "high", "medium"];
  const sorted = [...result.findings].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity)
  );
  const list = sorted
    .map((f) => `#### \`${f.file}:${f.line}\`\n\n${formatFinding(f)}`)
    .join("\n\n---\n\n");
  return (
    `${COMMENT_MARKER}\n### 🔍 Nitpick review\n\n${result.summary}\n\n` +
    `**${result.findings.length} issue(s) found.**\n\n${list}`
  );
}

// ---------- GitHub Action mode ----------

async function getToken(
  token: string,
  appId: string,
  privateKey: string,
  owner: string,
  repo: string
): Promise<string> {
  if (!appId || !privateKey) return token;
  const auth = createAppAuth({ appId, privateKey });
  const appAuth = await auth({ type: "app" });
  const { data: installation } = await github
    .getOctokit(appAuth.token)
    .rest.apps.getRepoInstallation({ owner, repo });
  const inst = await auth({ type: "installation", installationId: installation.id });
  return inst.token;
}

async function runAction() {
  const githubToken = core.getInput("github-token");
  const appId = core.getInput("app-id");
  const privateKey = core.getInput("private-key");
  const baseURL = core.getInput("ai-base-url") || DEFAULT_BASE_URL;
  const apiKey = core.getInput("ai-api-key") || githubToken;
  const model = core.getInput("model") || DEFAULT_MODEL;

  const pr = github.context.payload.pull_request;
  if (!pr) {
    core.setFailed("Nitpick only runs on pull_request events.");
    return;
  }
  const { owner, repo } = github.context.repo;

  const postToken = await getToken(githubToken, appId, privateKey, owner, repo);
  const octokit = github.getOctokit(postToken);

  const { data } = await octokit.rest.pulls.get({
    owner,
    repo,
    pull_number: pr.number,
    mediaType: { format: "diff" },
  });
  const diff = data as unknown as string;
  if (!diff.trim()) {
    core.info("Empty diff, nothing to review.");
    return;
  }

  const result = await reviewDiff(diff, baseURL, apiKey, model);
  core.info(`Nitpick found ${result.findings.length} issue(s).`);

  const body = buildComment(result);

  // Create or update the single Nitpick comment.
  const comments = await octokit.paginate(octokit.rest.issues.listComments, {
    owner,
    repo,
    issue_number: pr.number,
    per_page: 100,
  });
  const existing = comments.find((c) => c.body?.includes(COMMENT_MARKER));
  if (existing) {
    await octokit.rest.issues.updateComment({
      owner,
      repo,
      comment_id: existing.id,
      body,
    });
  } else if (result.findings.length > 0) {
    await octokit.rest.issues.createComment({
      owner,
      repo,
      issue_number: pr.number,
      body,
    });
  }

  // Our earlier approvals on this PR.
  const reviews = await octokit.paginate(octokit.rest.pulls.listReviews, {
    owner,
    repo,
    pull_number: pr.number,
    per_page: 100,
  });
  const ourApprovals = reviews.filter(
    (r) => r.state === "APPROVED" && r.body?.includes(APPROVAL_MARKER)
  );

  if (result.findings.length > 0) {
    // Problems found: withdraw any earlier approval and fail the check.
    for (const r of ourApprovals) {
      try {
        await octokit.rest.pulls.dismissReview({
          owner,
          repo,
          pull_number: pr.number,
          review_id: r.id,
          message: "Nitpick found new issues in a later commit.",
        });
      } catch (err) {
        core.warning(`Could not dismiss earlier approval: ${(err as Error).message}`);
      }
    }
    core.setFailed(`Nitpick found ${result.findings.length} issue(s).`);
    return;
  }

  // Coast is clear: approve, unless we already approved this exact commit.
  if (ourApprovals.some((r) => r.commit_id === pr.head.sha)) {
    core.info("Already approved this commit.");
    return;
  }
  try {
    await octokit.rest.pulls.createReview({
      owner,
      repo,
      pull_number: pr.number,
      commit_id: pr.head.sha,
      event: "APPROVE",
      body: `${APPROVAL_MARKER}\n✅ Nitpick found no real issues in this PR.`,
    });
  } catch (err) {
    core.warning(`Could not post approval: ${(err as Error).message}`);
  }
}

// ---------- CLI mode ----------

function runCli(): Promise<void> {
  const args = process.argv.slice(2);
  const opt = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  if (args.includes("--help") || args.includes("-h")) {
    console.log(`nitpick: free AI code review

Usage: npx nitpick [--base <ref>] [--model <name>]

  (no flags)     review all uncommitted changes (git diff HEAD)
  --base <ref>   review the current branch against <ref> (git diff <ref>...HEAD)

Env: AI_BASE_URL, AI_API_KEY (or GITHUB_TOKEN for GitHub Models), NITPICK_MODEL
Exits with code 1 if any issue is found.`);
    return Promise.resolve();
  }

  const base = opt("--base");
  const cmd = base ? `git diff ${JSON.stringify(base)}...HEAD` : "git diff HEAD";
  let diff = "";
  try {
    diff = execSync(cmd, { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 });
  } catch {
    console.error("Could not run git diff. Are you inside a git repository?");
    process.exit(2);
  }
  if (!diff.trim()) {
    console.log("No changes to review.");
    return Promise.resolve();
  }

  const baseURL = process.env.AI_BASE_URL || DEFAULT_BASE_URL;
  const apiKey = process.env.AI_API_KEY || process.env.GITHUB_TOKEN || "";
  const model = opt("--model") || process.env.NITPICK_MODEL || DEFAULT_MODEL;
  if (!apiKey) {
    console.error("Set AI_API_KEY (or GITHUB_TOKEN for GitHub Models).");
    process.exit(2);
  }

  return reviewDiff(diff, baseURL, apiKey, model).then((result) => {
    console.log(`\n${result.summary}\n`);
    if (result.findings.length === 0) {
      console.log("No real issues found.");
      return;
    }
    for (const f of result.findings) {
      console.log(`${f.file}:${f.line}\n${formatFinding(f)}\n`);
    }
    process.exitCode = 1;
  });
}

// ---------- entry ----------

const main: Promise<void> =
  process.env.GITHUB_ACTIONS === "true" ? runAction() : runCli();
main.catch((err) => {
  if (process.env.GITHUB_ACTIONS === "true") core.setFailed(err.message);
  else console.error(err.message);
  process.exit(1);
});
