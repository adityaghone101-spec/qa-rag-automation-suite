import fs from "node:fs";
import path from "node:path";

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function generateReports({ reportsDir, results, rcaFindings, jiraUpdates = [], gitMeta = {}, tokenStats = null }) {
  fs.mkdirSync(reportsDir, { recursive: true });

  const total = results.length;
  const passed = results.filter((r) => r.status === "PASS").length;
  const failed = results.filter((r) => r.status === "FAIL").length;
  const skipped = results.filter((r) => r.status === "SKIPPED" || r.status === "FLAKY").length;
  const passRate = total > 0 ? ((passed / total) * 100).toFixed(1) : "0.0";
  const generatedAt = new Date().toISOString();

  // 1. JSON Report
  const jsonPath = path.join(reportsDir, "latest-report.json");
  const payload = { generatedAt, gitMeta, summary: { total, passed, failed, skipped, passRate }, results, rcaFindings, jiraUpdates, tokenStats };
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2), "utf8");

  // 2. Markdown Report (great for GitHub Actions $GITHUB_STEP_SUMMARY & PR comments)
  const mdLines = [
    `# QA-RAG Automated Execution & RCA Report`,
    ``,
    `- **Generated:** ${generatedAt}`,
    `- **Git:** \`${gitMeta.branch || "local"}\` @ \`${gitMeta.commitSha || "local"}\``,
    `- **Summary:** **${passed}/${total} Passed** (${passRate}%) | Failed: **${failed}** | Skipped/Flaky: **${skipped}**`,
    ...(tokenStats
      ? [`- **Token Efficiency:** Saved **${tokenStats.tokensSaved.toLocaleString()}** tokens (${tokenStats.savingsPercent}% reduction)`]
      : []),
    ``,
    `## Execution Results`,
    `| TC_ID | Jira | Status | Duration (ms) | Failure / RCA |`,
    `|---|---|---|---|---|`,
    ...results.map((r) => {
      const rca = rcaFindings.find((x) => x.tcId === r.tcId);
      const detail = r.status === "PASS" ? "OK" : `${rca ? `[${rca.category}] ` : ""}${(r.errorSummary || "").slice(0, 120)}`;
      return `| ${r.tcId} | ${r.jiraKey || "-"} | **${r.status}** | ${r.durationMs || 0} | ${detail.replace(/\|/g, "\\|")} |`;
    }),
  ];

  if (rcaFindings.length > 0) {
    mdLines.push(
      ``,
      `## Root Cause Analysis (RCA)`,
      ...rcaFindings.map(
        (r) =>
          `- **${r.tcId}** (${r.jiraKey || "N/A"}) — \`${r.category}\` (Flake: ${r.flakeRate}): ${r.suggestedFix}${
            r.suspectedFiles.length ? ` | Suspected: \`${r.suspectedFiles.join(", ")}\`` : ""
          }`
      )
    );
  }

  if (jiraUpdates.length > 0) {
    mdLines.push(
      ``,
      `## Jira Auto-Sync`,
      ...jiraUpdates.map(
        (j) =>
          `- **${j.issueKey}**: ${
            j.updated ? `Updated → ${j.transitionedTo || j.statusLabel}` : j.dryRun ? `Dry-Run (would transition to ${j.intendedTransition})` : "Failed"
          }`
      )
    );
  }

  const mdPath = path.join(reportsDir, "latest-report.md");
  fs.writeFileSync(mdPath, mdLines.join("\n"), "utf8");

  // 3. Standalone Styled HTML Report
  const htmlPath = path.join(reportsDir, "latest-report.html");
  const rowsHtml = results
    .map((r) => {
      const rca = rcaFindings.find((x) => x.tcId === r.tcId);
      const badgeClass = r.status === "PASS" ? "pass" : r.status === "FAIL" ? "fail" : "warn";
      return `<tr>
        <td><strong>${escapeHtml(r.tcId)}</strong></td>
        <td>${escapeHtml(r.jiraKey || "-")}</td>
        <td>${escapeHtml(r.title)}</td>
        <td><span class="badge ${badgeClass}">${escapeHtml(r.status)}</span></td>
        <td>${escapeHtml(r.durationMs || 0)} ms</td>
        <td>${rca ? `<span class="rca">${escapeHtml(rca.category)}</span> ${escapeHtml(rca.suggestedFix)}` : escapeHtml(r.errorSummary || "-")}</td>
      </tr>`;
    })
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>QA-RAG Execution & RCA Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; }
  .container { max-width: 1200px; margin: 0 auto; }
  h1 { margin: 0 0 6px; font-size: 24px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 20px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 24px; }
  .kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; }
  .kpi .label { font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
  .kpi .value { font-size: 26px; font-weight: 700; margin-top: 4px; }
  .kpi.pass .value { color: #16a34a; }
  .kpi.fail .value { color: #dc2626; }
  table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 10px; overflow: hidden; border: 1px solid #e2e8f0; }
  th { background: #1e3a8a; color: #fff; text-align: left; padding: 10px 12px; font-size: 13px; }
  td { padding: 10px 12px; border-top: 1px solid #e2e8f0; font-size: 13px; vertical-align: top; }
  .badge { padding: 3px 8px; border-radius: 999px; font-weight: 600; font-size: 11px; }
  .badge.pass { background: #dcfce7; color: #166534; }
  .badge.fail { background: #fee2e2; color: #991b1b; }
  .badge.warn { background: #fef3c7; color: #92400e; }
  .rca { display: inline-block; background: #ede9fe; color: #5b21b6; padding: 2px 6px; border-radius: 4px; font-weight: 600; font-size: 11px; margin-right: 4px; }
</style>
</head>
<body>
<div class="container">
  <h1>QA-RAG Automated Test Execution &amp; RCA Report</h1>
  <div class="meta">Generated: ${escapeHtml(generatedAt)} | Branch: <strong>${escapeHtml(gitMeta.branch || "local")}</strong> | Commit: <strong>${escapeHtml(gitMeta.commitSha || "local")}</strong></div>
  <div class="kpis">
    <div class="kpi"><div class="label">Total Executed</div><div class="value">${total}</div></div>
    <div class="kpi pass"><div class="label">Passed</div><div class="value">${passed}</div></div>
    <div class="kpi fail"><div class="label">Failed</div><div class="value">${failed}</div></div>
    <div class="kpi"><div class="label">Pass Rate</div><div class="value">${passRate}%</div></div>
    <div class="kpi"><div class="label">Tokens Saved</div><div class="value">${tokenStats ? `${tokenStats.savingsPercent}%` : "N/A"}</div></div>
  </div>
  <table>
    <thead><tr><th>TC_ID</th><th>Jira</th><th>Title</th><th>Status</th><th>Duration</th><th>Failure / Root Cause Analysis</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</div>
</body>
</html>`;
  fs.writeFileSync(htmlPath, html, "utf8");

  return { jsonPath, mdPath, htmlPath, summary: { total, passed, failed, skipped, passRate } };
}

export async function sendGroupNotifications(notifyConfig, { summary, rcaFindings = [], gitMeta = {}, reportPaths = {} }) {
  if (!notifyConfig.enabled) {
    return { sent: false, reason: "NOTIFY_ENABLED is false" };
  }
  if (notifyConfig.onFailureOnly && summary.failed === 0) {
    return { sent: false, reason: "No failures and NOTIFY_ON_FAILURE_ONLY is true" };
  }

  const statusEmoji = summary.failed === 0 ? "PASS" : "FAIL";
  const topRca = rcaFindings
    .slice(0, 5)
    .map((r) => `- ${r.tcId} (${r.jiraKey || "N/A"}) [${r.category}]: ${r.suggestedFix}`)
    .join("\n");

  const textSummary = [
    `[QA-RAG ${statusEmoji}] ${summary.passed}/${summary.total} passed (${summary.passRate}%) | Failed: ${summary.failed}`,
    `Branch: ${gitMeta.branch || "local"} | Commit: ${gitMeta.commitSha || "local"}`,
    ...(topRca ? [`Top RCA:\n${topRca}`] : []),
    ...(reportPaths.htmlPath ? [`Report: ${reportPaths.htmlPath}`] : []),
  ].join("\n");

  const delivered = [];

  if (notifyConfig.slackWebhookUrl) {
    const res = await fetch(notifyConfig.slackWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: textSummary }),
    });
    delivered.push({ channel: "slack", ok: res.ok, status: res.status });
  }

  if (notifyConfig.teamsWebhookUrl) {
    const res = await fetch(notifyConfig.teamsWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        "@type": "MessageCard",
        "@context": "http://schema.org/extensions",
        themeColor: summary.failed === 0 ? "16A34A" : "DC2626",
        summary: `QA-RAG Run: ${summary.passed}/${summary.total} passed`,
        sections: [
          {
            activityTitle: `QA-RAG Automated Test Report (${statusEmoji})`,
            facts: [
              { name: "Pass Rate", value: `${summary.passRate}% (${summary.passed}/${summary.total})` },
              { name: "Failed", value: String(summary.failed) },
              { name: "Git", value: `${gitMeta.branch || "local"} @ ${gitMeta.commitSha || "local"}` },
            ],
            text: topRca || "All executed test cases passed.",
          },
        ],
      }),
    });
    delivered.push({ channel: "teams", ok: res.ok, status: res.status });
  }

  if (notifyConfig.groupWebhookUrl) {
    const res = await fetch(notifyConfig.groupWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: textSummary, summary, rcaFindings, gitMeta }),
    });
    delivered.push({ channel: "generic-webhook", ok: res.ok, status: res.status });
  }

  return { sent: delivered.length > 0, delivered };
}
