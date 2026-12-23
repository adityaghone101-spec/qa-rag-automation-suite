import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ENGINE_ROOT = path.resolve(__dirname, "..");

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function toBool(v, fallback = false) {
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(v).toLowerCase());
}

function toInt(v, fallback) {
  const n = Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(workspaceRoot = process.cwd()) {
  const root = path.resolve(workspaceRoot);
  const workspaceEnvPath = path.join(root, ".env");
  const hasWorkspaceEnv = root !== ENGINE_ROOT && fs.existsSync(workspaceEnvPath);
  // Isolate separate projects: if target project has its own .env, do NOT leak ENGINE_ROOT/.env into it
  const engineEnv = hasWorkspaceEnv ? {} : parseEnvFile(path.join(ENGINE_ROOT, ".env"));
  const workspaceEnv = root !== ENGINE_ROOT ? parseEnvFile(workspaceEnvPath) : {};
  const merged = { ...engineEnv, ...workspaceEnv, ...process.env };

  const resolveRel = (p, def) => {
    const val = p || def;
    return path.isAbsolute(val) ? val : path.resolve(root, val);
  };

  return {
    root,
    engineRoot: ENGINE_ROOT,
    git: {
      repoUrl: (merged.TARGET_REPO_URL || "").trim(),
      branch: (merged.TARGET_REPO_BRANCH || "main").trim(),
      repoDir: resolveRel(merged.TARGET_REPO_DIR, "./workspace-repo"),
    },
    jira: {
      baseUrl: (merged.JIRA_BASE_URL || "").trim().replace(/\/+$/, ""),
      email: (merged.JIRA_EMAIL || "").trim(),
      apiToken: (merged.JIRA_API_TOKEN || "").trim(),
      projectKey: (merged.JIRA_PROJECT_KEY || "SCRUM").trim(),
      jql: (merged.JIRA_JQL || "").trim(),
      acField: (merged.JIRA_AC_FIELD || "").trim(),
      autoUpdate: toBool(merged.JIRA_AUTO_UPDATE, true),
      transitionPass: (merged.JIRA_TRANSITION_PASS || "Done").trim(),
      transitionFail: (merged.JIRA_TRANSITION_FAIL || "To Do").trim(),
      createBugOnRegression: toBool(merged.JIRA_CREATE_BUG_ON_REGRESSION, false),
    },
    output: {
      excelPath: resolveRel(merged.EXCEL_OUTPUT_PATH, "./output/QA_Test_Cases.xlsx"),
      reportsDir: resolveRel(merged.REPORTS_DIR, "./output/reports"),
    },
    automation: {
      framework: (merged.TEST_FRAMEWORK || "playwright").trim().toLowerCase(),
      generatedTestsDir: resolveRel(merged.GENERATED_TESTS_DIR, "./automation"),
      testCmd: (merged.QA_RAG_TEST_CMD || "").trim(),
    },
    rag: {
      maxResponseTokens: toInt(merged.QA_RAG_MAX_RESPONSE_TOKENS, 1000),
      maxChunkTokens: toInt(merged.QA_RAG_MAX_CHUNK_TOKENS, 220),
      topK: toInt(merged.QA_RAG_TOP_K, 5),
      dbPath: resolveRel(merged.QA_RAG_DB_PATH, ".qa-rag/index.sqlite"),
    },
    llm: {
      provider: (merged.LLM_PROVIDER || "none").trim().toLowerCase(),
      anthropicApiKey: (merged.ANTHROPIC_API_KEY || "").trim(),
      openaiApiKey: (merged.OPENAI_API_KEY || "").trim(),
      ollamaBaseUrl: (merged.OLLAMA_BASE_URL || "http://localhost:11434").trim().replace(/\/+$/, ""),
      modelFast: (merged.LLM_MODEL_FAST || "gpt-4o-mini").trim(),
      modelSmart: (merged.LLM_MODEL_SMART || "gpt-4o").trim(),
    },
    notify: {
      enabled: toBool(merged.NOTIFY_ENABLED, false),
      onFailureOnly: toBool(merged.NOTIFY_ON_FAILURE_ONLY, false),
      teamsWebhookUrl: (merged.TEAMS_WEBHOOK_URL || "").trim(),
      slackWebhookUrl: (merged.SLACK_WEBHOOK_URL || "").trim(),
      groupWebhookUrl: (merged.GROUP_WEBHOOK_URL || "").trim(),
    },
  };
}

export function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(String(text).length / 4);
}
