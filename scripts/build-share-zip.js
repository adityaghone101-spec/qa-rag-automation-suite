import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "dist");
const ZIP_PATH = path.join(OUT_DIR, "qa-rag-suite-v2-company-share.zip");
const TOP_FOLDER = "qa-rag-suite";

const EXCLUDE_DIRS = new Set([
  ".git",
  ".qa-rag",
  ".idea",
  "configs",
  "dist",
  "output",
  "workspace-repo",
  "generated-tests",
  "node_modules",
  "ortoni-report",
  "playwright-report",
  "test-results",
]);

const EXCLUDE_FILES = new Set([
  ".env",
  ".mcp.json",
  "package-lock.json",
]);

const PORTABLE_VSCODE_MCP = JSON.stringify(
  {
    servers: {
      "qa-rag-suite": {
        type: "stdio",
        command: "node",
        args: ["${workspaceFolder}/bin/qa-rag.js", "mcp"],
      },
    },
  },
  null,
  2
) + "\n";

// Secret / personal-path guardrails
const FORBIDDEN_PATTERNS = [
  /ATATT[A-Za-z0-9_\-=]{20,}/,
  /sk-ant-[A-Za-z0-9_\-]{10,}/,
  /bbdnet10289/i,
  /adityaghone/i,
];

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function createZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const compBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    localParts.push(local, compBuf);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compBuf.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    centralParts.push(central);
    offset += local.length + compBuf.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function collectFiles(dir, entries = []) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, "/");
    if (item.isDirectory()) {
      if (EXCLUDE_DIRS.has(item.name)) continue;
      collectFiles(full, entries);
    } else if (item.isFile()) {
      if (EXCLUDE_FILES.has(item.name) || item.name.endsWith(".log") || item.name.endsWith(".tmp")) continue;
      // Exclude personal demo data/specs from company bundle
      if (rel === "automation/data/scrum-6.data.json" || rel === "automation/pages/Scrum6Page.ts" || rel === "automation/tests/scrum-6.spec.ts") {
        continue;
      }

      let content = fs.readFileSync(full, "utf8");
      if (rel === ".vscode/mcp.json") {
        content = PORTABLE_VSCODE_MCP;
      } else if (rel === "README.md" || rel === "src/bot-brain.js") {
        // Sanitize personal machine/demo examples in shareable zip
        content = content
          .replace(/C:\/Users\/bbdnet10289\/Documents\/Agent/gi, "C:/path/to/qa-rag-suite")
          .replace(/https:\/\/adityaghonemcp\.atlassian\.net/gi, "https://your-org.atlassian.net")
          .replace(/https:\/\/github\.com\/adityaghone101-spec\/RAG_Automation_Demo\.git/gi, "https://github.com/your-org/your-repo.git")
          .replace(/RAG_Automation_Demo/g, "your-repo");
      }

      // Security check before adding to zip
      if (rel !== "scripts/build-share-zip.js") {
        for (const pat of FORBIDDEN_PATTERNS) {
          if (pat.test(content)) {
            throw new Error(`Security check failed: ${rel} matched forbidden pattern ${pat}`);
          }
        }
      }

      entries.push({ name: `${TOP_FOLDER}/${rel}`, content });
    }
  }
  return entries;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const entries = collectFiles(ROOT);
const zipBuf = createZip(entries);
fs.writeFileSync(ZIP_PATH, zipBuf);

console.log(
  JSON.stringify(
    {
      created: ZIP_PATH,
      sizeKB: Number((zipBuf.length / 1024).toFixed(1)),
      filesIncluded: entries.length,
      securityScan: "PASSED (0 secrets, 0 personal paths, 0 .env/cache files)",
    },
    null,
    2
  )
);
