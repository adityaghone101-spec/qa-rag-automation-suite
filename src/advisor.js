import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.js";
import { isGitRepo } from "./git-sync.js";
import { RagStore } from "./rag-index.js";
import { readExcelWorkbook } from "./xlsx-manager.js";

export function getSmartSuggestions(options = {}) {
  const config = loadConfig(options.root);
  const root = config.root;
  const suggestions = [];

  const add = (priority, area, issue, action, command, mcpTool = null) => {
    suggestions.push({ priority, area, issue, action, command, ...(mcpTool ? { mcpTool } : {}) });
  };

  // 1. Check .env configuration
  const hasLocalEnv = fs.existsSync(path.join(root, ".env")) || fs.existsSync(path.join(config.engineRoot, ".env"));
  const jiraConfigured =
    Boolean(config.jira.baseUrl && config.jira.apiToken) &&
    !config.jira.baseUrl.includes("your-org.atlassian.net") &&
    !config.jira.apiToken.includes("your-jira-api-token");

  if (!hasLocalEnv) {
    add(
      "HIGH",
      "Setup",
      "No .env file found yet.",
      "Copy .env.example to .env and add your Jira URL, email, API token, and target Git repo.",
      "Copy-Item .env.example .env"
    );
  } else if (!jiraConfigured) {
    add(
      "HIGH",
      "Jira",
      "Jira credentials in .env are still placeholders or missing.",
      "Set JIRA_BASE_URL, JIRA_EMAIL, and JIRA_API_TOKEN in .env so stories can be pulled and updated automatically.",
      "notepad .env"
    );
  }

  // 2. Check Git sync readiness
  const repoConfigured = Boolean(config.git.repoUrl);
  const repoCloned = isGitRepo(config.git.repoDir);
  if (repoConfigured && !repoCloned) {
    add(
      "HIGH",
      "Git",
      "TARGET_REPO_URL is configured but the latest repository has not been cloned yet.",
      "Clone the latest branch before indexing and running tests.",
      "npm run sync:git",
      "git_sync"
    );
  }

  // 3. Check RAG Index health
  let stats = null;
  const ragExists = fs.existsSync(config.rag.dbPath);
  if (ragExists) {
    const rag = new RagStore(config.rag.dbPath, config.rag);
    try {
      stats = rag.getStats();
    } finally {
      rag.close();
    }
  }
  if (!ragExists || !stats || stats.indexedFiles === 0) {
    add(
      "HIGH",
      "RAG Index",
      "Local SQLite RAG index is empty.",
      "Index your workspace so test planning & automation reuse existing Page Objects and locators with minimum tokens.",
      "npm run index"
    );
  }

  // 4. Check Excel test cases & execution status
  const excelPath = options.excelPath || config.output.excelPath;
  const excelExists = fs.existsSync(excelPath);
  let wb = { testCases: [], rcaHistory: [] };
  if (excelExists) {
    wb = readExcelWorkbook(excelPath);
  }

  if (!excelExists || wb.testCases.length === 0) {
    add(
      "HIGH",
      "Test Planning",
      "No Excel test cases generated yet.",
      jiraConfigured
        ? "Pull your Jira stories/tickets and generate the Excel test suite."
        : "Pull Jira stories (or test offline with a local JSON file) to create output/QA_Test_Cases.xlsx.",
      jiraConfigured ? "npm run sync:jira" : "node bin/qa-rag.js sync-jira --file <jira-export.json>",
      "jira_sync_to_excel"
    );
  } else {
    const notAutomated = wb.testCases.filter((t) => !t.Automation_File || !t.Automation_File.trim());
    const notRun = wb.testCases.filter((t) => !t.Execution_Status || t.Execution_Status === "NOT_RUN");
    const failed = wb.testCases.filter((t) => t.Execution_Status === "FAIL");
    const p0Unautomated = notAutomated.filter((t) => t.Priority === "P0");

    if (notAutomated.length > 0) {
      add(
        p0Unautomated.length > 0 ? "HIGH" : "MEDIUM",
        "Automation",
        `${notAutomated.length} test case(s) in Excel are not linked to an automated spec yet${
          p0Unautomated.length ? ` (${p0Unautomated.length} are P0 critical)` : ""
        }.`,
        `Generate ${config.automation.framework} specs tagged with [TC_ID] [JIRA_KEY].`,
        `npm run generate`,
        "generate_automation"
      );
    }

    if (notRun.length > 0) {
      add(
        "HIGH",
        "Execution",
        `${notRun.length} test case(s) are still NOT_RUN.`,
        "Execute the test suite to auto-update Excel, run RCA, update Jira, and generate HTML/Markdown reports.",
        "npm run run:qa",
        "run_and_sync_all"
      );
    }

    if (failed.length > 0) {
      const locatorDrifts = failed.filter((t) => t.RCA_Category === "LOCATOR_DRIFT");
      const regressions = failed.filter((t) => t.RCA_Category === "ASSERTION_REGRESSION");
      const envIssues = failed.filter((t) => t.RCA_Category === "ENV_OR_NETWORK");
      const flaky = failed.filter((t) => t.RCA_Category === "FLAKY_TIMING");

      if (regressions.length > 0) {
        add(
          "HIGH",
          "RCA - Product Regression",
          `${regressions.length} failure(s) classified as ASSERTION_REGRESSION (${regressions.map((t) => t.TC_ID).slice(0, 4).join(", ")}).`,
          "Verify Jira tickets are reopened/flagged and inspect suspected commits in output/reports/latest-report.html.",
          "Start-Process output/reports/latest-report.html"
        );
      }
      if (locatorDrifts.length > 0) {
        add(
          "MEDIUM",
          "RCA - Locator Drift",
          `${locatorDrifts.length} failure(s) caused by LOCATOR_DRIFT (${locatorDrifts.map((t) => t.TC_ID).slice(0, 4).join(", ")}).`,
          "Update Page Object selectors to stable data-testid/role locators instead of reopening product bugs, then re-run.",
          "npm run run:qa",
          "run_and_sync_all"
        );
      }
      if (envIssues.length > 0) {
        add(
          "MEDIUM",
          "RCA - Environment",
          `${envIssues.length} failure(s) caused by ENV_OR_NETWORK outages.`,
          "Check staging/API health and re-run without reopening Jira tickets.",
          "node bin/qa-rag.js run --skip-jira"
        );
      }
      if (flaky.length > 0) {
        add(
          "MEDIUM",
          "RCA - Flaky Tests",
          `${flaky.length} test(s) flagged as FLAKY_TIMING.`,
          "Replace hard sleeps with explicit state/network waits and isolate per-test data.",
          "Start-Process output/QA_Test_Cases.xlsx"
        );
      }
    }
  }

  // 5. Group notifications & CI/CD tips
  if (!config.notify.enabled && !config.notify.teamsWebhookUrl && !config.notify.slackWebhookUrl) {
    add(
      "TIP",
      "Group Reporting",
      "Group notifications (Teams/Slack) are currently off.",
      "Add TEAMS_WEBHOOK_URL or SLACK_WEBHOOK_URL in .env and set NOTIFY_ENABLED=true (or pass --notify on any run).",
      "node bin/qa-rag.js run --notify"
    );
  }

  if (!fs.existsSync(path.join(root, ".mcp.json")) || !fs.existsSync(path.join(root, ".idea", "mcp-qa-rag.json"))) {
    add(
      "TIP",
      "IDE Integration",
      "Claude / IntelliJ / VS Code MCP configs are not initialized in this folder.",
      "Run init once to wire up VS Code, Claude Code, Claude Desktop, and IntelliJ IDEA.",
      "npm run init:ide"
    );
  }

  if (suggestions.length === 0) {
    add(
      "TIP",
      "All Green",
      "Everything is configured, indexed, automated, and passing.",
      "Run the full autopilot pipeline anytime or trigger GitHub Actions CI/CD.",
      "npm run pipeline"
    );
  }

  return {
    status: suggestions.some((s) => s.priority === "HIGH") ? "ACTION_NEEDED" : "READY",
    summary: {
      envReady: hasLocalEnv && jiraConfigured,
      indexedFiles: stats?.indexedFiles || 0,
      excelTestCases: wb.testCases.length,
      tokensSavedPercent: stats?.savingsPercent || 0,
    },
    nextSteps: suggestions,
  };
}
