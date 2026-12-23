import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { estimateTokens } from "./config.js";

const IGNORE_DIRS = new Set([
  ".git",
  ".qa-rag",
  "node_modules",
  "dist",
  "build",
  "coverage",
  "output",
  "test-results",
  "playwright-report",
  ".venv",
  "venv",
  "__pycache__",
  "target",
]);

const ALLOWED_EXTS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".jsx",
  ".py",
  ".java",
  ".kt",
  ".cs",
  ".feature",
  ".md",
  ".json",
  ".yaml",
  ".yml",
]);

function classifyFile(relPath) {
  const lower = relPath.toLowerCase();
  if (lower.includes("page") || lower.includes("pom") || lower.includes("locator")) return "page-object";
  if (lower.includes("spec.") || lower.includes("test.") || lower.includes("tests/") || lower.endsWith(".feature")) {
    return "test";
  }
  if (lower.endsWith(".md")) return "doc";
  return "source";
}

function sha256(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

function walkFiles(dir, baseDir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, baseDir, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!ALLOWED_EXTS.has(ext)) continue;
      const stat = fs.statSync(full);
      if (stat.size > 512 * 1024) continue; // skip huge generated files
      out.push({ full, rel: path.relative(baseDir, full).replace(/\\/g, "/"), mtimeMs: stat.mtimeMs });
    }
  }
  return out;
}

function chunkText(content, maxChunkTokens) {
  const maxChars = maxChunkTokens * 4;
  const lines = content.split(/\r?\n/);
  const chunks = [];
  let buf = [];
  let charCount = 0;
  let startLine = 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (charCount + line.length + 1 > maxChars && buf.length > 0) {
      chunks.push({
        startLine,
        endLine: i,
        text: buf.join("\n"),
      });
      // small 2-line overlap for continuity without wasting tokens
      const overlap = buf.slice(-2);
      buf = [...overlap, line];
      startLine = Math.max(1, i - overlap.length + 1);
      charCount = buf.join("\n").length;
    } else {
      buf.push(line);
      charCount += line.length + 1;
    }
  }
  if (buf.length > 0) {
    chunks.push({ startLine, endLine: lines.length, text: buf.join("\n") });
  }
  return chunks;
}

export class RagStore {
  constructor(dbPath, options = {}) {
    this.dbPath = dbPath;
    this.maxChunkTokens = options.maxChunkTokens || 220;
    this.maxResponseTokens = options.maxResponseTokens || 1000;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS files (
        rel_path TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        mtime_ms REAL NOT NULL,
        raw_tokens INTEGER NOT NULL,
        indexed_at TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
        rel_path,
        kind,
        line_range,
        content,
        tokenize = 'porter unicode61'
      );

      CREATE TABLE IF NOT EXISTS jira_cache (
        issue_key TEXT PRIMARY KEY,
        updated_at TEXT NOT NULL,
        raw_tokens INTEGER NOT NULL,
        stripped_tokens INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        cached_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS execution_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tc_id TEXT NOT NULL,
        jira_key TEXT,
        status TEXT NOT NULL,
        duration_ms INTEGER,
        git_commit TEXT,
        error_signature TEXT,
        rca_category TEXT,
        executed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS token_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operation TEXT NOT NULL,
        raw_tokens INTEGER NOT NULL,
        sent_tokens INTEGER NOT NULL,
        saved_tokens INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  recordTokenSavings(operation, rawTokens, sentTokens) {
    const saved = Math.max(0, rawTokens - sentTokens);
    this.db
      .prepare(
        "INSERT INTO token_ledger (operation, raw_tokens, sent_tokens, saved_tokens, created_at) VALUES (?, ?, ?, ?, ?)"
      )
      .run(operation, rawTokens, sentTokens, saved, new Date().toISOString());
  }

  indexDirectory(targetDir) {
    const absDir = path.resolve(targetDir);
    const files = walkFiles(absDir, absDir);
    const seen = new Set();

    const getFile = this.db.prepare("SELECT sha256 FROM files WHERE rel_path = ?");
    const upsertFile = this.db.prepare(`
      INSERT INTO files (rel_path, kind, sha256, mtime_ms, raw_tokens, indexed_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(rel_path) DO UPDATE SET
        kind = excluded.kind,
        sha256 = excluded.sha256,
        mtime_ms = excluded.mtime_ms,
        raw_tokens = excluded.raw_tokens,
        indexed_at = excluded.indexed_at
    `);
    const deleteChunks = this.db.prepare("DELETE FROM chunks_fts WHERE rel_path = ?");
    const insertChunk = this.db.prepare(
      "INSERT INTO chunks_fts (rel_path, kind, line_range, content) VALUES (?, ?, ?, ?)"
    );

    let indexed = 0;
    let skipped = 0;
    let totalChunks = 0;

    for (const f of files) {
      seen.add(f.rel);
      const content = fs.readFileSync(f.full, "utf8");
      const hash = sha256(content);
      const existing = getFile.get(f.rel);
      if (existing && existing.sha256 === hash) {
        skipped++;
        continue;
      }

      const kind = classifyFile(f.rel);
      const rawTokens = estimateTokens(content);
      const chunks = chunkText(content, this.maxChunkTokens);

      deleteChunks.run(f.rel);
      for (const c of chunks) {
        insertChunk.run(f.rel, kind, `L${c.startLine}-L${c.endLine}`, c.text);
        totalChunks++;
      }
      upsertFile.run(f.rel, kind, hash, f.mtimeMs, rawTokens, new Date().toISOString());
      indexed++;
    }

    // Remove deleted files
    const allStored = this.db.prepare("SELECT rel_path FROM files").all();
    const deleteFile = this.db.prepare("DELETE FROM files WHERE rel_path = ?");
    let removed = 0;
    for (const row of allStored) {
      if (!seen.has(row.rel_path)) {
        deleteChunks.run(row.rel_path);
        deleteFile.run(row.rel_path);
        removed++;
      }
    }

    return { targetDir: absDir, indexed, skipped, removed, totalChunks, totalFiles: files.length };
  }

  search(query, { topK = 5, kinds = null, maxTokens = this.maxResponseTokens } = {}) {
    const terms = String(query || "")
      .replace(/[^a-zA-Z0-9_\s-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2)
      .slice(0, 12);

    if (terms.length === 0) return { hits: [], usedTokens: 0, totalRepoTokens: 0 };

    const ftsQuery = terms.map((t) => `"${t}"`).join(" OR ");
    let sql = `
      SELECT rel_path, kind, line_range, content, bm25(chunks_fts) AS score
      FROM chunks_fts
      WHERE chunks_fts MATCH ?
    `;
    const params = [ftsQuery];
    if (Array.isArray(kinds) && kinds.length > 0) {
      sql += ` AND kind IN (${kinds.map(() => "?").join(",")})`;
      params.push(...kinds);
    }
    sql += ` ORDER BY score LIMIT ?`;
    params.push(topK * 2);

    let rows = [];
    try {
      rows = this.db.prepare(sql).all(...params);
    } catch {
      rows = [];
    }

    const hits = [];
    let usedTokens = 0;
    for (const r of rows) {
      if (hits.length >= topK) break;
      const tok = estimateTokens(r.content);
      if (usedTokens + tok > maxTokens && hits.length > 0) break;
      hits.push({
        path: r.rel_path,
        kind: r.kind,
        lineRange: r.line_range,
        snippet: r.content,
        tokens: tok,
      });
      usedTokens += tok;
    }

    const totalRepoTokens =
      this.db.prepare("SELECT COALESCE(SUM(raw_tokens), 0) AS total FROM files").get()?.total || 0;
    this.recordTokenSavings("rag_search", totalRepoTokens, usedTokens);

    return { hits, usedTokens, totalRepoTokens };
  }

  cacheJiraIssue(issue, rawTokens) {
    const payload = JSON.stringify(issue);
    const strippedTokens = estimateTokens(payload);
    this.db
      .prepare(
        `INSERT INTO jira_cache (issue_key, updated_at, raw_tokens, stripped_tokens, payload_json, cached_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(issue_key) DO UPDATE SET
           updated_at = excluded.updated_at,
           raw_tokens = excluded.raw_tokens,
           stripped_tokens = excluded.stripped_tokens,
           payload_json = excluded.payload_json,
           cached_at = excluded.cached_at`
      )
      .run(issue.key, issue.updated || "", rawTokens, strippedTokens, payload, new Date().toISOString());
    this.recordTokenSavings(`jira_strip:${issue.key}`, rawTokens, strippedTokens);
  }

  getCachedJiraIssue(issueKey) {
    const row = this.db.prepare("SELECT * FROM jira_cache WHERE issue_key = ?").get(issueKey);
    if (!row) return null;
    return { ...JSON.parse(row.payload_json), _cachedAt: row.cached_at };
  }

  recordExecution({ tcId, jiraKey, status, durationMs, gitCommit, errorSignature, rcaCategory }) {
    this.db
      .prepare(
        `INSERT INTO execution_history
         (tc_id, jira_key, status, duration_ms, git_commit, error_signature, rca_category, executed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        tcId,
        jiraKey || "",
        status,
        durationMs || 0,
        gitCommit || "",
        errorSignature || "",
        rcaCategory || "",
        new Date().toISOString()
      );
  }

  getFlakeScore(tcId) {
    const rows = this.db
      .prepare("SELECT status FROM execution_history WHERE tc_id = ? ORDER BY id DESC LIMIT 10")
      .all(tcId);
    if (rows.length < 2) return { runs: rows.length, transitions: 0, flakeRate: 0 };
    let transitions = 0;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].status !== rows[i - 1].status) transitions++;
    }
    return {
      runs: rows.length,
      transitions,
      flakeRate: Number((transitions / (rows.length - 1)).toFixed(2)),
    };
  }

  getStats() {
    const files = this.db.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(raw_tokens), 0) AS tokens FROM files").get();
    const jira = this.db.prepare("SELECT COUNT(*) AS count FROM jira_cache").get();
    const execs = this.db.prepare("SELECT COUNT(*) AS count FROM execution_history").get();
    const ledger = this.db
      .prepare(
        "SELECT COALESCE(SUM(raw_tokens), 0) AS raw, COALESCE(SUM(sent_tokens), 0) AS sent, COALESCE(SUM(saved_tokens), 0) AS saved FROM token_ledger"
      )
      .get();
    const savingsPct = ledger.raw > 0 ? Number(((ledger.saved / ledger.raw) * 100).toFixed(1)) : 0;
    return {
      indexedFiles: files.count,
      repoRawTokens: files.tokens,
      cachedJiraIssues: jira.count,
      recordedExecutions: execs.count,
      tokensRaw: ledger.raw,
      tokensSent: ledger.sent,
      tokensSaved: ledger.saved,
      savingsPercent: savingsPct,
    };
  }

  close() {
    this.db.close();
  }
}
