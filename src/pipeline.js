import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.js";
import { getGitMetadata, isGitRepo, syncLatestRepo } from "./git-sync.js";
import { RagStore } from "./rag-index.js";
import { fetchJiraIssues, updateJiraIssueFromExecution } from "./jira-client.js";
import { planTestCasesForIssues } from "./test-planner.js";
import { mergeTestCasesIntoExcel, readExcelWorkbook, updateExcelWithExecution } from "./xlsx-manager.js";
import { executeTestSuite, generateAutomationFiles } from "./automation-engine.js";
import { analyzeFailures } from "./rca-engine.js";
import { generateReports, sendGroupNotifications } from "./reporter.js";

function resolveWorkingRepo(config) {
  if (config.git.repoUrl || isGitRepo(config.git.repoDir)) {
    return config.git.repoDir;
  }
  return config.root;
}

export async function runGitSync(options = {}) {
  const config = loadConfig(options.root);
  return syncLatestRepo({
    repoUrl: options.repoUrl || config.git.repoUrl,
    targetDir: options.targetDir || config.git.repoDir,
    branch: options.branch || config.git.branch,
  });
}

export function runIndex(options = {}) {
  const config = loadConfig(options.root);
  const targetDir = options.targetDir || resolveWorkingRepo(config);
  const rag = new RagStore(config.rag.dbPath, config.rag);
  try {
    const res = rag.indexDirectory(targetDir);
    return { ...res, stats: rag.getStats() };
  } finally {
    rag.close();
  }
}

export async function runJiraSyncToExcel(options = {}) {
  const config = loadConfig(options.root);
  const rag = new RagStore(config.rag.dbPath, config.rag);
  try {
    const issues = await fetchJiraIssues(config.jira, rag, {
      jql: options.jql,
      issueKey: options.issueKey,
      fromFile: options.fromFile,
      maxResults: options.maxResults,
    });
    const planned = await planTestCasesForIssues(issues, { ragStore: rag, config });
    const gitMeta = getGitMetadata(resolveWorkingRepo(config));
    const excelSummary = mergeTestCasesIntoExcel(options.excelPath || config.output.excelPath, planned.testCases, gitMeta);
    return {
      issuesFetched: issues.length,
      testCasesPlanned: planned.testCases.length,
      llmUsed: planned.llmUsed,
      excel: excelSummary,
      stats: rag.getStats(),
    };
  } finally {
    rag.close();
  }
}

export function runGenerateAutomation(options = {}) {
  const config = loadConfig(options.root);
  const excelPath = options.excelPath || config.output.excelPath;
  const { testCases } = readExcelWorkbook(excelPath);
  if (testCases.length === 0) {
    throw new Error(`No test cases found in ${excelPath}. Run sync-jira first.`);
  }
  const rag = new RagStore(config.rag.dbPath, config.rag);
  try {
    const outDir = options.outDir || config.automation.generatedTestsDir;
    const framework = options.framework || config.automation.framework;
    const files = generateAutomationFiles(testCases, { outDir, framework, ragStore: rag });
    const gitMeta = getGitMetadata(resolveWorkingRepo(config));
    // Persist generated Automation_File paths back into Excel
    mergeTestCasesIntoExcel(excelPath, testCases, gitMeta);
    return { framework, outDir, generatedFiles: files };
  } finally {
    rag.close();
  }
}

export async function runExecutionAndSync(options = {}) {
  const config = loadConfig(options.root);
  const repoDir = resolveWorkingRepo(config);
  const gitMeta = getGitMetadata(repoDir);
  const rag = new RagStore(config.rag.dbPath, config.rag);

  try {
    // 1. Execute tests (prefer repoDir if it has tests/config, otherwise fall back to workspace root automation/)
    const hasRepoTests =
      fs.existsSync(path.join(repoDir, "playwright.config.ts")) ||
      fs.existsSync(path.join(repoDir, "playwright.config.js")) ||
      fs.existsSync(path.join(repoDir, "pytest.ini")) ||
      fs.existsSync(path.join(repoDir, "pom.xml"));
    const execCwd = options.cwd || (hasRepoTests ? repoDir : config.root);

    const execOut = executeTestSuite({
      cwd: execCwd,
      testCmd: options.testCmd || config.automation.testCmd,
      resultsFile: options.resultsFile,
      ragStore: rag,
    });

    // 2. Analyze Root Cause (RCA) on failures
    const rcaFindings = analyzeFailures(execOut.results, { repoDir, ragStore: rag });
    const rcaByTc = new Map(rcaFindings.map((r) => [r.tcId, r]));

    // 3. Record execution history in SQLite (powers future flake detection)
    for (const r of execOut.results) {
      rag.recordExecution({
        tcId: r.tcId,
        jiraKey: r.jiraKey,
        status: r.status,
        durationMs: r.durationMs,
        gitCommit: gitMeta.commitSha,
        errorSignature: r.errorSummary,
        rcaCategory: rcaByTc.get(r.tcId)?.category || "",
      });
    }

    // 4. Update Jira tickets per Jira_Key (Resolved if all pass, Open/Reopen if any fail)
    const jiraGroups = new Map();
    for (const r of execOut.results) {
      if (!r.jiraKey) continue;
      if (!jiraGroups.has(r.jiraKey)) jiraGroups.set(r.jiraKey, { passed: 0, failed: 0, skipped: 0, rcaLines: [] });
      const g = jiraGroups.get(r.jiraKey);
      if (r.status === "PASS") g.passed++;
      else if (r.status === "FAIL") {
        g.failed++;
        const rca = rcaByTc.get(r.tcId);
        if (rca) g.rcaLines.push(`${r.tcId} [${rca.category}]: ${rca.suggestedFix}`);
      } else {
        g.skipped++;
      }
    }

    const jiraUpdates = [];
    if (config.jira.autoUpdate && !options.skipJiraUpdate) {
      for (const [issueKey, g] of jiraGroups.entries()) {
        const upd = await updateJiraIssueFromExecution(config.jira, {
          issueKey,
          ...g,
          gitCommit: gitMeta.commitSha,
          dryRun: Boolean(options.dryRunJira),
        });
        jiraUpdates.push(upd);
      }
    }

    // 5. Auto-update Excel sheet with execution results + RCA + Jira sync status
    const excelPath = options.excelPath || config.output.excelPath;
    const excel = updateExcelWithExecution(excelPath, execOut.results, rcaFindings, jiraUpdates, gitMeta);

    // 6. Generate HTML, Markdown, and JSON reports
    const tokenStats = rag.getStats();
    const reports = generateReports({
      reportsDir: options.reportsDir || config.output.reportsDir,
      results: execOut.results,
      rcaFindings,
      jiraUpdates,
      gitMeta,
      tokenStats,
    });

    // Write GitHub Actions Job Summary automatically when running inside GitHub Actions
    if (process.env.GITHUB_STEP_SUMMARY && fs.existsSync(reports.mdPath)) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${fs.readFileSync(reports.mdPath, "utf8")}\n`);
    }

    // 7. Send Group Notification if configured or requested
    const notifyConfig = { ...config.notify, enabled: options.notify ? true : config.notify.enabled };
    const notification = await sendGroupNotifications(notifyConfig, {
      summary: reports.summary,
      rcaFindings,
      gitMeta,
      reportPaths: reports,
    });

    return {
      command: execOut.command,
      exitCode: execOut.exitCode,
      summary: reports.summary,
      excel,
      rcaCount: rcaFindings.length,
      rcaFindings,
      jiraUpdates,
      reports,
      notification,
      tokenStats,
    };
  } finally {
    rag.close();
  }
}

export async function runFullPipeline(options = {}) {
  const git = await runGitSync(options);
  const index = runIndex(options);
  const jira = await runJiraSyncToExcel(options);
  const generated = runGenerateAutomation(options);
  const execution = await runExecutionAndSync(options);
  return { git, index, jira, generated, execution };
}
