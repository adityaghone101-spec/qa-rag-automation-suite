import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.js";
import { getSmartSuggestions } from "./advisor.js";

const REQUIRED_ENV_SPECS = [
  {
    key: "TARGET_REPO_URL",
    group: "Git Repository",
    placeholder: "https://github.com/your-org/your-repo.git",
    sample: "https://github.com/your-org/your-app-repo.git",
    example: "TARGET_REPO_URL=https://github.com/your-org/your-app-repo.git",
    why: "Needed so QA-RAG can automatically clone/pull the latest code before indexing & running tests.",
    required: false,
  },
  {
    key: "TARGET_REPO_BRANCH",
    group: "Git Repository",
    placeholder: "",
    sample: "main",
    example: "TARGET_REPO_BRANCH=main",
    why: "Default branch to pull before indexing or running regression.",
    required: false,
  },
  {
    key: "TARGET_REPO_DIR",
    group: "Git Repository",
    placeholder: "",
    sample: "./workspace-repo",
    example: "TARGET_REPO_DIR=./workspace-repo",
    why: "Local folder where the synced target repository is stored.",
    required: false,
  },
  {
    key: "JIRA_BASE_URL",
    group: "Jira Configuration",
    placeholder: "https://your-org.atlassian.net",
    sample: "https://your-org.atlassian.net",
    example: "JIRA_BASE_URL=https://your-org.atlassian.net",
    why: "Your Atlassian Jira root URL (NO /browse/... and NO trailing slash).",
    required: true,
  },
  {
    key: "JIRA_EMAIL",
    group: "Jira Configuration",
    placeholder: "you@company.com",
    sample: "you@company.com",
    example: "JIRA_EMAIL=you@company.com",
    why: "Jira Cloud login email (leave blank only for Jira Server/DC PAT).",
    required: true,
  },
  {
    key: "JIRA_API_TOKEN",
    group: "Jira Configuration",
    placeholder: "your-jira-api-token",
    sample: "ATATT3x... (your unscoped Jira API token)",
    example: "JIRA_API_TOKEN=ATATT3x... (create at id.atlassian.com/manage-profile/security/api-tokens)",
    why: "Unscoped Jira API token used to pull stories and auto-update ticket status/comments.",
    required: true,
  },
  {
    key: "JIRA_PROJECT_KEY",
    group: "Jira Configuration",
    placeholder: "",
    sample: "PROJ (prefix before '-' in PROJ-101)",
    example: "JIRA_PROJECT_KEY=PROJ",
    why: "Short prefix before '-' in your Jira ticket IDs (e.g. PROJ-101 -> PROJ).",
    required: true,
  },
  {
    key: "JIRA_JQL",
    group: "Jira Configuration",
    placeholder: "",
    sample: "project = PROJ AND issuetype in (Story, Bug, Task) ORDER BY updated DESC",
    example: "JIRA_JQL=project = PROJ AND issuetype in (Story, Bug, Task) ORDER BY updated DESC",
    why: "Filter query deciding which Jira tickets/stories get pulled into Excel.",
    required: true,
  },
  {
    key: "APP_URL",
    group: "Test Automation",
    placeholder: "https://example.com",
    sample: "https://staging.your-app.com/login",
    example: "APP_URL=https://staging.your-app.com/login",
    why: "Target web application URL that Playwright opens during test execution.",
    required: true,
  },
  {
    key: "TEAMS_WEBHOOK_URL",
    group: "Group Notifications (Optional)",
    placeholder: "",
    sample: "https://outlook.office.com/webhook/...",
    example: "TEAMS_WEBHOOK_URL=https://outlook.office.com/webhook/...",
    why: "Optional Microsoft Teams webhook to post Pass/Fail + RCA summaries to your group.",
    required: false,
  },
];

function parseRawEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const raw of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

function maskSecret(key, val) {
  if (!val) return "";
  if (/TOKEN|SECRET|KEY|PASSWORD|WEBHOOK/i.test(key)) {
    return val.length > 8 ? `${val.slice(0, 4)}••••${val.slice(-4)}` : "••••";
  }
  return val;
}

export function auditWorkspaceSetup(root = process.cwd()) {
  const config = loadConfig(root);
  const envPath = path.join(config.root, ".env");
  const hasEnvFile = fs.existsSync(envPath);
  const rawEnv = parseRawEnv(envPath);

  const envItems = REQUIRED_ENV_SPECS.map((spec) => {
    const val = rawEnv[spec.key] || "";
    const isMissing = !val || (spec.placeholder && val === spec.placeholder);
    const hasTypo = val.startsWith(`${spec.key}=`);
    return {
      key: spec.key,
      group: spec.group,
      required: spec.required,
      status: hasTypo ? "INVALID" : isMissing ? "MISSING" : "OK",
      maskedValue: maskSecret(spec.key, val),
      sample: spec.sample || spec.example,
      example: spec.example,
      why: hasTypo ? `Value starts with "${spec.key}=" twice — remove the duplicate prefix.` : spec.why,
    };
  });

  const checks = {
    envFile: hasEnvFile,
    playwrightInstalled: fs.existsSync(path.join(config.root, "automation", "node_modules")),
    ragIndexed: fs.existsSync(config.rag.dbPath),
    excelCreated: fs.existsSync(config.output.excelPath),
    claudeConfigured: fs.existsSync(path.join(config.root, ".mcp.json")),
    vscodeConfigured: fs.existsSync(path.join(config.root, ".vscode", "mcp.json")),
    intellijConfigured: fs.existsSync(path.join(config.root, ".idea", "mcp-qa-rag.json")),
    gitInitialized: fs.existsSync(path.join(config.root, ".git")),
  };

  const missingRequired = envItems.filter((i) => i.required && i.status !== "OK");
  const missingOptional = envItems.filter((i) => !i.required && i.status !== "OK");
  const advisor = getSmartSuggestions({ root: config.root });

  return {
    root: config.root,
    hasEnvFile,
    checks,
    envItems,
    missingRequiredCount: missingRequired.length,
    missingOptionalCount: missingOptional.length,
    advisor,
    nextStep: getHumanNextStep({ hasEnvFile, checks, missingRequiredCount: missingRequired.length }),
  };
}

export function saveEnvFields(root, updates = {}) {
  const envPath = path.resolve(root, ".env");
  const examplePath = path.resolve(root, ".env.example");
  let content = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, "utf8")
    : fs.existsSync(examplePath)
    ? fs.readFileSync(examplePath, "utf8")
    : "";

  const allowedKeys = new Set(
    REQUIRED_ENV_SPECS.map((s) => s.key).concat([
      "SLACK_WEBHOOK_URL",
      "NOTIFY_ENABLED",
      "LLM_PROVIDER",
      "ANTHROPIC_API_KEY",
      "OPENAI_API_KEY",
      "LLM_MODEL_FAST",
      "LLM_MODEL_SMART",
    ])
  );
  const updatedKeys = [];

  for (const [k, rawVal] of Object.entries(updates)) {
    if (!allowedKeys.has(k)) continue;
    const val = String(rawVal ?? "").trim();
    if (!val) continue;
    const regex = new RegExp(`^${k}=.*$`, "m");
    if (regex.test(content)) {
      content = content.replace(regex, `${k}=${val}`);
    } else {
      content = `${content.trimEnd()}\n${k}=${val}\n`;
    }
    updatedKeys.push(k);
  }

  fs.writeFileSync(envPath, content, "utf8");
  return { saved: true, updatedKeys, audit: auditWorkspaceSetup(root) };
}

export async function createGitHubRepository({ root = process.cwd(), name, description = "", isPrivate = true, token, saveToEnv = true }) {
  const repoName = String(name || "").trim();
  const ghToken = String(token || process.env.GITHUB_TOKEN || "").trim();
  if (!repoName || !/^[a-zA-Z0-9._-]+$/.test(repoName)) {
    throw new Error("Invalid repository name. Use letters, numbers, hyphens, underscores, or dots.");
  }
  if (!ghToken) {
    throw new Error("GitHub Personal Access Token is required (create one with 'repo' scope at https://github.com/settings/tokens).");
  }

  const res = await fetch("https://api.github.com/user/repos", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ghToken}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "qa-rag-suite",
    },
    body: JSON.stringify({
      name: repoName,
      description: String(description || "QA-RAG Automated Test Suite"),
      private: Boolean(isPrivate),
      auto_init: false,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}): ${data.message || JSON.stringify(data)}`);
  }

  let audit = auditWorkspaceSetup(root);
  if (saveToEnv && data.clone_url) {
    const saved = saveEnvFields(root, { TARGET_REPO_URL: data.clone_url, TARGET_REPO_BRANCH: data.default_branch || "main" });
    audit = saved.audit;
  }

  return {
    created: true,
    fullName: data.full_name,
    htmlUrl: data.html_url,
    cloneUrl: data.clone_url,
    private: data.private,
    audit,
  };
}

export function getHumanNextStep(audit) {
  if (!audit.hasEnvFile || audit.missingRequiredCount > 0) {
    return {
      stepNumber: 1,
      totalSteps: 5,
      headline: "Step 1 of 5: Add your Jira & App URL in Configure .env",
      detail: `You have ${audit.missingRequiredCount} required setting(s) left. Click "Configure .env" on the left (hover ? on any box for help). Your credentials stay 100% private on your PC.`,
      ctaLabel: "Configure .env",
      ctaAction: "env",
      command: "Copy-Item .env.example .env",
    };
  }
  if (!audit.checks.claudeConfigured || !audit.checks.vscodeConfigured || !audit.checks.ragIndexed) {
    return {
      stepNumber: 2,
      totalSteps: 5,
      headline: "Step 2 of 5: Connect your IDEs (VS Code / Claude / IntelliJ) & build RAG index",
      detail: "Run one command so your IDE AI can search your codebase with 95%+ fewer tokens.",
      ctaLabel: "View IDE Steps",
      ctaAction: "ide",
      command: "npm run init:ide",
    };
  }
  if (!audit.checks.playwrightInstalled) {
    return {
      stepNumber: 3,
      totalSteps: 5,
      headline: "Step 3 of 5: Install Playwright browser runner (one-time)",
      detail: "Install Playwright inside automation/ so tests can run in real Chrome/Chromium and capture screenshots.",
      ctaLabel: "View Install Steps",
      ctaAction: "playwright",
      command: "cd automation; npm install; npx playwright install chromium; cd ..",
    };
  }
  if (!audit.checks.excelCreated) {
    return {
      stepNumber: 4,
      totalSteps: 5,
      headline: "Step 4 of 5: Generate Excel Test Cases from Jira",
      detail: 'Click "Generate Jira Test Cases" to pull a Story or Defect (e.g. SCRUM-6) into output/QA_Test_Cases.xlsx and create Playwright specs.',
      ctaLabel: "Generate Jira Test Cases",
      ctaAction: "jira",
      command: "npm run sync:jira",
    };
  }
  return {
    stepNumber: 5,
    totalSteps: 5,
    headline: "Step 5 of 5: Ready! Run tests or push your branch & raise a PR",
    detail: "Everything is configured! Run your automated tests to auto-update Excel & Jira, or use Save / Push / Raise PR to push safely to your feature branch without merge conflicts.",
    ctaLabel: "Save / Push / Raise PR",
    ctaAction: "pr",
    command: "node bin/qa-rag.js run --dry-run-jira",
  };
}

export function answerBotQuestion(message, root = process.cwd()) {
  const q = String(message || "").trim().toLowerCase();
  const audit = auditWorkspaceSetup(root);
  const nextStep = getHumanNextStep(audit);

  // 0. Natural Human-Language "What should I do next? / I'm stuck / Now what?"
  if (/(what.*next|next step|now what|what should i do|what to do|i am new|im new|i'm new|stuck|confused|guide me|help me|start here)/.test(q) && !/(merge|pr|branch|claude|playwright|scratch)/.test(q)) {
    return {
      reply: [
        `### Here Is Your Best Next Step (${nextStep.headline})`,
        `${nextStep.detail}`,
        ``,
        `**Where You Stand Right Now:**`,
        `- **1. Private \`.env\` Config:** ${audit.missingRequiredCount === 0 ? "Done" : `${audit.missingRequiredCount} key(s) needed`}`,
        `- **2. IDE & Local RAG Index:** ${audit.checks.ragIndexed && audit.checks.claudeConfigured ? "Done" : "Pending (\`npm run init:ide\`)"}`,
        `- **3. Playwright Browser Engine:** ${audit.checks.playwrightInstalled ? "Done" : "Pending (\`cd automation; npm install; npx playwright install chromium\`)"}`,
        `- **4. Jira → Excel Test Suite:** ${audit.checks.excelCreated ? "Ready (\`output/QA_Test_Cases.xlsx\`)" : "Pending (click **Generate Jira Test Cases**)"}`,
        `- **5. Push & Raise PR Safely:** Always push to a **feature branch** (never directly to \`main\`) and sync \`origin/main\` first so you have **0 conflicts**.`,
      ].join("\n"),
      commands: [
        { label: `Run ${nextStep.headline}`, cmd: nextStep.command },
        { label: "Check safe Git / PR steps", cmd: "git fetch origin; git merge origin/main" },
      ],
      nextStep,
      audit,
    };
  }

  // 0b. Save vs Push to Feature Branch vs Main vs Raise PR question
  if (/(save.*push|push.*branch.*main|main or branch|my branch or main|should i push|raise.*pr|how to raise pr|before saving)/.test(q)) {
    return {
      reply: [
        `### Should You Save Locally, Push to Your Branch, Push to \`main\`, or Raise a PR?`,
        `Here is the simple rule in plain English:`,
        `- **1. Save Locally Only (for \`.env\` secrets):** Your \`.env\` file (Jira token, email, URLs) is **always saved locally only** and ignored by Git — never pushed to GitHub.`,
        `- **2. Push to YOUR Feature Branch (Recommended for all code & test changes):** Always push new tests, Page Objects, and updates to a versioned branch (e.g. \`feature/v1.0.0-qa-update\`) after merging latest \`origin/main\` so there are **zero conflicts**.`,
        `- **3. Raise a Pull Request (PR) to \`main\`:** Once pushed to your feature branch, open a PR on GitHub (**Base: \`main\` ← Compare: your branch**), wait for CI checks to turn green, and click **Squash & merge**.`,
        `- **4. Push directly to \`main\`:** Only do this once when initializing a brand-new empty repository — avoid pushing directly to \`main\` once teammates are working on it.`,
      ].join("\n"),
      commands: [
        { label: "Sync latest main (no conflicts)", cmd: "git fetch origin; git merge origin/main" },
        { label: "Push to feature branch", cmd: "git checkout -b feature/v1.0.0-qa-update; git add .; git commit -m \"feat(qa): update tests\"; git push -u origin feature/v1.0.0-qa-update" },
      ],
      openSavePushModal: true,
      nextStep,
      audit,
    };
  }

  // 1. Missing / Audit / Env check
  if (/(missing|audit|check|status|env|jira_base|target_repo|what.*need|config)/.test(q)) {
    const missingReq = audit.envItems.filter((i) => i.required && i.status !== "OK");
    const missingOpt = audit.envItems.filter((i) => !i.required && i.status !== "OK");
    const lines = [
      `### Live Workspace & \`.env\` Audit`,
      `- **\`.env\` file:** ${audit.hasEnvFile ? "Found" : "Missing — run `Copy-Item .env.example .env`"}`,
      `- **Playwright installed:** ${audit.checks.playwrightInstalled ? "Yes" : "No — run `cd automation; npm install; npx playwright install chromium`"}`,
      `- **RAG Indexed:** ${audit.checks.ragIndexed ? "Yes" : "No — run `npm run index`"}`,
      `- **Excel Sheet:** ${audit.checks.excelCreated ? "Ready (`output/QA_Test_Cases.xlsx`)" : "Not created yet — run `npm run sync:jira`"}`,
      `- **IDE Setup:** Claude (${audit.checks.claudeConfigured ? "OK" : "Run `npm run init:ide`"}) | VS Code (${audit.checks.vscodeConfigured ? "OK" : "Missing"}) | IntelliJ (${audit.checks.intellijConfigured ? "OK" : "Missing"})`,
    ];

    if (missingReq.length > 0) {
      lines.push(`\n**Missing / Invalid Required \`.env\` Keys (${missingReq.length}):**`);
      for (const m of missingReq) {
        lines.push(`- **\`${m.key}\`** (${m.status}): ${m.why}\n  Example: \`${m.example}\``);
      }
    } else {
      lines.push(`\n**All required \`.env\` keys are configured!**`);
    }

    if (missingOpt.length > 0) {
      lines.push(`\n**Optional \`.env\` Keys You Can Add:**`);
      for (const m of missingOpt) {
        lines.push(`- **\`${m.key}\`**: ${m.why} (\`${m.example}\`)`);
      }
    }

    return {
      reply: lines.join("\n"),
      commands: audit.advisor.nextSteps.slice(0, 3).map((s) => ({ label: `${s.area}: ${s.action}`, cmd: s.command })),
      audit,
    };
  }

  // 2. Git / Before PR / Before Merge / Branching Workflow (Zero-Conflict Guide)
  if (/(merge|pr|pull request|branch|push|git pull|before push|before merge|conflict)/.test(q)) {
    return {
      reply: [
        `### Zero-Conflict Checklist: Push Local Changes to Feature Branch & Raise PR to \`main\``,
        `Follow these 6 steps **every time** you have local changes so you never hit merge conflicts or leak secrets:`,
        ``,
        `**Step 1 — Check what you changed & confirm \`.env\` is NOT listed:**`,
        `\`\`\`powershell\ngit status\ngit diff --stat\n\`\`\``,
        ``,
        `**Step 2 — Make sure you are on your feature branch (NOT \`main\`):**`,
        `\`\`\`powershell\ngit branch --show-current\n# If on main, create & switch to a feature branch right now (keeps your local changes!):\ngit checkout -b feature/v1.0.0-qa-update\n\`\`\``,
        ``,
        `**Step 3 — Commit your local changes on your feature branch first:**`,
        `\`\`\`powershell\ngit add .\ngit commit -m "feat(qa): describe your change clearly"\n\`\`\``,
        ``,
        `**Step 4 — Sync latest \`main\` INTO your feature branch BEFORE pushing (prevents PR conflicts!):**`,
        `\`\`\`powershell\ngit fetch origin\ngit merge origin/main\n\`\`\``,
        `*(If Git reports any conflict here, resolve it locally in VS Code, run \`git add .\` and \`git commit\`, then continue.)*`,
        ``,
        `**Step 5 — Run QA verification before pushing:**`,
        `\`\`\`powershell\nnpm test\nqa-rag run --dry-run-jira\n\`\`\``,
        ``,
        `**Step 6 — Push your feature branch & raise the PR into \`main\`:**`,
        `\`\`\`powershell\ngit push -u origin feature/v1.0.0-qa-update\n\`\`\``,
        `- Open GitHub → click **Compare & pull request** (Base: \`main\` ← Compare: \`feature/v1.0.0-qa-update\`).`,
        `- Confirm GitHub says **"Able to merge"**, wait for CI checks to pass, get review, then **Squash & merge**!`,
      ].join("\n"),
      commands: [
        { label: "1. Check status & no .env", cmd: "git status" },
        { label: "2. Create feature branch (keeps edits)", cmd: "git checkout -b feature/v1.0.0-qa-update" },
        { label: "3. Sync latest main (avoid conflicts)", cmd: "git fetch origin; git merge origin/main" },
        { label: "4. Push feature branch for PR", cmd: "git push -u origin feature/v1.0.0-qa-update" },
      ],
      audit,
    };
  }

  // 3. Claude Setup & Changes Needed for RAG QA
  if (/(claude|mcp|intellij|vs code|vscode|ide|changes.*rag|rag qa)/.test(q)) {
    return {
      reply: [
        `### Setup in Claude (Claude Code & Claude Desktop) + IDE Changes for RAG QA`,
        ``,
        `**1. One-Command Auto Setup (Claude + VS Code + IntelliJ):**`,
        `\`\`\`powershell\nnpm run init:ide\n\`\`\``,
        `This automatically creates \`.mcp.json\`, \`CLAUDE.md\`, \`.vscode/mcp.json\`, \`.idea/mcp-qa-rag.json\`, and \`configs/claude-desktop.json\`.`,
        ``,
        `**2. Using in Claude Code (CLI or VS Code Claude Tab):**`,
        `- Open your project folder and run \`claude\`.`,
        `- Type \`/mcp\` and verify **\`qa-rag-suite\`** shows as connected with 7 tools (\`rag_search\`, \`git_sync\`, \`jira_sync_to_excel\`, \`generate_automation\`, \`run_and_sync_all\`, \`qa_suggest_next\`, \`token_stats\`).`,
        `- \`CLAUDE.md\` is loaded automatically so Claude uses low-token RAG tools instead of reading whole folders.`,
        ``,
        `**3. Using in Claude Desktop:**`,
        `- Copy the JSON from \`configs/claude-desktop.json\` into \`%APPDATA%\\Claude\\claude_desktop_config.json\`.`,
        `- Fully **Quit** Claude Desktop from the Windows system tray and reopen.`,
        ``,
        `**4. Key Changes / Tuning Recommended for RAG QA (in \`.env\`):**`,
        `- Keep \`QA_RAG_MAX_RESPONSE_TOKENS=1000\` and \`QA_RAG_TOP_K=5\` for 90%+ token savings.`,
        `- Set \`JIRA_PROJECT_KEY\` & \`JIRA_JQL\` to match the exact sprint/project.`,
        `- Set \`APP_URL\` to your staging/test URL and add \`data-testid\` / \`data-qa\` locators in \`automation/pages/*Page.ts\`.`,
        `- For another project, run: \`node bin/qa-rag.js init --root "C:/path/to/other-project"\`.`,
      ].join("\n"),
      commands: [
        { label: "Wire up Claude, IntelliJ & VS Code", cmd: "npm run init:ide" },
        { label: "Check token savings", cmd: "npm run stats" },
        { label: "Connect another project", cmd: 'node bin/qa-rag.js init --root "C:/path/to/project"' },
      ],
      audit,
    };
  }

  // 4b1. Run / Execute automated tests for a specific Jira ticket (e.g. "run SCRUM-7") or full suite
  if (/(^|\s)(run|execute|test)\s+([a-z]{2,10}-\d+)/i.test(message || "") || /(run.*test|execute.*test|run.*scrum|run.*ticket|run.*suite)/.test(q)) {
    const keyMatch = String(message || "").match(/\b([A-Za-z]{2,10}-\d+)\b/);
    const detectedKey = keyMatch ? keyMatch[1].toUpperCase() : "";
    return {
      reply: [
        `### Run Automated Tests ${detectedKey ? `for \`${detectedKey}\`` : "(Full Suite)"} Directly From This Bot`,
        `I’ve opened the **Run Tests** popup${detectedKey ? ` pre-filled with \`${detectedKey}\`` : ""}:`,
        `1. Keep **Auto-generate missing specs** checked if \`${detectedKey || "this ticket"}\` hasn't been generated yet.`,
        `2. Keep **Jira Dry-Run** checked to preview Jira updates safely (or uncheck to update Jira live).`,
        `3. Click **Run Now** — Playwright executes, updates \`output/QA_Test_Cases.xlsx\`, runs RCA, and generates HTML/Ortoni reports!`,
      ].join("\n"),
      commands: [
        { label: `CLI: Run ${detectedKey || "all"} tests (dry-run Jira)`, cmd: detectedKey ? `node bin/qa-rag.js run --cmd "npx --prefix automation playwright test --grep ${detectedKey}" --dry-run-jira` : "node bin/qa-rag.js run --dry-run-jira" },
        { label: "Open updated Excel", cmd: "Start-Process .\\output\\QA_Test_Cases.xlsx" },
      ],
      openRunModal: true,
      detectedRunKey: detectedKey,
      audit,
    };
  }

  // 4b2. Instruct Jira to start writing test cases for a story or defect
  if (/(write.*test|generate.*test|jira.*test|story.*test|defect.*test|create.*testcase)/.test(q)) {
    const keyMatch = String(message || "").match(/\b([A-Z]{2,10}-\d+)\b/);
    const detectedKey = keyMatch ? keyMatch[1] : "";
    return {
      reply: [
        `### Start Writing Test Cases From Jira (Story or Defect)`,
        `I’ve opened the **Generate Test Cases from Jira** popup for you${detectedKey ? ` (pre-filled with \`${detectedKey}\`)` : ""}:`,
        `1. Enter a single **Jira Story/Defect Key** (e.g. \`SCRUM-6\`) — *or leave blank to pull all matching stories/defects using your \`JIRA_JQL\`*.`,
        `2. Keep **"Also generate Playwright automated tests"** checked to scaffold POM + Data JSON + Spec files at the same time.`,
        `3. Click **Start Generating** — I will fetch the ticket(s), write all test cases into \`output/QA_Test_Cases.xlsx\`, and show your exact token savings!`,
      ].join("\n"),
      commands: [
        { label: "CLI: Single Jira ticket", cmd: `node bin/qa-rag.js sync-jira --key ${detectedKey || "SCRUM-6"}` },
        { label: "CLI: All Jira stories/defects", cmd: "npm run sync:jira" },
        { label: "CLI: Generate Playwright specs", cmd: "npm run generate" },
      ],
      openJiraModal: true,
      detectedJiraKey: detectedKey,
      audit,
    };
  }

  // 4b. Create New GitHub Repository
  if (/(create.*repo|new.*repo|github.*repo|make.*repo)/.test(q)) {
    return {
      reply: [
        `### Create a New GitHub Repository Directly From This Bot`,
        `Click the **"Create GitHub Repo"** button in the left sidebar (or above) and enter:`,
        `1. **Repository Name** (e.g. \`my-qa-automation\`)`,
        `2. **Visibility** (\`Private\` recommended for company projects, or \`Public\`)`,
        `3. **GitHub Personal Access Token** *(classic token with \`repo\` scope from \`github.com/settings/tokens\`)*`,
        ``,
        `I will create the repository via GitHub's official API, optionally save it as \`TARGET_REPO_URL\` in your \`.env\`, and give you the exact push commands!`,
      ].join("\n"),
      commands: [
        { label: "Check current git remote", cmd: "git remote -v" },
        { label: "Push on new branch", cmd: "git checkout -b main; git push -u origin main" },
      ],
      openCreateRepoModal: true,
      audit,
    };
  }

  // 4d. Where to run commands / Which folder (with cloned QA project example)
  if (/(which folder|where.*run|cloned|clone.*project|what folder|directory)/.test(q)) {
    return {
      reply: [
        `### Which Folder to Run Commands In (Simple Example)`,
        `Suppose you have **two folders** on your PC:`,
        `- **Engine Folder (unzipped once):** \`C:\\Tools\\qa-rag-suite\``,
        `- **Your Cloned QA Project:** \`C:\\Projects\\MyQA_Project\``,
        ``,
        `**Golden Rule:** Keep \`qa-rag-suite\` untouched in its own folder, and point it at your cloned project using \`--root\`:`,
        ``,
        `**Step 1 — Attach to your cloned QA project (run from anywhere):**`,
        `\`\`\`powershell\nnode C:\\Tools\\qa-rag-suite\\bin\\qa-rag.js init --root "C:\\Projects\\MyQA_Project"\n\`\`\``,
        `**Step 2 — Open the Setup Bot for your cloned project** *(or drag \`MyQA_Project\` onto \`Launch-QA-RAG-Bot.bat\`)*:`,
        `\`\`\`powershell\nnode C:\\Tools\\qa-rag-suite\\bin\\qa-rag.js bot --root "C:\\Projects\\MyQA_Project"\n\`\`\``,
        `Click **Configure .env** → enter \`MyQA_Project\`'s Jira, App URL & Repo. It saves to \`C:\\Projects\\MyQA_Project\\.env\`.`,
        ``,
        `**Step 3 — Pull Jira -> Excel, Generate & Run Tests (outputs go inside \`MyQA_Project\\output\\\`):**`,
        `\`\`\`powershell\nnode C:\\Tools\\qa-rag-suite\\bin\\qa-rag.js sync-jira      --root "C:\\Projects\\MyQA_Project"\nnode C:\\Tools\\qa-rag-suite\\bin\\qa-rag.js generate-tests --root "C:\\Projects\\MyQA_Project"\nnode C:\\Tools\\qa-rag-suite\\bin\\qa-rag.js run            --root "C:\\Projects\\MyQA_Project" --dry-run-jira\n\`\`\``,
        ``,
        `**Pro Shortcut (Optional):** Run \`npm link\` once inside \`C:\\Tools\\qa-rag-suite\`. Then you can simply \`cd C:\\Projects\\MyQA_Project\` and run short commands directly inside your cloned folder: \`qa-rag init\`, \`qa-rag bot\`, \`qa-rag sync-jira\`, \`qa-rag run\`!`,
      ].join("\n"),
      commands: [
        { label: "Attach to cloned QA project", cmd: 'node C:\\Tools\\qa-rag-suite\\bin\\qa-rag.js init --root "C:\\Projects\\MyQA_Project"' },
        { label: "Open Bot for cloned project", cmd: 'node C:\\Tools\\qa-rag-suite\\bin\\qa-rag.js bot --root "C:\\Projects\\MyQA_Project"' },
        { label: "One-time global shortcut (run inside qa-rag-suite)", cmd: "npm link" },
      ],
      audit,
    };
  }

  // 4c. Explain Playwright, RAG Index, Excel & IDE Setup step-by-step
  if (/(playwright|rag index|what.*mean|what is rag|install playwright|excel sheet)/.test(q)) {
    return {
      reply: [
        `### What Each Workspace Component Means & Step-by-Step Setup`,
        ``,
        `**1. Playwright (Browser Test Automation)**`,
        `- *What it means:* Launches real Chrome / Chromium / Firefox / Edge browsers to execute your generated UI test cases and capture step screenshots + Ortoni/HTML reports.`,
        `- *Step-by-step install (one-time):*`,
        `\`\`\`powershell\ncd automation\nnpm install\nnpx playwright install chromium\ncd ..\n\`\`\``,
        ``,
        `**2. RAG Index (\`.qa-rag/index.sqlite\`)**`,
        `- *What it means:* **Retrieval-Augmented Generation** local search database. It indexes your Page Objects, locators, and tests into SQLite FTS5 so AI only reads the top 5 relevant snippets (~500 tokens) instead of your entire codebase (**95%+ token savings**).`,
        `- *How to build/refresh:*`,
        `\`\`\`powershell\nnpm run index\n\`\`\``,
        ``,
        `**3. Excel Sheet (\`output/QA_Test_Cases.xlsx\`)**`,
        `- *What it means:* Auto-generated 3-tab workbook (\`Summary\`, \`TestCases\`, \`RCA_History\`) created from Jira stories and **auto-updated** with PASS/FAIL, duration, commit SHA, and RCA after every test run.`,
        `- *How to create/update:*`,
        `\`\`\`powershell\nnpm run sync:jira\nnpm run run:qa\n\`\`\``,
        ``,
        `**4. IDE Setup (Claude / VS Code / IntelliJ)**`,
        `- *What it means:* Registers \`qa-rag-suite\` as a local MCP server so your IDE AI uses low-token QA tools automatically.`,
        `- *How to configure (1 command):*`,
        `\`\`\`powershell\nnpm run init:ide\n\`\`\``,
      ].join("\n"),
      commands: [
        { label: "Install Playwright", cmd: "cd automation; npm install; npx playwright install chromium; cd .." },
        { label: "Build RAG Index", cmd: "npm run index" },
        { label: "Create Excel from Jira", cmd: "npm run sync:jira" },
        { label: "Setup IDEs (Claude/VS Code/IntelliJ)", cmd: "npm run init:ide" },
      ],
      audit,
    };
  }

  // 4. Scratch Installation Guide (Matches COMPANY_SETUP_GUIDE.md PART A-D + Extracted Zip Quick Start)
  if (/(scratch|install|start|setup|onboard|new|team|how to run|extract|unzip|download)/.test(q)) {
    return {
      reply: [
        `### Step-by-Step Setup After Extracting the Zip`,
        `You have **2 clean folders**:`,
        `- **Tool Folder (extracted zip):** e.g. \`C:\\Tools\\qa-rag-suite\``,
        `- **Your Project Folder (optional separate clone):** e.g. \`C:\\Projects\\your-project\``,
        ``,
        `### Step 1 — Configure \`.env\` (Already Open in This Bot!)`,
        `- Click **Configure \`.env\`** on the left (hover \`?\` on any field for help) and enter **your own** Jira URL, Email, API Token, Project Key, JQL, and \`APP_URL\`.`,
        `- Click **Save to \`.env\`** *(stays 100% private on your PC, git-ignored)*.`,
        ``,
        `### Step 2 — One-Time Setup (PowerShell Inside Extracted \`qa-rag-suite\` Folder)`,
        `\`\`\`powershell\nnpm test                                  # Quick offline check (4/4 pass)\nnpm run init:ide                          # Wires VS Code, Claude & IntelliJ + builds RAG index\nnpm link                                  # Optional: lets you run 'qa-rag' in ANY folder\ncd automation; npm install; npx playwright install chromium; cd ..\n\`\`\``,
        ``,
        `### Step 3 — Run Jira → Excel → Playwright Tests`,
        `\`\`\`powershell\nnpm run sync:jira                         # Pulls Jira -> output\\QA_Test_Cases.xlsx\nnpm run generate                          # Generates Playwright POM + Data JSON + Specs\nnode .\\bin\\qa-rag.js run --dry-run-jira   # Runs tests -> updates Excel, RCA & HTML/Ortoni reports\n\`\`\``,
        `*(Or click **+ Generate Jira Test Cases** right in this UI!)*`,
        ``,
        `### Step 4 — Using on Any Separate Cloned Project (\`C:\\Projects\\your-project\`)`,
        `\`\`\`powershell\ncd C:\\Projects\\your-project\nqa-rag init\nqa-rag bot\nqa-rag sync-jira; qa-rag generate-tests; qa-rag run --dry-run-jira\n\`\`\``,
        ``,
        `### Step 5 — Before Pushing Code (Safe PR & Versioned Branch)`,
        `Always run \`git fetch origin; git merge origin/main\` -> \`git checkout -b feature/v1.0.0-qa-tests\` -> verify \`.env\` is NOT in \`git status\` -> \`git push -u origin feature/v1.0.0-qa-tests\`.`,
      ].join("\n"),
      commands: [
        { label: "Step 2: Offline check + IDE/RAG init", cmd: "npm test; npm run init:ide" },
        { label: "Step 2: Install Playwright (one-time)", cmd: "cd automation; npm install; npx playwright install chromium; cd .." },
        { label: "Step 3: Sync Jira -> Excel + Generate specs", cmd: "npm run sync:jira; npm run generate" },
        { label: "Step 3: Run tests + Auto-update Excel & RCA", cmd: "node .\\bin\\qa-rag.js run --dry-run-jira" },
      ],
      audit,
    };
  }

  // 5. Fallback / Smart General Answer
  return {
    reply: [
      `I’m your **QA-RAG Setup & Workflow Assistant**. Here is what I can help you with right now:`,
      `- **Missing Config Audit:** Ask *"What is missing in my .env?"* (currently **${audit.missingRequiredCount}** missing required key(s)).`,
      `- **From-Scratch Setup:** Ask *"How to install from scratch?"*`,
      `- **Git / PR / Merge Rules:** Ask *"What steps before PR or merge and new branch?"*`,
      `- **Claude / IntelliJ / VS Code Setup:** Ask *"How to setup in Claude and what changes for RAG QA?"*`,
      ``,
      `**Your Top Recommended Next Action Right Now:**`,
      ...audit.advisor.nextSteps.slice(0, 2).map((s) => `- **[${s.priority}] ${s.area}:** ${s.action} (\`${s.command}\`)`),
    ].join("\n"),
    commands: audit.advisor.nextSteps.slice(0, 3).map((s) => ({ label: s.area, cmd: s.command })),
    audit,
  };
}
