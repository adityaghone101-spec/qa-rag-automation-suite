import readline from "node:readline";
import { loadConfig } from "./config.js";
import { RagStore } from "./rag-index.js";
import { getSmartSuggestions } from "./advisor.js";
import {
  runExecutionAndSync,
  runFullPipeline,
  runGenerateAutomation,
  runGitSync,
  runIndex,
  runJiraSyncToExcel,
} from "./pipeline.js";

const TOOLS = [
  {
    name: "rag_search",
    description: "Search indexed codebase/tests/page objects with a strict low-token budget.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search keywords (story summary, component, locator, or test name)." },
        topK: { type: "number", description: "Max chunks to return (default 5)." },
      },
      required: ["query"],
    },
  },
  {
    name: "git_sync",
    description: "Clone or pull the latest branch from TARGET_REPO_URL before indexing and running tests.",
    inputSchema: {
      type: "object",
      properties: {
        repoUrl: { type: "string" },
        branch: { type: "string" },
      },
    },
  },
  {
    name: "jira_sync_to_excel",
    description: "Fetch Jira stories/tickets (stripped for minimum tokens), generate deduplicated test cases, and write/update the Excel workbook (.xlsx).",
    inputSchema: {
      type: "object",
      properties: {
        jql: { type: "string", description: "Optional JQL override." },
        issueKey: { type: "string", description: "Optional single Jira issue key (e.g. SCRUM-12)." },
        fromFile: { type: "string", description: "Optional local Jira JSON file for offline mode." },
      },
    },
  },
  {
    name: "generate_automation",
    description: "Generate automated test specs (Playwright, Pytest, JUnit, or node-test) linked to TC_ID and Jira keys from the Excel sheet.",
    inputSchema: {
      type: "object",
      properties: {
        framework: { type: "string", enum: ["playwright", "pytest", "junit", "node-test"] },
      },
    },
  },
  {
    name: "run_and_sync_all",
    description: "Execute automated tests, auto-update the Excel sheet, run Root Cause Analysis (RCA), update Jira (Resolved/Open), generate HTML/MD reports, and optionally notify group.",
    inputSchema: {
      type: "object",
      properties: {
        testCmd: { type: "string" },
        resultsFile: { type: "string" },
        dryRunJira: { type: "boolean" },
        notify: { type: "boolean" },
      },
    },
  },
  {
    name: "qa_suggest_next",
    description: "Automatically inspect workspace, Jira, Excel, and RCA state and suggest exact next actions and commands.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "token_stats",
    description: "Show local RAG index size, cached Jira issues, and exact token savings percentage.",
    inputSchema: { type: "object", properties: {} },
  },
];

async function handleToolCall(name, args = {}, workspaceRoot = process.cwd()) {
  const config = loadConfig(workspaceRoot);
  if (name === "rag_search") {
    const rag = new RagStore(config.rag.dbPath, config.rag);
    try {
      return rag.search(args.query, { topK: args.topK || config.rag.topK, maxTokens: config.rag.maxResponseTokens });
    } finally {
      rag.close();
    }
  }
  if (name === "git_sync") return runGitSync({ root: workspaceRoot, ...args });
  if (name === "jira_sync_to_excel") return runJiraSyncToExcel({ root: workspaceRoot, ...args });
  if (name === "generate_automation") return runGenerateAutomation({ root: workspaceRoot, ...args });
  if (name === "run_and_sync_all") return runExecutionAndSync({ root: workspaceRoot, ...args });
  if (name === "qa_suggest_next") return getSmartSuggestions({ root: workspaceRoot });
  if (name === "token_stats") {
    const rag = new RagStore(config.rag.dbPath, config.rag);
    try {
      return rag.getStats();
    } finally {
      rag.close();
    }
  }
  throw new Error(`Unknown tool: ${name}`);
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

export function startMcpServer(workspaceRoot = process.cwd()) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let req;
    try {
      req = JSON.parse(trimmed);
    } catch {
      return;
    }

    const { id, method, params } = req;
    if (method === "notifications/initialized") return;

    try {
      if (method === "initialize") {
        send({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: { name: "qa-rag-suite", version: "2.0.0" },
          },
        });
      } else if (method === "tools/list") {
        send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      } else if (method === "tools/call") {
        const data = await handleToolCall(params?.name, params?.arguments || {}, workspaceRoot);
        send({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] },
        });
      } else if (id !== undefined) {
        send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
      }
    } catch (err) {
      if (id !== undefined) {
        send({ jsonrpc: "2.0", id, error: { code: -32000, message: err.message } });
      }
    }
  });
}
