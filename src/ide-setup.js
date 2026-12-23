import fs from "node:fs";
import path from "node:path";
import { ENGINE_ROOT } from "./config.js";

function toForwardSlashes(p) {
  return path.resolve(p).replace(/\\/g, "/");
}

function getServerSpec(targetRoot = null) {
  const binPath = toForwardSlashes(path.join(ENGINE_ROOT, "bin", "qa-rag.js"));
  const nodePath = toForwardSlashes(process.execPath);
  const rootArgs = targetRoot && path.resolve(targetRoot) !== ENGINE_ROOT ? ["--root", toForwardSlashes(targetRoot)] : [];
  return {
    nodePath,
    binPath,
    // Standard MCP server definition (Claude Code, Claude Desktop, IntelliJ IDEA, Cursor)
    mcpServersFormat: {
      mcpServers: {
        "qa-rag-suite": {
          command: nodePath,
          args: [binPath, "mcp", ...rootArgs],
        },
      },
    },
    // VS Code native .vscode/mcp.json format
    vscodeFormat: {
      servers: {
        "qa-rag-suite": {
          type: "stdio",
          command: nodePath,
          args: [binPath, "mcp", ...rootArgs],
        },
      },
    },
  };
}

const LOW_TOKEN_GUIDELINES = `# QA-RAG Suite — Low-Token Agent Rules

Always minimize token usage when planning, automating, or triaging tests:
1. Call \`rag_search\` instead of reading entire directories or large files.
2. Call \`jira_sync_to_excel\` instead of fetching raw Jira payloads — it strips 90%+ noise and writes/updates \`output/QA_Test_Cases.xlsx\`.
3. Call \`generate_automation\` to scaffold Playwright / Pytest / JUnit tests tagged with \`[TC_ID] [JIRA_KEY]\`.
4. Call \`run_and_sync_all\` to execute tests, auto-update Excel, run Root Cause Analysis (RCA), update Jira (Resolved/Open), generate HTML/MD reports, and notify the group.
5. Call \`token_stats\` to monitor cumulative token savings.
`;

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function ensureGitignore(rootDir) {
  const gitignorePath = path.join(rootDir, ".gitignore");
  const entries = [".qa-rag/", ".env", "output/"];
  let content = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, "utf8") : "";
  let changed = false;
  for (const e of entries) {
    if (!content.split(/\r?\n/).some((l) => l.trim() === e)) {
      content = `${content.trimEnd()}\n${e}\n`;
      changed = true;
    }
  }
  if (changed) fs.writeFileSync(gitignorePath, content.replace(/^\n+/, ""), "utf8");
}

export function initIdeSetup(targetRoot = process.cwd()) {
  const root = path.resolve(targetRoot);
  fs.mkdirSync(root, { recursive: true });
  const spec = getServerSpec(root);
  const created = [];

  // 0. If attaching to a separate project, drop a clean .env.example (never copy engine .env secrets!)
  if (root !== ENGINE_ROOT) {
    const engineExample = path.join(ENGINE_ROOT, ".env.example");
    const targetExample = path.join(root, ".env.example");
    if (fs.existsSync(engineExample) && !fs.existsSync(targetExample)) {
      fs.copyFileSync(engineExample, targetExample);
      created.push(targetExample);
    }
  }

  // 1. VS Code (.vscode/mcp.json)
  const vscodeMcp = path.join(root, ".vscode", "mcp.json");
  writeJson(vscodeMcp, spec.vscodeFormat);
  created.push(vscodeMcp);

  // 2. Claude Code (.mcp.json + CLAUDE.md)
  const claudeCodeMcp = path.join(root, ".mcp.json");
  writeJson(claudeCodeMcp, spec.mcpServersFormat);
  created.push(claudeCodeMcp);

  const claudeMd = path.join(root, "CLAUDE.md");
  if (!fs.existsSync(claudeMd)) {
    fs.writeFileSync(claudeMd, LOW_TOKEN_GUIDELINES, "utf8");
    created.push(claudeMd);
  }

  // 3. IntelliJ IDEA (.idea/mcp-qa-rag.json + .junie/guidelines.md)
  const intellijMcp = path.join(root, ".idea", "mcp-qa-rag.json");
  writeJson(intellijMcp, spec.mcpServersFormat);
  created.push(intellijMcp);

  const junieMd = path.join(root, ".junie", "guidelines.md");
  fs.mkdirSync(path.dirname(junieMd), { recursive: true });
  if (!fs.existsSync(junieMd)) {
    fs.writeFileSync(junieMd, LOW_TOKEN_GUIDELINES, "utf8");
    created.push(junieMd);
  }

  // 4. Standalone shareable configs (Claude Desktop, IntelliJ, VS Code, Claude Code)
  const configsDir = path.join(root, "configs");
  writeJson(path.join(configsDir, "claude-desktop.json"), spec.mcpServersFormat);
  writeJson(path.join(configsDir, "claude-code.mcp.json"), spec.mcpServersFormat);
  writeJson(path.join(configsDir, "intellij-mcp.json"), spec.mcpServersFormat);
  writeJson(path.join(configsDir, "vscode-mcp.json"), spec.vscodeFormat);
  created.push(
    path.join(configsDir, "claude-desktop.json"),
    path.join(configsDir, "claude-code.mcp.json"),
    path.join(configsDir, "intellij-mcp.json"),
    path.join(configsDir, "vscode-mcp.json")
  );

  ensureGitignore(root);

  return {
    targetRoot: root,
    nodePath: spec.nodePath,
    binPath: spec.binPath,
    created,
    intellijAndClaudeDesktopJson: spec.mcpServersFormat,
  };
}
