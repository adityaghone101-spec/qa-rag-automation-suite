#!/usr/bin/env node
import { loadConfig } from "../src/config.js";
import { RagStore } from "../src/rag-index.js";
import { startMcpServer } from "../src/mcp-server.js";
import { initIdeSetup } from "../src/ide-setup.js";
import { getSmartSuggestions } from "../src/advisor.js";
import { startBotServer } from "../src/bot-server.js";
import {
  runExecutionAndSync,
  runFullPipeline,
  runGenerateAutomation,
  runGitSync,
  runIndex,
  runJiraSyncToExcel,
} from "../src/pipeline.js";

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const cur = argv[i];
    if (cur.startsWith("--")) {
      const key = cur.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(cur);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || "help";

  if (cmd === "mcp") {
    startMcpServer(args.root || process.cwd());
    return;
  }

  if (cmd === "bot") {
    const port = Number(args.port || 4310);
    const { url } = await startBotServer({ root: args.root || process.cwd(), port });
    console.log(`QA-RAG Setup & Workflow Bot Chatbox running at: ${url}`);
    console.log(`Open ${url} in your browser (press Ctrl+C to stop).`);
    return;
  }

  let output;
  if (cmd === "suggest") {
    output = getSmartSuggestions({ root: args.root, excelPath: args.excel });
  } else if (cmd === "init") {
    const setup = initIdeSetup(args.root || process.cwd());
    const indexed = runIndex({ root: args.root || process.cwd() });
    output = { setup, indexed, suggestions: getSmartSuggestions({ root: args.root || process.cwd() }).nextSteps.slice(0, 3) };
  } else if (cmd === "sync-git") {
    output = await runGitSync({ root: args.root, repoUrl: args.repo, branch: args.branch });
  } else if (cmd === "index") {
    output = runIndex({ root: args.root, targetDir: args.dir });
  } else if (cmd === "sync-jira") {
    const res = await runJiraSyncToExcel({
      root: args.root,
      jql: args.jql,
      issueKey: args.key,
      fromFile: args.file,
      excelPath: args.excel,
    });
    output = { ...res, nextSuggestions: getSmartSuggestions({ root: args.root, excelPath: args.excel }).nextSteps.slice(0, 3) };
  } else if (cmd === "generate-tests") {
    const res = runGenerateAutomation({
      root: args.root,
      framework: args.framework,
      outDir: args.out,
      excelPath: args.excel,
    });
    output = { ...res, nextSuggestions: getSmartSuggestions({ root: args.root, excelPath: args.excel }).nextSteps.slice(0, 3) };
  } else if (cmd === "run") {
    const res = await runExecutionAndSync({
      root: args.root,
      testCmd: args.cmd,
      resultsFile: args.results,
      excelPath: args.excel,
      dryRunJira: Boolean(args["dry-run-jira"]),
      skipJiraUpdate: Boolean(args["skip-jira"]),
      notify: Boolean(args.notify),
    });
    output = { ...res, nextSuggestions: getSmartSuggestions({ root: args.root, excelPath: args.excel }).nextSteps.slice(0, 3) };
  } else if (cmd === "pipeline") {
    output = await runFullPipeline({
      root: args.root,
      repoUrl: args.repo,
      branch: args.branch,
      jql: args.jql,
      issueKey: args.key,
      fromFile: args.file,
      framework: args.framework,
      testCmd: args.cmd,
      resultsFile: args.results,
      dryRunJira: Boolean(args["dry-run-jira"]),
      notify: Boolean(args.notify),
    });
  } else if (cmd === "stats") {
    const config = loadConfig(args.root);
    const rag = new RagStore(config.rag.dbPath, config.rag);
    const stats = rag.getStats();
    rag.close();
    output = { stats, suggestions: getSmartSuggestions({ root: args.root }).nextSteps.slice(0, 3) };
  } else {
    console.log(`QA-RAG Suite v2 — Low-Token Jira, Excel, Automation, RCA & CI/CD CLI

Usage:
  node bin/qa-rag.js bot [--port 4310]              # Launch Interactive Setup, PR/Merge & Claude Bot Chatbox
  node bin/qa-rag.js suggest                        # Auto-analyze state & suggest exact next commands
  node bin/qa-rag.js init [--root <project-dir>]    # Wire up Claude, IntelliJ IDEA & VS Code + index
  node bin/qa-rag.js sync-git [--repo <url>] [--branch main]
  node bin/qa-rag.js index [--dir <path>]
  node bin/qa-rag.js sync-jira [--jql "<JQL>" | --key SCRUM-1 | --file jira.json]
  node bin/qa-rag.js generate-tests [--framework playwright|pytest|junit|node-test]
  node bin/qa-rag.js run [--cmd "<test cmd>" | --results results.json] [--notify] [--dry-run-jira]
  node bin/qa-rag.js pipeline [--jql "<JQL>"] [--notify]
  node bin/qa-rag.js stats
  node bin/qa-rag.js mcp
`);
    return;
  }

  console.log(JSON.stringify(output, null, 2));
}

main().catch((err) => {
  console.error(JSON.stringify({ error: err.message }, null, 2));
  process.exit(1);
});
