import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { RagStore } from "../src/rag-index.js";
import { readExcelWorkbook } from "../src/xlsx-manager.js";
import { initIdeSetup } from "../src/ide-setup.js";
import { getSmartSuggestions } from "../src/advisor.js";
import { answerBotQuestion, auditWorkspaceSetup } from "../src/bot-brain.js";
import { startBotServer } from "../src/bot-server.js";
import { runExecutionAndSync, runGenerateAutomation, runJiraSyncToExcel } from "../src/pipeline.js";

describe("QA-RAG Suite v2 — End-to-End Verification", () => {
  let tmpDir;
  let sampleJiraPath;
  let sampleResultsPath;
  let excelPath;
  let reportsDir;
  let genDir;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "qa-rag-v2-"));
    sampleJiraPath = path.join(tmpDir, "jira-sample.json");
    sampleResultsPath = path.join(tmpDir, "results-sample.json");
    excelPath = path.join(tmpDir, "output", "QA_Test_Cases.xlsx");
    reportsDir = path.join(tmpDir, "output", "reports");
    genDir = path.join(tmpDir, "generated-tests");

    // Create sample Page Object in workspace so RAG indexes it
    fs.mkdirSync(path.join(tmpDir, "pages"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "pages", "LoginPage.ts"),
      `export class LoginPage {\n  readonly emailInput = '[data-testid="login-email"]';\n  readonly submitBtn = '[data-testid="login-submit"]';\n}\n`,
      "utf8"
    );

    // Sample Jira payload with realistic noisy metadata to verify token stripping
    fs.writeFileSync(
      sampleJiraPath,
      JSON.stringify([
        {
          key: "SCRUM-101",
          expand: "operations,versionedRepresentations,editmeta,changelog,renderedFields",
          fields: {
            summary: "User Login with Email and Password",
            issuetype: { name: "Story" },
            status: { name: "In Progress" },
            priority: { name: "High" },
            labels: ["auth", "login"],
            components: [{ name: "Authentication" }],
            description:
              "Given a registered user\nWhen they enter valid email and password\nThen they should be redirected to the dashboard\nAnd invalid passwords must display an error message",
            updated: "2026-12-22T10:00:00Z",
            extraNoise: "x".repeat(4000),
          },
        },
      ]),
      "utf8"
    );
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("1. Incremental SQLite RAG indexing & token savings", () => {
    const dbPath = path.join(tmpDir, ".qa-rag", "index.sqlite");
    const rag = new RagStore(dbPath, { maxChunkTokens: 200, maxResponseTokens: 800 });
    const first = rag.indexDirectory(tmpDir);
    assert.ok(first.indexed >= 1, "Should index at least 1 file");

    const second = rag.indexDirectory(tmpDir);
    assert.equal(second.indexed, 0, "Unchanged files should be skipped on re-index");
    assert.ok(second.skipped >= 1);

    const search = rag.search("login email submitBtn");
    assert.ok(search.hits.length >= 1, "Should retrieve LoginPage snippet");
    assert.ok(search.usedTokens <= 800, "Should respect hard token budget");
    rag.close();
  });

  test("2. Jira sync -> Excel (.xlsx) creation -> Automation generation -> Execution auto-update + RCA + Reports", async () => {
    // Step A: Sync Jira to Excel
    const jiraRes = await runJiraSyncToExcel({
      root: tmpDir,
      fromFile: sampleJiraPath,
      excelPath,
    });
    assert.equal(jiraRes.issuesFetched, 1);
    assert.ok(jiraRes.testCasesPlanned >= 3, "Should plan positive, negative, boundary, and security cases");
    assert.ok(fs.existsSync(excelPath), "Excel .xlsx workbook must be created");

    // Step B: Verify .xlsx round-trip read
    const wbBefore = readExcelWorkbook(excelPath);
    assert.equal(wbBefore.testCases.length, jiraRes.testCasesPlanned);
    assert.equal(wbBefore.testCases[0].Execution_Status, "NOT_RUN");

    // Step C: Generate Playwright test specs linked to TC_ID & Jira key
    const genRes = runGenerateAutomation({
      root: tmpDir,
      framework: "playwright",
      outDir: genDir,
      excelPath,
    });
    assert.equal(genRes.generatedFiles.length, 1);
    assert.ok(fs.existsSync(genRes.generatedFiles[0].filePath));

    // Step D: Simulate execution results (1 PASS, 1 FAIL locator drift, 1 FAIL assertion regression)
    const tc1 = wbBefore.testCases[0].TC_ID;
    const tc2 = wbBefore.testCases[1].TC_ID;
    const tc3 = wbBefore.testCases[2].TC_ID;
    fs.writeFileSync(
      sampleResultsPath,
      JSON.stringify([
        { tcId: tc1, jiraKey: "SCRUM-101", title: wbBefore.testCases[0].Title, status: "PASS", durationMs: 420 },
        {
          tcId: tc2,
          jiraKey: "SCRUM-101",
          title: wbBefore.testCases[1].Title,
          status: "FAIL",
          durationMs: 3100,
          errorSummary: "TimeoutError: waiting for locator('[data-testid=\"login-submit\"]') to be visible",
        },
        {
          tcId: tc3,
          jiraKey: "SCRUM-101",
          title: wbBefore.testCases[2].Title,
          status: "FAIL",
          durationMs: 850,
          errorSummary: "AssertionError: Expected HTTP 400 received HTTP 500 Internal Server Error",
        },
      ]),
      "utf8"
    );

    // Step E: Execute sync (auto-updates Excel, runs RCA, dry-runs Jira update, generates HTML/MD/JSON reports)
    const runRes = await runExecutionAndSync({
      root: tmpDir,
      resultsFile: sampleResultsPath,
      excelPath,
      reportsDir,
      dryRunJira: true,
    });

    assert.equal(runRes.summary.passed, 1);
    assert.equal(runRes.summary.failed, 2);
    assert.equal(runRes.rcaCount, 2);

    const rcaCategories = runRes.rcaFindings.map((r) => r.category).sort();
    assert.deepEqual(rcaCategories, ["ASSERTION_REGRESSION", "LOCATOR_DRIFT"]);
    assert.equal(runRes.jiraUpdates.length, 1);
    assert.equal(runRes.jiraUpdates[0].issueKey, "SCRUM-101");

    // Step F: Confirm Excel sheet was auto-updated with PASS/FAIL + RCA + RCA_History tab
    const wbAfter = readExcelWorkbook(excelPath);
    const row1 = wbAfter.testCases.find((t) => t.TC_ID === tc1);
    const row2 = wbAfter.testCases.find((t) => t.TC_ID === tc2);
    const row3 = wbAfter.testCases.find((t) => t.TC_ID === tc3);
    assert.equal(row1.Execution_Status, "PASS");
    assert.equal(row2.Execution_Status, "FAIL");
    assert.equal(row2.RCA_Category, "LOCATOR_DRIFT");
    assert.equal(row3.RCA_Category, "ASSERTION_REGRESSION");
    assert.equal(wbAfter.rcaHistory.length, 2);

    // Step G: Confirm HTML, Markdown, and JSON reports exist
    assert.ok(fs.existsSync(runRes.reports.htmlPath));
    assert.ok(fs.existsSync(runRes.reports.mdPath));
    assert.ok(fs.existsSync(runRes.reports.jsonPath));

    // Step H: Confirm Smart Advisor automatically detects regression + locator drift and suggests exact commands
    const advice = getSmartSuggestions({ root: tmpDir, excelPath });
    assert.ok(advice.nextSteps.some((s) => s.area === "RCA - Product Regression"));
    assert.ok(advice.nextSteps.some((s) => s.area === "RCA - Locator Drift"));
  });

  test("3. IDE Setup (Claude, IntelliJ IDEA, VS Code) & MCP stdio handshake", () => {
    const ideDir = path.join(tmpDir, "ide-project");
    const setup = initIdeSetup(ideDir);
    assert.ok(fs.existsSync(path.join(ideDir, ".vscode", "mcp.json")), "VS Code mcp.json missing");
    assert.ok(fs.existsSync(path.join(ideDir, ".mcp.json")), "Claude Code .mcp.json missing");
    assert.ok(fs.existsSync(path.join(ideDir, "CLAUDE.md")), "CLAUDE.md missing");
    assert.ok(fs.existsSync(path.join(ideDir, ".idea", "mcp-qa-rag.json")), "IntelliJ MCP JSON missing");
    assert.ok(fs.existsSync(path.join(ideDir, ".junie", "guidelines.md")), "IntelliJ Junie guidelines missing");
    assert.ok(fs.existsSync(path.join(ideDir, "configs", "claude-desktop.json")), "Claude Desktop JSON missing");
    assert.ok(setup.intellijAndClaudeDesktopJson.mcpServers["qa-rag-suite"]);

    // Verify real MCP server stdio handshake (initialize + tools/list)
    const mcpInput = [
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    ].join("\n") + "\n";

    const proc = spawnSync(process.execPath, [path.resolve("bin/qa-rag.js"), "mcp"], {
      input: mcpInput,
      encoding: "utf8",
      timeout: 5000,
    });
    assert.equal(proc.status, 0);
    const lines = proc.stdout.trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.equal(lines[0].result.serverInfo.name, "qa-rag-suite");
    assert.ok(lines[1].result.tools.length >= 6, "Should expose all 6 QA-RAG MCP tools");
  });

  test("4. Interactive Setup Bot Chatbox (Missing .env audit, PR/Merge Git branch guide, Claude RAG QA setup)", async () => {
    const audit = auditWorkspaceSetup(tmpDir);
    assert.equal(audit.hasEnvFile, false);
    assert.ok(audit.missingRequiredCount >= 4, "Should flag missing Jira & APP_URL keys");

    const prAnswer = answerBotQuestion("What steps before merge or PR and new branch?", tmpDir);
    assert.match(prAnswer.reply, /git fetch origin/i);
    assert.match(prAnswer.reply, /git checkout -b/i);

    const claudeAnswer = answerBotQuestion("How to setup in Claude and what changes for RAG QA?", tmpDir);
    assert.match(claudeAnswer.reply, /npm run init:ide/i);
    assert.match(claudeAnswer.reply, /CLAUDE\.md/i);

    // Live HTTP probe of the bot server
    const { server, url } = await startBotServer({ root: tmpDir, port: 0 });
    try {
      const htmlRes = await fetch(url);
      assert.equal(htmlRes.status, 200);
      const chatRes = await fetch(`${url}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "What is missing in my .env?" }),
      });
      assert.equal(chatRes.status, 200);
      const json = await chatRes.json();
      assert.match(json.reply, /JIRA_BASE_URL/);
    } finally {
      server.close();
    }
  });
});
