import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function runGit(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function hasGitCli() {
  try {
    execFileSync("git", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function extractZipToDir(buffer, destDir) {
  let eocdPos = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65558); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos === -1) throw new Error("Invalid ZIP archive from GitHub");

  const cdCount = buffer.readUInt16LE(eocdPos + 10);
  let pos = buffer.readUInt32LE(eocdPos + 16);
  let extracted = 0;

  for (let i = 0; i < cdCount; i++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(pos + 10);
    const compSize = buffer.readUInt32LE(pos + 20);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localOffset = buffer.readUInt32LE(pos + 42);
    const rawName = buffer.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");

    // Strip top-level GitHub archive folder (e.g. "Repo-main/")
    const slashIdx = rawName.indexOf("/");
    const relName = slashIdx >= 0 ? rawName.slice(slashIdx + 1) : rawName;

    if (relName && !relName.endsWith("/")) {
      const localNameLen = buffer.readUInt16LE(localOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const compData = buffer.subarray(dataStart, dataStart + compSize);
      const fileBuf = method === 8 ? zlib.inflateRawSync(compData) : compData;

      const outPath = path.resolve(destDir, relName);
      if (outPath.startsWith(path.resolve(destDir))) {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, fileBuf);
        extracted++;
      }
    }

    pos += 46 + nameLen + extraLen + commentLen;
  }
  return extracted;
}

async function syncViaGitHubArchive({ repoUrl, absDir, branch }) {
  const m = repoUrl.match(/github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/i);
  if (!m) {
    throw new Error("Git CLI is not installed on PATH. Install Git for Windows (https://git-scm.com/download/win) or use a GitHub HTTPS URL.");
  }
  const [, owner, repo] = m;
  const branchesToTry = branch ? [branch, branch === "main" ? "master" : "main"] : ["main", "master"];
  let usedBranch = null;
  let zipBuf = null;

  for (const b of branchesToTry) {
    const zipUrl = `https://codeload.github.com/${owner}/${repo}/zip/refs/heads/${encodeURIComponent(b)}`;
    const res = await fetch(zipUrl, { headers: { "User-Agent": "qa-rag-suite" } });
    if (res.ok) {
      usedBranch = b;
      zipBuf = Buffer.from(await res.arrayBuffer());
      break;
    }
  }
  if (!zipBuf) {
    throw new Error(`Could not download GitHub archive for ${owner}/${repo} (branches tried: ${branchesToTry.join(", ")}). If private, install Git CLI or configure a GitHub token.`);
  }

  fs.rmSync(absDir, { recursive: true, force: true });
  fs.mkdirSync(absDir, { recursive: true });
  const filesExtracted = extractZipToDir(zipBuf, absDir);

  let commitSha = "github-zip";
  let lastCommitMsg = `Synced ${owner}/${repo}@${usedBranch} via GitHub archive`;
  try {
    const apiRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${encodeURIComponent(usedBranch)}`, {
      headers: { "User-Agent": "qa-rag-suite", Accept: "application/vnd.github+json" },
    });
    if (apiRes.ok) {
      const c = await apiRes.json();
      commitSha = (c.sha || "").slice(0, 7) || commitSha;
      lastCommitMsg = c.commit?.message?.split(/\r?\n/)[0] || lastCommitMsg;
    }
  } catch {
    // Non-fatal metadata fetch
  }

  return {
    synced: true,
    mode: "github-archive-fallback",
    repoDir: absDir,
    branch: usedBranch,
    commitSha,
    lastCommitMsg,
    filesExtracted,
  };
}

export function isGitRepo(dir) {
  return fs.existsSync(path.join(dir, ".git"));
}

export async function syncLatestRepo({ repoUrl, targetDir, branch = "main", depth = 50 }) {
  const absDir = path.resolve(targetDir);
  if (!repoUrl && !isGitRepo(absDir)) {
    return {
      synced: false,
      mode: "skipped",
      repoDir: absDir,
      branch,
      commitSha: "local",
      message: "No TARGET_REPO_URL configured and target directory is not a git repo.",
    };
  }

  if (!hasGitCli()) {
    return syncViaGitHubArchive({ repoUrl, absDir, branch });
  }

  let mode = "pull";
  if (!isGitRepo(absDir)) {
    fs.mkdirSync(path.dirname(absDir), { recursive: true });
    const cloneArgs = ["clone", "--depth", String(depth)];
    if (branch) cloneArgs.push("--branch", branch);
    cloneArgs.push(repoUrl, absDir);
    runGit(cloneArgs, path.dirname(absDir));
    mode = "clone";
  } else {
    runGit(["fetch", "origin", "--prune"], absDir);
    if (branch) {
      try {
        runGit(["checkout", branch], absDir);
      } catch {
        runGit(["checkout", "-b", branch, `origin/${branch}`], absDir);
      }
      runGit(["pull", "--ff-only", "origin", branch], absDir);
    } else {
      runGit(["pull", "--ff-only"], absDir);
    }
  }

  const commitSha = runGit(["rev-parse", "--short", "HEAD"], absDir);
  const currentBranch = runGit(["rev-parse", "--abbrev-ref", "HEAD"], absDir);
  const lastCommitMsg = runGit(["log", "-1", "--pretty=%s"], absDir);

  return {
    synced: true,
    mode,
    repoDir: absDir,
    branch: currentBranch,
    commitSha,
    lastCommitMsg,
  };
}

export function getGitMetadata(dir) {
  const absDir = path.resolve(dir);
  if (!isGitRepo(absDir)) {
    return { isRepo: false, branch: "local", commitSha: "local", recentCommits: [] };
  }
  try {
    const branch = runGit(["rev-parse", "--abbrev-ref", "HEAD"], absDir);
    const commitSha = runGit(["rev-parse", "--short", "HEAD"], absDir);
    const rawLog = runGit(
      ["log", "-n", "10", "--pretty=format:%h|%an|%ad|%s", "--date=short"],
      absDir
    );
    const recentCommits = rawLog
      ? rawLog.split(/\r?\n/).map((line) => {
          const [sha, author, date, ...msgParts] = line.split("|");
          return { sha, author, date, message: msgParts.join("|") };
        })
      : [];
    return { isRepo: true, branch, commitSha, recentCommits };
  } catch {
    return { isRepo: false, branch: "local", commitSha: "local", recentCommits: [] };
  }
}

export function getRecentChangedFiles(dir, commitCount = 5) {
  const absDir = path.resolve(dir);
  if (!isGitRepo(absDir)) return [];
  try {
    const out = runGit(
      ["log", `-n`, String(commitCount), "--name-only", "--pretty=format:COMMIT:%h:%s"],
      absDir
    );
    const entries = [];
    let current = null;
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("COMMIT:")) {
        const [, sha, ...msg] = trimmed.split(":");
        current = { sha, message: msg.join(":"), files: [] };
        entries.push(current);
      } else if (current) {
        current.files.push(trimmed);
      }
    }
    return entries;
  } catch {
    return [];
  }
}
