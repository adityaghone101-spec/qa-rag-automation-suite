import fs from "node:fs";
import { estimateTokens } from "./config.js";

function adfToText(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(adfToText).filter(Boolean).join("\n");
  if (node.type === "text") return node.text || "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "listItem") return `- ${adfToText(node.content)}`;
  if (node.content) {
    const sep = ["paragraph", "heading", "bulletList", "orderedList", "blockquote"].includes(node.type) ? "\n" : "";
    return adfToText(node.content) + sep;
  }
  return "";
}

function buildAuthHeader(jiraConfig) {
  if (!jiraConfig.apiToken) return null;
  if (jiraConfig.email) {
    const encoded = Buffer.from(`${jiraConfig.email}:${jiraConfig.apiToken}`).toString("base64");
    return `Basic ${encoded}`;
  }
  return `Bearer ${jiraConfig.apiToken}`;
}

export function stripJiraIssue(raw, acField = "") {
  const f = raw.fields || raw;
  const description = typeof f.description === "string" ? f.description : adfToText(f.description).trim();
  const acRaw = acField && f[acField] ? f[acField] : f.acceptanceCriteria || "";
  const acceptanceCriteria = typeof acRaw === "string" ? acRaw.trim() : adfToText(acRaw).trim();

  const linkedIssues = Array.isArray(f.issuelinks)
    ? f.issuelinks
        .map((l) => {
          const target = l.outwardIssue || l.inwardIssue;
          if (!target) return null;
          return `${l.type?.name || "relates"}:${target.key}`;
        })
        .filter(Boolean)
    : [];

  return {
    key: raw.key || f.key || "LOCAL-1",
    type: f.issuetype?.name || f.type || "Story",
    status: f.status?.name || f.status || "Open",
    priority: f.priority?.name || f.priority || "Medium",
    summary: (f.summary || "").trim(),
    description: description.slice(0, 1800),
    acceptanceCriteria: acceptanceCriteria.slice(0, 1200),
    labels: Array.isArray(f.labels) ? f.labels : [],
    components: Array.isArray(f.components) ? f.components.map((c) => c.name || c) : [],
    linkedIssues,
    updated: f.updated || new Date().toISOString(),
  };
}

export async function fetchJiraIssues(jiraConfig, ragStore = null, options = {}) {
  // Offline / local JSON file support for testing without network
  if (options.fromFile) {
    const rawArr = JSON.parse(fs.readFileSync(options.fromFile, "utf8"));
    const list = Array.isArray(rawArr) ? rawArr : rawArr.issues || [rawArr];
    return list.map((raw) => {
      const rawTokens = estimateTokens(JSON.stringify(raw));
      const stripped = stripJiraIssue(raw, jiraConfig.acField);
      if (ragStore) ragStore.cacheJiraIssue(stripped, rawTokens);
      return stripped;
    });
  }

  if (!jiraConfig.baseUrl || !jiraConfig.apiToken) {
    throw new Error("Jira is not configured. Set JIRA_BASE_URL, JIRA_EMAIL, and JIRA_API_TOKEN in .env (or pass --file).");
  }

  const auth = buildAuthHeader(jiraConfig);
  const headers = {
    Authorization: auth,
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  const fields = [
    "summary",
    "description",
    "status",
    "priority",
    "issuetype",
    "labels",
    "components",
    "issuelinks",
    "updated",
  ];
  if (jiraConfig.acField) fields.push(jiraConfig.acField);

  // Single issue fetch
  if (options.issueKey) {
    const url = `${jiraConfig.baseUrl}/rest/api/3/issue/${encodeURIComponent(options.issueKey)}?fields=${fields.join(",")}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`Jira API error (${res.status}) for ${options.issueKey}: ${await res.text()}`);
    const raw = await res.json();
    const rawTokens = estimateTokens(JSON.stringify(raw));
    const stripped = stripJiraIssue(raw, jiraConfig.acField);
    if (ragStore) ragStore.cacheJiraIssue(stripped, rawTokens);
    return [stripped];
  }

  // Bulk JQL search with pagination (Jira Cloud /rest/api/3/search/jql with fallback to /rest/api/3/search)
  const jql =
    options.jql ||
    jiraConfig.jql ||
    `project = ${jiraConfig.projectKey} AND issuetype in (Story, Bug, Task) ORDER BY updated DESC`;
  const maxTotal = options.maxResults || 100;
  const issues = [];
  let nextPageToken = null;
  let startAt = 0;

  while (issues.length < maxTotal) {
    const batchSize = Math.min(50, maxTotal - issues.length);
    let data = null;

    // Try modern Jira Cloud /search/jql endpoint first
    const modernUrl = `${jiraConfig.baseUrl}/rest/api/3/search/jql`;
    const body = { jql, maxResults: batchSize, fields };
    if (nextPageToken) body.nextPageToken = nextPageToken;

    let res = await fetch(modernUrl, { method: "POST", headers, body: JSON.stringify(body) });
    if (res.status === 404 || res.status === 405) {
      // Fallback for Jira Server / older instances
      const legacyUrl = `${jiraConfig.baseUrl}/rest/api/2/search?jql=${encodeURIComponent(jql)}&startAt=${startAt}&maxResults=${batchSize}&fields=${fields.join(",")}`;
      res = await fetch(legacyUrl, { headers });
    }
    if (!res.ok) {
      throw new Error(`Jira search failed (${res.status}): ${await res.text()}`);
    }
    data = await res.json();
    const batch = data.issues || [];
    if (batch.length === 0) break;

    for (const raw of batch) {
      const rawTokens = estimateTokens(JSON.stringify(raw));
      const stripped = stripJiraIssue(raw, jiraConfig.acField);
      if (ragStore) ragStore.cacheJiraIssue(stripped, rawTokens);
      issues.push(stripped);
    }

    if (data.nextPageToken) {
      nextPageToken = data.nextPageToken;
    } else if (typeof data.total === "number" && issues.length < data.total) {
      startAt += batch.length;
    } else {
      break;
    }
  }

  return issues;
}

function buildAdfComment(text) {
  const paragraphs = String(text)
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .map((line) => ({
      type: "paragraph",
      content: [{ type: "text", text: line }],
    }));
  return {
    body: {
      type: "doc",
      version: 1,
      content: paragraphs.length > 0 ? paragraphs : [{ type: "paragraph", content: [{ type: "text", text: "QA update" }] }],
    },
  };
}

export async function updateJiraIssueFromExecution(jiraConfig, { issueKey, passed, failed, skipped, rcaLines, gitCommit, dryRun = false }) {
  const allPassed = failed === 0 && passed > 0;
  const targetTransition = allPassed ? jiraConfig.transitionPass : jiraConfig.transitionFail;
  const statusLabel = allPassed ? "RESOLVED / PASSED" : "OPEN / FAILED";

  const commentText = [
    `[QA-RAG Automated Execution Update] — ${statusLabel}`,
    `Commit: ${gitCommit || "local"} | Passed: ${passed} | Failed: ${failed} | Skipped: ${skipped}`,
    ...(rcaLines && rcaLines.length > 0 ? ["Root Cause Analysis:", ...rcaLines.map((l) => `- ${l}`)] : []),
  ].join("\n");

  if (dryRun || !jiraConfig.baseUrl || !jiraConfig.apiToken) {
    return {
      issueKey,
      updated: false,
      dryRun: true,
      intendedTransition: targetTransition,
      commentPreview: commentText,
    };
  }

  const auth = buildAuthHeader(jiraConfig);
  const headers = {
    Authorization: auth,
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  // 1. Post comment
  const commentUrl = `${jiraConfig.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`;
  const commentRes = await fetch(commentUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(buildAdfComment(commentText)),
  });
  const commentOk = commentRes.ok;

  // 2. Attempt status transition if configured
  let transitionedTo = null;
  if (targetTransition) {
    const transUrl = `${jiraConfig.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`;
    const transListRes = await fetch(transUrl, { headers });
    if (transListRes.ok) {
      const { transitions = [] } = await transListRes.json();
      const match = transitions.find(
        (t) =>
          t.name.toLowerCase() === targetTransition.toLowerCase() ||
          t.to?.name?.toLowerCase() === targetTransition.toLowerCase()
      );
      if (match) {
        const doRes = await fetch(transUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({ transition: { id: match.id } }),
        });
        if (doRes.ok) transitionedTo = match.name;
      }
    }
  }

  return {
    issueKey,
    updated: commentOk,
    transitionedTo,
    statusLabel,
  };
}
