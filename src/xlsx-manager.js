import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

// ============================================================================
// Pure Node.js Zero-Dependency OOXML (.xlsx) Writer & Reader
// Produces real Microsoft Excel / LibreOffice / Google Sheets workbooks with:
//   - Sheet 1: Summary (KPI Dashboard)
//   - Sheet 2: TestCases (Styled headers, color-coded status, auto-filter)
//   - Sheet 3: RCA_History (Append-only Root Cause Analysis log)
// ============================================================================

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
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
    local.writeUInt16LE(8, 8); // deflate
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

function readZip(buffer) {
  const files = new Map();
  // Locate End of Central Directory (EOCD)
  let eocdPos = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65558); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos === -1) throw new Error("Invalid .xlsx (ZIP) archive");

  const cdCount = buffer.readUInt16LE(eocdPos + 10);
  let pos = buffer.readUInt32LE(eocdPos + 16);

  for (let i = 0; i < cdCount; i++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(pos + 10);
    const compSize = buffer.readUInt32LE(pos + 20);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localOffset = buffer.readUInt32LE(pos + 42);
    const name = buffer.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");

    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compData = buffer.subarray(dataStart, dataStart + compSize);
    const raw = method === 8 ? zlib.inflateRawSync(compData) : compData;
    files.set(name, raw.toString("utf8"));

    pos += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function escapeXml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
}

function unescapeXml(val) {
  return String(val ?? "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function colLetter(idx) {
  let s = "";
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function colIndexFromRef(ref) {
  const letters = ref.replace(/[0-9]/g, "");
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export const TEST_CASE_COLUMNS = [
  "TC_ID",
  "Jira_Key",
  "Story_Summary",
  "Title",
  "Category",
  "Priority",
  "Test_Type",
  "Preconditions",
  "Steps",
  "Expected_Result",
  "Automation_File",
  "Execution_Status",
  "Last_Run_At",
  "Duration_ms",
  "Git_Commit",
  "Failure_Summary",
  "RCA_Category",
  "RCA_Suggestion",
  "Jira_Sync_Status",
];

export const RCA_COLUMNS = [
  "Timestamp",
  "TC_ID",
  "Jira_Key",
  "Git_Commit",
  "RCA_Category",
  "Flake_Rate",
  "Suspected_Files",
  "Error_Summary",
  "Suggested_Fix",
];

// Style indices in styles.xml:
// 0 = default, 1 = header (dark navy bold white), 2 = PASS (green), 3 = FAIL (red), 4 = SKIPPED/FLAKY (amber), 5 = NOT_RUN (gray), 6 = KPI label bold
function statusStyleIndex(val) {
  const v = String(val || "").toUpperCase();
  if (v === "PASS" || v === "PASSED") return 2;
  if (v === "FAIL" || v === "FAILED") return 3;
  if (v === "SKIPPED" || v === "FLAKY" || v === "BLOCKED") return 4;
  if (v === "NOT_RUN" || v === "PENDING") return 5;
  return 0;
}

function buildSheetXml(rows, { colWidths = [], freezeHeader = true, autoFilter = false, statusColIndex = -1, kpiSheet = false } = {}) {
  const colsXml = colWidths.length
    ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";

  const viewsXml = freezeHeader
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;

  const rowXmls = rows.map((row, rIdx) => {
    const rNum = rIdx + 1;
    const cells = row.map((val, cIdx) => {
      const ref = `${colLetter(cIdx)}${rNum}`;
      let style = 0;
      if (rIdx === 0) style = 1;
      else if (kpiSheet && cIdx === 0) style = 6;
      else if (cIdx === statusColIndex) style = statusStyleIndex(val);

      if (typeof val === "number" && Number.isFinite(val)) {
        return `<c r="${ref}" s="${style}"><v>${val}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
    });
    return `<row r="${rNum}">${cells.join("")}</row>`;
  });

  const lastCol = rows[0]?.length ? colLetter(rows[0].length - 1) : "A";
  const filterXml = autoFilter && rows.length > 0 ? `<autoFilter ref="A1:${lastCol}${rows.length}"/>` : "";

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${viewsXml}
  ${colsXml}
  <sheetData>${rowXmls.join("")}</sheetData>
  ${filterXml}
</worksheet>`;
}

function buildStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF1E293B"/><name val="Calibri"/></font>
  </fonts>
  <fills count="7">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="7">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const strings = [];
  const siRegex = /<si[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRegex.exec(xml)) !== null) {
    const texts = [];
    const tRegex = /<t[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRegex.exec(m[1])) !== null) texts.push(unescapeXml(tm[1]));
    strings.push(texts.join(""));
  }
  return strings;
}

function parseSheetRows(sheetXml, sharedStrings = []) {
  if (!sheetXml) return [];
  const rows = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRegex.exec(sheetXml)) !== null) {
    const row = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cm;
    while ((cm = cellRegex.exec(rm[1])) !== null) {
      const attrs = cm[1];
      const inner = cm[2];
      const refMatch = attrs.match(/\br="([^"]+)"/);
      const typeMatch = attrs.match(/\bt="([^"]+)"/);
      const colIdx = refMatch ? colIndexFromRef(refMatch[1]) : row.length;
      const cellType = typeMatch ? typeMatch[1] : "";

      let val = "";
      if (cellType === "inlineStr") {
        const texts = [];
        const tRegex = /<t[^>]*>([\s\S]*?)<\/t>/g;
        let tm;
        while ((tm = tRegex.exec(inner)) !== null) texts.push(unescapeXml(tm[1]));
        val = texts.join("");
      } else if (cellType === "s") {
        const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
        const idx = vMatch ? Number.parseInt(vMatch[1], 10) : -1;
        val = sharedStrings[idx] ?? "";
      } else {
        const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
        val = vMatch ? unescapeXml(vMatch[1]) : "";
      }
      while (row.length < colIdx) row.push("");
      row[colIdx] = val;
    }
    rows.push(row);
  }
  return rows;
}

function rowsToObjects(rows, defaultHeaders) {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].length ? rows[0] : defaultHeaders;
  return rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = r[i] ?? "";
    });
    return obj;
  });
}

export function readExcelWorkbook(xlsxPath) {
  if (!fs.existsSync(xlsxPath)) {
    return { testCases: [], rcaHistory: [] };
  }
  const files = readZip(fs.readFileSync(xlsxPath));
  const sharedStrings = parseSharedStrings(files.get("xl/sharedStrings.xml"));
  const tcRows = parseSheetRows(files.get("xl/worksheets/sheet2.xml"), sharedStrings);
  const rcaRows = parseSheetRows(files.get("xl/worksheets/sheet3.xml"), sharedStrings);
  return {
    testCases: rowsToObjects(tcRows, TEST_CASE_COLUMNS),
    rcaHistory: rowsToObjects(rcaRows, RCA_COLUMNS),
  };
}

export function writeExcelWorkbook(xlsxPath, { testCases = [], rcaHistory = [], meta = {} }) {
  fs.mkdirSync(path.dirname(xlsxPath), { recursive: true });

  const total = testCases.length;
  const passed = testCases.filter((t) => String(t.Execution_Status).toUpperCase() === "PASS").length;
  const failed = testCases.filter((t) => String(t.Execution_Status).toUpperCase() === "FAIL").length;
  const skipped = testCases.filter((t) => ["SKIPPED", "FLAKY", "BLOCKED"].includes(String(t.Execution_Status).toUpperCase())).length;
  const notRun = total - passed - failed - skipped;
  const automated = testCases.filter((t) => Boolean(t.Automation_File && t.Automation_File.trim())).length;
  const passRate = passed + failed > 0 ? `${((passed / (passed + failed)) * 100).toFixed(1)}%` : "N/A";
  const autoRate = total > 0 ? `${((automated / total) * 100).toFixed(1)}%` : "0%";

  const summaryRows = [
    ["Metric", "Value"],
    ["Last Updated (UTC)", new Date().toISOString()],
    ["Git Branch", meta.branch || "local"],
    ["Git Commit", meta.commitSha || "local"],
    ["Total Test Cases", total],
    ["Passed", passed],
    ["Failed", failed],
    ["Skipped / Flaky", skipped],
    ["Not Run", notRun],
    ["Pass Rate (Executed)", passRate],
    ["Automated Test Cases", `${automated} (${autoRate})`],
    ["Total RCA Entries Logged", rcaHistory.length],
  ];

  const tcRows = [
    TEST_CASE_COLUMNS,
    ...testCases.map((tc) => TEST_CASE_COLUMNS.map((col) => tc[col] ?? "")),
  ];

  const rcaRows = [
    RCA_COLUMNS,
    ...rcaHistory.map((r) => RCA_COLUMNS.map((col) => r[col] ?? "")),
  ];

  const sheet1 = buildSheetXml(summaryRows, { colWidths: [28, 36], freezeHeader: true, kpiSheet: true });
  const sheet2 = buildSheetXml(tcRows, {
    colWidths: [14, 14, 28, 32, 14, 10, 10, 26, 42, 34, 28, 16, 22, 12, 12, 36, 20, 40, 18],
    freezeHeader: true,
    autoFilter: true,
    statusColIndex: TEST_CASE_COLUMNS.indexOf("Execution_Status"),
  });
  const sheet3 = buildSheetXml(rcaRows, {
    colWidths: [22, 14, 14, 12, 22, 12, 30, 42, 46],
    freezeHeader: true,
    autoFilter: true,
  });

  const zipBuffer = createZip([
    {
      name: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    },
    {
      name: "_rels/.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Summary" sheetId="1" r:id="rId1"/>
    <sheet name="TestCases" sheetId="2" r:id="rId2"/>
    <sheet name="RCA_History" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    { name: "xl/styles.xml", content: buildStylesXml() },
    { name: "xl/worksheets/sheet1.xml", content: sheet1 },
    { name: "xl/worksheets/sheet2.xml", content: sheet2 },
    { name: "xl/worksheets/sheet3.xml", content: sheet3 },
  ]);

  const tmpPath = `${xlsxPath}.tmp`;
  fs.writeFileSync(tmpPath, zipBuffer);
  let savedPath = xlsxPath;
  let lockWarning = null;
  try {
    fs.renameSync(tmpPath, xlsxPath);
  } catch (err) {
    if (err && (err.code === "EBUSY" || err.code === "EPERM" || err.code === "EACCES")) {
      const ts = new Date().toISOString().replace(/[:.]/g, "-");
      const parsed = path.parse(xlsxPath);
      savedPath = path.join(parsed.dir, `${parsed.name}_${ts}${parsed.ext}`);
      fs.renameSync(tmpPath, savedPath);
      lockWarning = `${path.basename(xlsxPath)} is currently open in Excel. Close Excel to update it in place; saved updated workbook to ${savedPath}`;
    } else {
      throw err;
    }
  }

  return { xlsxPath: savedPath, total, passed, failed, skipped, notRun, passRate, ...(lockWarning ? { lockWarning } : {}) };
}

export function mergeTestCasesIntoExcel(xlsxPath, incomingCases, meta = {}) {
  const existing = readExcelWorkbook(xlsxPath);
  const byId = new Map(existing.testCases.map((tc) => [tc.TC_ID, tc]));
  let added = 0;
  let updated = 0;

  for (const tc of incomingCases) {
    if (byId.has(tc.TC_ID)) {
      const prev = byId.get(tc.TC_ID);
      byId.set(tc.TC_ID, {
        ...prev,
        ...tc,
        // Preserve execution columns unless explicitly supplied
        Execution_Status: tc.Execution_Status || prev.Execution_Status || "NOT_RUN",
        Last_Run_At: prev.Last_Run_At || "",
        Duration_ms: prev.Duration_ms || "",
        Git_Commit: prev.Git_Commit || "",
        Failure_Summary: prev.Failure_Summary || "",
        RCA_Category: prev.RCA_Category || "",
        RCA_Suggestion: prev.RCA_Suggestion || "",
        Jira_Sync_Status: prev.Jira_Sync_Status || "",
      });
      updated++;
    } else {
      byId.set(tc.TC_ID, {
        Execution_Status: "NOT_RUN",
        Last_Run_At: "",
        Duration_ms: "",
        Git_Commit: "",
        Failure_Summary: "",
        RCA_Category: "",
        RCA_Suggestion: "",
        Jira_Sync_Status: "",
        ...tc,
      });
      added++;
    }
  }

  const merged = Array.from(byId.values());
  const summary = writeExcelWorkbook(xlsxPath, {
    testCases: merged,
    rcaHistory: existing.rcaHistory,
    meta,
  });
  return { ...summary, added, updated };
}

export function updateExcelWithExecution(xlsxPath, results, rcaFindings = [], jiraUpdates = [], meta = {}) {
  const existing = readExcelWorkbook(xlsxPath);
  const rcaByTc = new Map(rcaFindings.map((r) => [r.tcId, r]));
  const jiraByKey = new Map(jiraUpdates.map((j) => [j.issueKey, j]));
  const now = new Date().toISOString();

  const byId = new Map(existing.testCases.map((tc) => [tc.TC_ID, tc]));
  let updatedCount = 0;

  for (const res of results) {
    const tc = byId.get(res.tcId) || {
      TC_ID: res.tcId,
      Jira_Key: res.jiraKey || "",
      Story_Summary: "",
      Title: res.title || res.tcId,
      Category: "Automated",
      Priority: "P1",
      Test_Type: "E2E",
      Preconditions: "",
      Steps: "",
      Expected_Result: "",
      Automation_File: res.file || "",
    };

    const rca = rcaByTc.get(res.tcId);
    const jSync = jiraByKey.get(tc.Jira_Key || res.jiraKey);

    tc.Execution_Status = res.status;
    tc.Last_Run_At = now;
    tc.Duration_ms = String(res.durationMs ?? 0);
    tc.Git_Commit = meta.commitSha || "local";
    tc.Failure_Summary = res.status === "PASS" ? "" : (res.errorSummary || "").slice(0, 400);
    tc.RCA_Category = res.status === "PASS" ? "" : (rca?.category || "");
    tc.RCA_Suggestion = res.status === "PASS" ? "" : (rca?.suggestedFix || "");
    if (jSync) {
      tc.Jira_Sync_Status = jSync.updated
        ? `Synced (${jSync.transitionedTo || jSync.statusLabel})`
        : jSync.dryRun
        ? `Dry-Run (${jSync.intendedTransition})`
        : "Sync Failed";
    }
    if (res.file && !tc.Automation_File) tc.Automation_File = res.file;

    byId.set(tc.TC_ID, tc);
    updatedCount++;
  }

  const newRcaRows = rcaFindings.map((r) => ({
    Timestamp: now,
    TC_ID: r.tcId,
    Jira_Key: r.jiraKey || "",
    Git_Commit: meta.commitSha || "local",
    RCA_Category: r.category,
    Flake_Rate: String(r.flakeRate ?? 0),
    Suspected_Files: (r.suspectedFiles || []).join(", "),
    Error_Summary: (r.errorSummary || "").slice(0, 300),
    Suggested_Fix: r.suggestedFix || "",
  }));

  const summary = writeExcelWorkbook(xlsxPath, {
    testCases: Array.from(byId.values()),
    rcaHistory: [...existing.rcaHistory, ...newRcaRows],
    meta,
  });

  return { ...summary, updatedCount };
}
