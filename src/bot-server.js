import { execFile, execSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { answerBotQuestion, auditWorkspaceSetup, createGitHubRepository, saveEnvFields } from "./bot-brain.js";
import { initIdeSetup } from "./ide-setup.js";
import { runExecutionAndSync, runGenerateAutomation, runIndex, runJiraSyncToExcel } from "./pipeline.js";

function renderHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>QA-RAG Setup & Workflow Assistant</title>
<style>
  :root {
    --bg: #090d16;
    --panel: #111827;
    --panel-elev: #151e30;
    --card: #0c1220;
    --border: rgba(148, 163, 184, 0.16);
    --border-strong: rgba(148, 163, 184, 0.28);
    --text: #f1f5f9;
    --muted: #94a3b8;
    --accent: #3b82f6;
    --accent-2: #6366f1;
    --ok: #22c55e;
    --warn: #f59e0b;
    --err: #ef4444;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: radial-gradient(circle at 80% 0%, rgba(59, 130, 246, 0.08), transparent 45%), var(--bg);
    color: var(--text);
    height: 100vh;
    display: grid;
    grid-template-columns: 356px 1fr;
    overflow: hidden;
  }
  aside {
    background: linear-gradient(180deg, #111827 0%, #0d1424 100%);
    border-right: 1px solid var(--border);
    padding: 18px 16px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  aside::-webkit-scrollbar, #chat::-webkit-scrollbar, dialog::-webkit-scrollbar { width: 6px; }
  aside::-webkit-scrollbar-thumb, #chat::-webkit-scrollbar-thumb, dialog::-webkit-scrollbar-thumb {
    background: rgba(148, 163, 184, 0.25);
    border-radius: 999px;
  }
  .brand { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .brand-left { display: flex; align-items: center; gap: 10px; }
  .logo {
    width: 32px; height: 32px; border-radius: 9px;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    display: flex; align-items: center; justify-content: center;
    font-weight: 800; font-size: 13px; color: #fff; letter-spacing: -0.02em;
    box-shadow: 0 4px 14px rgba(59, 130, 246, 0.35);
  }
  .brand h1 { font-size: 15px; font-weight: 700; margin: 0; letter-spacing: -0.01em; }
  .brand-sub { font-size: 11px; color: var(--muted); margin-top: 1px; }
  .badge {
    font-size: 10.5px; padding: 3px 8px; border-radius: 999px; font-weight: 600;
    letter-spacing: 0.02em; white-space: nowrap;
  }
  .badge.ok { background: rgba(34, 197, 94, 0.14); color: #86efac; border: 1px solid rgba(34, 197, 94, 0.28); }
  .badge.err { background: rgba(239, 68, 68, 0.14); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.28); }
  .badge.warn { background: rgba(245, 158, 11, 0.14); color: #fde68a; border: 1px solid rgba(245, 158, 11, 0.28); }
  .action-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .action-grid .full { grid-column: 1 / -1; }
  .btn {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #fff; border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 9px; padding: 8px 12px; font-size: 12px; font-weight: 600;
    cursor: pointer; transition: transform .12s ease, filter .15s ease, border-color .15s ease;
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  }
  .btn.secondary {
    background: rgba(30, 41, 59, 0.85); color: #e2e8f0; border: 1px solid var(--border-strong);
  }
  .btn:hover { filter: brightness(1.1); transform: translateY(-1px); }
  .btn:active { transform: translateY(0); }
  .section-head { display: flex; align-items: center; justify-content: space-between; margin: 4px 0 6px; }
  .section-title { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); }
  .progress-track { height: 5px; background: rgba(148, 163, 184, 0.15); border-radius: 999px; overflow: hidden; margin-bottom: 8px; }
  .progress-fill { height: 100%; width: 0%; background: linear-gradient(90deg, #22c55e, #3b82f6); border-radius: 999px; transition: width .35s ease; }
  .env-list { display: flex; flex-direction: column; gap: 7px; }
  .env-item {
    background: rgba(12, 18, 32, 0.85);
    border: 1px solid var(--border);
    border-left: 3px solid var(--border-strong);
    border-radius: 9px; padding: 8px 10px; font-size: 12px;
    transition: border-color .15s ease, background .15s ease;
  }
  .env-item.state-ok { border-left-color: var(--ok); }
  .env-item.state-err { border-left-color: var(--err); }
  .env-item.state-warn { border-left-color: var(--warn); }
  .env-item:hover { background: rgba(21, 30, 48, 0.9); border-color: var(--border-strong); }
  .env-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
  .env-key { font-family: ui-monospace, "Cascadia Code", Consolas, monospace; font-weight: 600; font-size: 11.5px; color: #e2e8f0; }
  .env-val { color: var(--muted); font-size: 11px; margin-top: 4px; word-break: break-all; line-height: 1.4; }
  .env-sample {
    color: #93c5fd; font-family: ui-monospace, Consolas, monospace; font-size: 10.5px;
    margin-top: 5px; background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(59, 130, 246, 0.2);
    padding: 4px 7px; border-radius: 6px; word-break: break-all;
  }
  .sample-banner {
    background: linear-gradient(135deg, rgba(30, 58, 138, 0.45), rgba(30, 41, 59, 0.7));
    border: 1px solid rgba(59, 130, 246, 0.45); color: #dbeafe;
    border-radius: 10px; padding: 10px 12px; font-size: 11.5px; line-height: 1.45; display: none;
  }
  main { display: flex; flex-direction: column; height: 100vh; min-width: 0; }
  header {
    padding: 14px 24px; border-bottom: 1px solid var(--border);
    display: flex; justify-content: space-between; align-items: center;
    background: rgba(17, 24, 39, 0.82); backdrop-filter: blur(10px);
  }
  .header-title { font-size: 14.5px; font-weight: 600; color: #f8fafc; }
  .header-pill {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 11.5px; color: #cbd5e1; background: rgba(30, 41, 59, 0.8);
    border: 1px solid var(--border); padding: 4px 10px; border-radius: 999px;
  }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 8px var(--ok); }
  .next-banner {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 10px 24px; background: linear-gradient(90deg, rgba(30, 58, 138, 0.35), rgba(15, 23, 42, 0.85));
    border-bottom: 1px solid rgba(59, 130, 246, 0.28); font-size: 12.5px;
  }
  .next-banner strong { color: #93c5fd; }
  .choice-card {
    display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px;
    background: var(--card); border: 1px solid var(--border-strong); border-radius: 10px;
    margin-bottom: 8px; cursor: pointer; transition: border-color .15s ease, background .15s ease;
  }
  .choice-card:hover { border-color: var(--accent); background: rgba(59, 130, 246, 0.08); }
  .choice-card input { margin-top: 3px; }
  .choice-title { font-weight: 600; font-size: 13px; color: #f8fafc; }
  .choice-sub { font-size: 11.5px; color: var(--muted); margin-top: 2px; line-height: 1.4; }
  .chips {
    display: flex; flex-wrap: wrap; gap: 8px; padding: 11px 24px;
    border-bottom: 1px solid var(--border); background: rgba(13, 20, 36, 0.7);
  }
  .chip {
    background: rgba(30, 41, 59, 0.75); border: 1px solid var(--border-strong); color: #e2e8f0;
    padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 500;
    cursor: pointer; transition: all .15s ease;
  }
  .chip:hover { border-color: var(--accent); color: #93c5fd; background: rgba(59, 130, 246, 0.12); transform: translateY(-1px); }
  .chip.primary-chip { background: rgba(59, 130, 246, 0.16); border-color: rgba(59, 130, 246, 0.45); color: #93c5fd; }
  #chat { flex: 1; overflow-y: auto; padding: 22px 24px; display: flex; flex-direction: column; gap: 16px; }
  .msg-row { display: flex; gap: 10px; align-items: flex-start; animation: fadeUp .18s ease-out; }
  .msg-row.user { flex-direction: row-reverse; }
  @keyframes fadeUp { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
  .avatar {
    width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700;
  }
  .avatar.bot { background: linear-gradient(135deg, var(--accent), var(--accent-2)); color: #fff; }
  .avatar.user { background: #334155; color: #e2e8f0; }
  .msg {
    max-width: 780px; padding: 13px 16px; border-radius: 14px;
    line-height: 1.55; font-size: 13.5px; white-space: pre-wrap;
  }
  .msg.bot {
    background: var(--panel); border: 1px solid var(--border);
    border-top-left-radius: 4px; box-shadow: 0 4px 18px rgba(0, 0, 0, 0.22);
  }
  .msg.user {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #fff; border-top-right-radius: 4px; box-shadow: 0 4px 16px rgba(59, 130, 246, 0.28);
  }
  .msg code {
    background: rgba(9, 13, 22, 0.85); border: 1px solid rgba(148, 163, 184, 0.15);
    padding: 1px 5px; border-radius: 5px; font-family: ui-monospace, "Cascadia Code", Consolas, monospace; font-size: 12px; color: #bfdbfe;
  }
  .cmd-list { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border); }
  .cmd-btn {
    background: rgba(9, 13, 22, 0.9); border: 1px solid rgba(59, 130, 246, 0.35); color: #93c5fd;
    padding: 6px 10px; border-radius: 8px; font-family: ui-monospace, Consolas, monospace; font-size: 11.5px;
    cursor: pointer; transition: all .15s ease;
  }
  .cmd-btn:hover { border-color: #60a5fa; background: rgba(59, 130, 246, 0.14); color: #dbeafe; }
  footer {
    padding: 14px 24px 18px; border-top: 1px solid var(--border);
    background: rgba(17, 24, 39, 0.88); backdrop-filter: blur(10px);
  }
  .composer {
    display: flex; gap: 10px; background: var(--card);
    border: 1px solid var(--border-strong); border-radius: 12px; padding: 6px 6px 6px 14px;
    transition: border-color .15s ease, box-shadow .15s ease;
  }
  .composer:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.18); }
  #input { flex: 1; background: transparent; border: none; outline: none; color: var(--text); font-size: 13.5px; }
  dialog {
    background: var(--panel); color: var(--text); border: 1px solid var(--border-strong);
    border-radius: 16px; width: min(560px, 92vw); max-height: 88vh; overflow-y: auto;
    padding: 22px 24px; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  }
  dialog::backdrop { background: rgba(3, 7, 18, 0.72); backdrop-filter: blur(4px); }
  .field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 11px; }
  .field label { font-size: 12px; color: #cbd5e1; font-family: ui-monospace, Consolas, monospace; display: flex; align-items: center; gap: 6px; }
  .field input, .field select {
    background: var(--card); border: 1px solid var(--border-strong); color: var(--text);
    border-radius: 8px; padding: 9px 10px; font-size: 13px; outline: none; transition: border-color .15s ease;
  }
  .field input:focus, .field select:focus { border-color: var(--accent); box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.18); }
  .tip-wrap { position: relative; display: inline-flex; align-items: center; }
  .tip-icon {
    display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px;
    border-radius: 50%; background: rgba(59, 130, 246, 0.2); border: 1px solid rgba(59, 130, 246, 0.4);
    color: #93c5fd; font-size: 10.5px; font-weight: 700; cursor: help; font-family: sans-serif;
  }
  .tip-box { display: none; }
  #globalTip {
    position: fixed; display: none; max-width: min(340px, calc(100vw - 24px));
    background: #020617; color: #e2e8f0; border: 1px solid rgba(59, 130, 246, 0.45);
    border-radius: 10px; padding: 11px 13px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 12px; line-height: 1.5; z-index: 99999; box-shadow: 0 14px 34px rgba(0, 0, 0, 0.65);
    pointer-events: none; word-wrap: break-word;
  }
  #globalTip strong { color: #93c5fd; }
  #globalTip code { background: #1e293b; padding: 1px 5px; border-radius: 4px; font-family: ui-monospace, Consolas, monospace; font-size: 11px; color: #bfdbfe; }
</style>
</head>
<body>
  <aside>
    <div class="brand">
      <div class="brand-left">
        <div class="logo">QA</div>
        <div>
          <h1>QA-RAG Setup Bot</h1>
          <div class="brand-sub">v2.0 · Local Automation Suite</div>
        </div>
      </div>
      <span id="overallBadge" class="badge warn">Checking...</span>
    </div>

    <div class="action-grid">
      <button class="btn" onclick="openEnvModal()">Configure .env</button>
      <button class="btn secondary" onclick="openRepoModal()">+ GitHub Repo</button>
      <button class="btn" onclick="openJiraModal('')">Generate Jira TCs</button>
      <button class="btn secondary" onclick="openRunModal('')">Run Tests</button>
      <button class="btn secondary full" onclick="openSavePushModal(false)">Save / Push / Raise PR</button>
      <button class="btn secondary full" onclick="refreshAudit()">Refresh Live Workspace Audit</button>
    </div>

    <div>
      <div class="section-head">
        <span class="section-title">1-Click Quick Actions (Hover to View Command)</span>
      </div>
      <div class="action-grid">
        <span class="tip-wrap" style="width:100%;">
          <button class="btn secondary" style="width:100%;" onclick="runQuickAction('open_excel', this)">Open Excel</button>
          <span class="tip-box"><strong>Opens your Excel Test Suite</strong><br/>Command: <code>Start-Process .\output\QA_Test_Cases.xlsx</code></span>
        </span>
        <span class="tip-wrap" style="width:100%;">
          <button class="btn secondary" style="width:100%;" onclick="runQuickAction('open_html_report', this)">HTML Report</button>
          <span class="tip-box"><strong>Opens QA-RAG Execution &amp; RCA HTML Report</strong><br/>Command: <code>Start-Process .\output\reports\latest-report.html</code></span>
        </span>
        <span class="tip-wrap" style="width:100%;">
          <button class="btn secondary" style="width:100%;" onclick="runQuickAction('open_ortoni_report', this)">Ortoni Report</button>
          <span class="tip-box"><strong>Opens Ortoni Dashboard (with Step Screenshots)</strong><br/>Command: <code>Start-Process .\automation\ortoni-report\index.html</code></span>
        </span>
        <span class="tip-wrap" style="width:100%;">
          <button class="btn secondary" style="width:100%;" onclick="runQuickAction('init_ide', this)">Init IDE + RAG</button>
          <span class="tip-box"><strong>Wires VS Code, Claude &amp; IntelliJ + Indexes RAG</strong><br/>Command: <code>npm run init:ide</code></span>
        </span>
        <span class="tip-wrap" style="width:100%;">
          <button class="btn secondary" style="width:100%;" onclick="runQuickAction('install_playwright', this)">Install Playwright</button>
          <span class="tip-box"><strong>Installs Playwright &amp; Chromium (One-Time)</strong><br/>Command: <code>cd automation; npm install; npx playwright install chromium</code></span>
        </span>
        <span class="tip-wrap" style="width:100%;">
          <button class="btn secondary" style="width:100%;" onclick="runQuickAction('run_self_test', this)">Run Self-Test</button>
          <span class="tip-box"><strong>Verifies QA-RAG Engine Offline (4/4 Tests)</strong><br/>Command: <code>npm test</code></span>
        </span>
      </div>
    </div>

    <div>
      <div class="section-head">
        <span class="section-title">Workspace Readiness</span>
        <span id="readyCounter" style="font-size:11px;color:var(--muted);font-weight:600;">0/5</span>
      </div>
      <div class="progress-track"><div id="readyBar" class="progress-fill"></div></div>
      <div id="checkList" class="env-list"></div>
    </div>

    <div id="sampleBanner" class="sample-banner">
      <strong>Sample Mode:</strong> No local <code>.env</code> found yet. Below are sample formats — click <strong>Configure .env</strong> to enter <em>your own</em> credentials.
    </div>

    <div>
      <div class="section-head">
        <span class="section-title">Environment (.env) Status</span>
      </div>
      <div id="envList" class="env-list"></div>
    </div>
  </aside>

  <main>
    <header>
      <div class="header-title">QA-RAG Assistant &mdash; Guided Setup, Jira Test Cases &amp; Safe Git PRs</div>
      <div class="header-pill"><span class="dot"></span> 100% Local &middot; 0 LLM Tokens</div>
    </header>
    <div class="next-banner" id="nextBanner">
      <div><strong id="nextHeadline">Checking your workspace...</strong> <span id="nextDetail" style="color:#cbd5e1;margin-left:6px;"></span></div>
      <button id="nextCtaBtn" class="btn" style="padding:6px 12px;font-size:11.5px;flex-shrink:0;" onclick="runNextCta()">What Next?</button>
    </div>
    <div class="chips">
      <button class="chip" onclick="ask('What should I do next?')">What Should I Do Next?</button>
      <button class="chip" onclick="ask('What is missing in my setup?')">1. Check Missing</button>
      <button class="chip" onclick="ask('Guide me to setup from scratch')">2. Setup Guide (Part A–D)</button>
      <button class="chip" onclick="ask('Which folder should I run commands in for a cloned QA project?')">3. Which Folder?</button>
      <button class="chip" onclick="ask('Explain Playwright, RAG index, Excel and how to install step by step')">4. Playwright &amp; RAG</button>
      <button class="chip" onclick="ask('How to setup in Claude and what changes for RAG QA?')">5. Claude / IDE Setup</button>
      <button class="chip" onclick="ask('What steps before merge or PR and new branch?')">6. Before PR / Branch</button>
      <button class="chip primary-chip" onclick="openJiraModal('')">+ Generate Jira Test Cases</button>
      <button class="chip primary-chip" onclick="openRunModal('')">&#9654; Run Tests</button>
      <button class="chip primary-chip" onclick="openRepoModal()">+ Create GitHub Repo</button>
    </div>
    <div id="chat"></div>
    <footer>
      <div class="composer">
        <input id="input" placeholder="Ask anything: missing .env keys, before push/PR steps, Claude setup, new branch..." onkeydown="if(event.key==='Enter') sendInput()" />
        <button class="btn" onclick="sendInput()">Send</button>
      </div>
    </footer>
  </main>

  <dialog id="envModal">
    <h3 style="margin-top:0;">Quick Configure Missing .env Values</h3>
    <p style="font-size:12px; color:var(--muted); margin-top:-6px;">Leave blank to keep existing value. Saved locally to your git-ignored <code>.env</code>.</p>
    <form id="envForm" onsubmit="saveEnv(event)">
      <div class="field">
        <label>TARGET_REPO_URL <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>How to get:</strong> Open your GitHub repo → click green <strong>Code</strong> button → copy the <strong>HTTPS</strong> URL ending in <code>.git</code>.<br/><em>Sample:</em> <code>https://github.com/your-org/your-app.git</code></span></span></label>
        <input name="TARGET_REPO_URL" placeholder="https://github.com/your-org/your-repo.git" />
      </div>
      <div class="field">
        <label>TARGET_REPO_BRANCH <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>How to find:</strong> Check the branch dropdown at top-left of your GitHub repo (usually <code>main</code>, <code>master</code>, or <code>develop</code>).</span></span></label>
        <input name="TARGET_REPO_BRANCH" placeholder="main" />
      </div>
      <div class="field">
        <label>JIRA_BASE_URL <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>How to get:</strong> Copy only the domain from your Jira browser bar (<strong>no</strong> <code>/browse/...</code> and <strong>no</strong> trailing slash).<br/><em>Sample:</em> <code>https://your-org.atlassian.net</code></span></span></label>
        <input name="JIRA_BASE_URL" placeholder="https://your-org.atlassian.net" />
      </div>
      <div class="field">
        <label>JIRA_EMAIL <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>How to set:</strong> Enter the email address you use to log into Jira Cloud. Leave blank only if using a Jira Server/Data Center PAT.</span></span></label>
        <input name="JIRA_EMAIL" placeholder="you@company.com" />
      </div>
      <div class="field">
        <label>
          JIRA_API_TOKEN
          <span class="tip-wrap" tabindex="0">
            <span class="tip-icon">?</span>
            <span class="tip-box">
              <strong>How to generate a Jira API Token:</strong><br/>
              1. Open <strong>id.atlassian.com/manage-profile/security/api-tokens</strong><br/>
              2. Click <strong>Create API token</strong> (standard unscoped token).<br/>
              3. Label it <em>qa-rag</em>, click Create, and paste here.
            </span>
          </span>
          <a href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noreferrer" style="color:#60a5fa;font-size:11px;text-decoration:none;margin-left:auto;">Open Atlassian Tokens ↗</a>
        </label>
        <input name="JIRA_API_TOKEN" type="password" placeholder="Unscoped Jira API token" />
      </div>
      <div class="field">
        <label>JIRA_PROJECT_KEY <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>How to find:</strong> Open any Jira ticket (e.g. <code>.../browse/PROJ-12</code>). The prefix before the hyphen (<code>PROJ</code>) is your Project Key.</span></span></label>
        <input name="JIRA_PROJECT_KEY" placeholder="PROJ" />
      </div>
      <div class="field">
        <label>JIRA_JQL <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>How to test:</strong> In Jira go to <strong>Filters → View all issues → Switch to JQL</strong>. Any tickets shown there will be pulled into Excel.<br/><em>Sample:</em> <code>project = PROJ AND issuetype in (Story, Bug, Task) ORDER BY updated DESC</code></span></span></label>
        <input name="JIRA_JQL" placeholder="project = PROJ AND issuetype in (Story, Bug, Task) ORDER BY updated DESC" />
      </div>
      <div class="field">
        <label>APP_URL <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>How to set:</strong> Paste the staging, QA, or local URL of the web application Playwright should open and test.<br/><em>Sample:</em> <code>https://staging.your-app.com/login</code></span></span></label>
        <input name="APP_URL" placeholder="https://staging.your-app.com/login" />
      </div>
      <div class="field">
        <label>LLM_PROVIDER (Optional) <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>Which to pick:</strong><br/>• <code>none</code> = $0 cost (local rule-based + IDE MCP)<br/>• <code>ollama</code> = 100% free local LLM<br/>• <code>anthropic</code> / <code>openai</code> = AI planning in headless CLI/CI</span></span></label>
        <select name="LLM_PROVIDER">
          <option value="">Keep existing</option>
          <option value="none">none (0 API tokens — local rule-based + IDE MCP)</option>
          <option value="anthropic">anthropic (Claude Haiku/Sonnet API)</option>
          <option value="openai">openai (GPT-4o-mini / GPT-4o)</option>
          <option value="ollama">ollama (100% local free LLM)</option>
        </select>
      </div>
      <div class="field">
        <label>
          ANTHROPIC_API_KEY (Optional)
          <span class="tip-wrap" tabindex="0">
            <span class="tip-icon">?</span>
            <span class="tip-box">
              <strong>How to get an Anthropic Claude API Key:</strong><br/>
              1. Open <strong>console.anthropic.com</strong> &amp; sign in.<br/>
              2. Go to <strong>Settings → Billing</strong> and add prepaid credits (e.g. $5).<br/>
              3. Go to <strong>API Keys → Create Key</strong>, name it <em>qa-rag</em>.<br/>
              4. Copy the <code>sk-ant-...</code> key and paste here.<br/>
              <em>Tip: Not needed if using Claude/VS Code/IntelliJ via MCP with LLM_PROVIDER=none.</em>
            </span>
          </span>
          <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" style="color:#60a5fa;font-size:11px;text-decoration:none;margin-left:auto;">Open Anthropic Console ↗</a>
        </label>
        <input name="ANTHROPIC_API_KEY" type="password" placeholder="sk-ant-..." />
      </div>
      <div class="field">
        <label>TEAMS_WEBHOOK_URL (Optional) <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>How to get:</strong> In Microsoft Teams, click <code>...</code> next to your QA channel → <strong>Workflows / Connectors → Incoming Webhook</strong> → copy the URL to send Pass/Fail + RCA cards automatically.</span></span></label>
        <input name="TEAMS_WEBHOOK_URL" placeholder="https://outlook.office.com/webhook/..." />
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:12px;">
        <button type="button" class="btn secondary" onclick="document.getElementById('envModal').close()">Cancel</button>
        <button type="submit" class="btn">Save to .env</button>
      </div>
    </form>
  </dialog>

  <dialog id="repoModal">
    <h3 style="margin-top:0;">Create New GitHub Repository</h3>
    <p style="font-size:12px; color:var(--muted); margin-top:-6px;">Uses GitHub's official REST API directly from your PC. Your token is never saved to disk.</p>
    <form id="repoForm" onsubmit="createRepo(event)">
      <div class="field">
        <label>Repository Name * <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>Naming tip:</strong> Use lowercase letters, numbers, and hyphens only (no spaces).<br/><em>Examples:</em> <code>qa-rag-automation-suite</code>, <code>my-app-qa-tests</code></span></span></label>
        <input name="name" required placeholder="e.g. qa-rag-automation-suite" />
      </div>
      <div class="field">
        <label>Description <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>What it does:</strong> Short 1-line summary shown at the top of your GitHub repository page for teammates.</span></span></label>
        <input name="description" placeholder="QA-RAG Automated Test Suite" />
      </div>
      <div class="field">
        <label>Feature / Release Branch (with Version) <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>Best practice:</strong> Always pull <code>main</code> first and push your work on a versioned feature branch (e.g. <code>feature/v1.0.0-...</code>), then open a Pull Request to merge into <code>main</code>.</span></span></label>
        <select name="branchPreset" onchange="toggleCustomBranch(this.value)">
          <option value="feature/v1.0.0-qa-rag-initial-setup">feature/v1.0.0-qa-rag-initial-setup (v1.0.0 Initial Setup)</option>
          <option value="feature/v1.1.0-SCRUM-6-login-automation">feature/v1.1.0-SCRUM-6-login-automation (v1.1.0 Jira Story)</option>
          <option value="qa/v1.0.0-regression-test-suite">qa/v1.0.0-regression-test-suite (v1.0.0 QA Regression)</option>
          <option value="hotfix/v1.0.1-locator-rca-fix">hotfix/v1.0.1-locator-rca-fix (v1.0.1 Patch / Locator Fix)</option>
          <option value="release/v1.0.0">release/v1.0.0 (v1.0.0 Release Branch)</option>
          <option value="feature/v2.0.0-cicd-github-actions">feature/v2.0.0-cicd-github-actions (v2.0.0 CI/CD Pipeline)</option>
          <option value="custom">Custom versioned branch...</option>
        </select>
      </div>
      <div class="field" id="customBranchField" style="display:none;">
        <label>Custom Versioned Branch</label>
        <input name="customBranch" placeholder="e.g. feature/v1.2.0-PROJ-123-checkout" />
      </div>
      <div class="field">
        <label>
          GitHub Personal Access Token (repo scope) *
          <span class="tip-wrap" tabindex="0">
            <span class="tip-icon">?</span>
            <span class="tip-box">
              <strong>How to generate a GitHub PAT (30 sec):</strong><br/>
              1. Open <strong>github.com/settings/tokens</strong><br/>
              2. Click <strong>Generate new token → Generate new token (classic)</strong>.<br/>
              3. Set Note (e.g. <em>qa-rag-bot</em>) &amp; Expiration.<br/>
              4. Check scopes: <strong>repo</strong> and <strong>workflow</strong>.<br/>
              5. Click <strong>Generate token</strong> and paste the <code>ghp_...</code> token here.
            </span>
          </span>
          <a href="https://github.com/settings/tokens" target="_blank" rel="noreferrer" style="color:#60a5fa;font-size:11px;text-decoration:none;margin-left:auto;">Open GitHub Tokens ↗</a>
        </label>
        <input name="token" type="password" required placeholder="ghp_..." />
      </div>
      <div style="display:flex; gap:16px; margin:8px 0 12px; font-size:12px;">
        <label><input type="checkbox" name="isPrivate" checked /> Private Repository</label>
        <label><input type="checkbox" name="saveToEnv" checked /> Auto-save TARGET_REPO_URL to .env</label>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button type="button" class="btn secondary" onclick="document.getElementById('repoModal').close()">Cancel</button>
        <button type="submit" class="btn">Create Repository</button>
      </div>
    </form>
  </dialog>

  <dialog id="jiraModal">
    <h3 style="margin-top:0;">Generate Test Cases From Jira (Story / Defect)</h3>
    <p style="font-size:12px; color:var(--muted); margin-top:-6px;">Pulls stripped Jira requirements, writes test cases into <code>output/QA_Test_Cases.xlsx</code>, and optionally generates Playwright specs.</p>
    <form id="jiraForm" onsubmit="runJiraGenerate(event)">
      <div class="field">
        <label>Jira Story or Defect Key (Optional) <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>Single ticket vs All:</strong> Enter one ticket key (e.g. <code>SCRUM-6</code> or <code>BUG-42</code>) to generate tests for just that ticket. Leave blank to pull ALL stories &amp; defects matching your <code>JIRA_JQL</code>.</span></span></label>
        <input id="jiraKeyInput" name="issueKey" placeholder="e.g. SCRUM-6 (leave blank for all matching JQL)" />
      </div>
      <div class="field">
        <label>Optional JQL Override <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>Examples:</strong><br/>• Defects only: <code>project = PROJ AND issuetype = Bug</code><br/>• Active sprint: <code>project = PROJ AND sprint in openSprints()</code></span></span></label>
        <input name="jql" placeholder="Leave blank to use JIRA_JQL from .env" />
      </div>
      <div style="display:flex; gap:16px; margin:8px 0 14px; font-size:12px;">
        <label><input type="checkbox" name="alsoGenerateAutomation" checked /> Also generate Playwright automated tests (POM + Data JSON + Spec)</label>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button type="button" class="btn secondary" onclick="document.getElementById('jiraModal').close()">Cancel</button>
        <button type="submit" id="jiraSubmitBtn" class="btn">Start Generating</button>
      </div>
    </form>
  </dialog>

  <dialog id="runModal">
    <h3 style="margin-top:0;">Run Automated Tests &amp; Sync Excel / RCA / Jira</h3>
    <p style="font-size:12px; color:var(--muted); margin-top:-4px;">Runs Playwright for a specific Jira ticket (e.g. <code>SCRUM-7</code>) or the full suite, auto-updates Excel, runs RCA, and builds HTML/Ortoni reports.</p>
    <form id="runForm" onsubmit="executeTestsFromUi(event)">
      <div class="field">
        <label>Jira Ticket Filter (Optional) <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>Tip:</strong> Enter a ticket key like <code>SCRUM-7</code> to run only that story's tests, or leave blank to run all generated specs.</span></span></label>
        <input id="runKeyInput" name="issueKey" placeholder="e.g. SCRUM-7 (leave blank for all tests)" />
      </div>
      <div style="display:flex; flex-direction:column; gap:8px; margin:10px 0 14px; font-size:12px;">
        <label><input type="checkbox" name="autoGenerate" checked /> Auto-generate missing Playwright specs before running</label>
        <label><input type="checkbox" name="dryRunJira" checked /> Safe Jira Dry-Run (uncheck to post comments &amp; transition Jira live)</label>
        <label><input type="checkbox" name="headless" checked /> Run Headless (uncheck to watch Chrome live)</label>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button type="button" class="btn secondary" onclick="document.getElementById('runModal').close()">Cancel</button>
        <button type="submit" id="runSubmitBtn" class="btn">Run Now</button>
      </div>
    </form>
  </dialog>

  <dialog id="savePushModal">
    <h3 style="margin-top:0;">Before Saving / Pushing — Choose Your Action</h3>
    <p id="savePushDesc" style="font-size:12px; color:var(--muted); margin-top:-4px;">Choose whether to save locally only, push your code to a feature branch, push to main, or raise a Pull Request (PR).</p>
    <form id="savePushForm" onsubmit="confirmSaveOrPush(event)">
      <label class="choice-card">
        <input type="radio" name="gitAction" value="local" checked />
        <div>
          <div class="choice-title">Save Locally Only (Recommended for .env)</div>
          <div class="choice-sub">Saves your configuration privately on your PC. Nothing is pushed to GitHub and your secrets stay 100% local.</div>
        </div>
      </label>
      <label class="choice-card">
        <input type="radio" name="gitAction" value="feature" />
        <div>
          <div class="choice-title">Push Code to My Feature Branch (Zero-Conflict Steps)</div>
          <div class="choice-sub">Generates conflict-free commands: sync latest <code>origin/main</code> first, verify <code>.env</code> is ignored, and push to your feature branch.</div>
        </div>
      </label>
      <label class="choice-card">
        <input type="radio" name="gitAction" value="pr" />
        <div>
          <div class="choice-title">Push to Feature Branch &amp; Raise Pull Request (PR) to main</div>
          <div class="choice-sub">Best team workflow: syncs <code>main</code>, runs QA tests, pushes your branch, and guides you to raise a clean PR into <code>main</code>.</div>
        </div>
      </label>
      <label class="choice-card">
        <input type="radio" name="gitAction" value="main" />
        <div>
          <div class="choice-title">Push Directly to main Branch (Initial Empty Repo Only)</div>
          <div class="choice-sub">Only recommended for first-time setup on an empty repo. Always verify <code>git status</code> does not include <code>.env</code>.</div>
        </div>
      </label>
      <div class="field" style="margin-top:10px;">
        <label>Your Working Feature Branch (Compare) <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>Your branch:</strong> The branch where your local changes will be committed and pushed.</span></span></label>
        <input name="targetBranch" value="feature/v1.0.0-qa-update" />
      </div>
      <div class="field">
        <label>Target / Base Branch to Sync &amp; Merge Into <span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box"><strong>Target branch:</strong> Usually <code>main</code> or <code>develop</code>, or pick another feature/release branch if raising a PR into a parent feature branch.</span></span></label>
        <input name="baseBranch" value="main" placeholder="e.g. main, develop, or feature/v1.0.0-parent" />
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:12px;">
        <button type="button" class="btn secondary" onclick="document.getElementById('savePushModal').close()">Cancel</button>
        <button type="submit" class="btn">Confirm &amp; Continue</button>
      </div>
    </form>
  </dialog>

  <div id="globalTip" role="tooltip"></div>

<script>
  const chatEl = document.getElementById('chat');
  const envListEl = document.getElementById('envList');
  const checkListEl = document.getElementById('checkList');
  const badgeEl = document.getElementById('overallBadge');
  const globalTip = document.getElementById('globalTip');

  function showTooltip(wrap) {
    const box = wrap.querySelector('.tip-box');
    if (!box) return;
    const host = wrap.closest('dialog') || document.body;
    if (globalTip.parentElement !== host) host.appendChild(globalTip);
    globalTip.innerHTML = box.innerHTML;
    globalTip.style.display = 'block';
    const rect = wrap.getBoundingClientRect();
    const tipRect = globalTip.getBoundingClientRect();
    const pad = 12;
    let left = rect.left;
    if (left + tipRect.width > window.innerWidth - pad) {
      left = window.innerWidth - tipRect.width - pad;
    }
    if (left < pad) left = pad;
    let top = rect.top - tipRect.height - 8;
    if (top < pad) {
      top = rect.bottom + 8;
    }
    if (top + tipRect.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - tipRect.height - pad);
    }
    globalTip.style.left = left + 'px';
    globalTip.style.top = top + 'px';
  }

  function hideTooltip() {
    globalTip.style.display = 'none';
  }

  document.addEventListener('mouseover', (e) => {
    const wrap = e.target.closest && e.target.closest('.tip-wrap');
    if (wrap) showTooltip(wrap);
  });
  document.addEventListener('mouseout', (e) => {
    const wrap = e.target.closest && e.target.closest('.tip-wrap');
    if (wrap) hideTooltip();
  });
  document.addEventListener('focusin', (e) => {
    const wrap = e.target.closest && e.target.closest('.tip-wrap');
    if (wrap) showTooltip(wrap);
  });
  document.addEventListener('focusout', (e) => {
    const wrap = e.target.closest && e.target.closest('.tip-wrap');
    if (wrap) hideTooltip();
  });
  window.addEventListener('scroll', hideTooltip, true);

  const WORKSPACE_HELP = [
    {
      key: 'envFile',
      label: '.env Config File',
      tip: '<strong>What it means:</strong> Stores your private Jira, Git, and App URL settings locally (git-ignored, never shared).<br/><strong>Setup:</strong> Click <em>Configure .env</em> above or run <code>Copy-Item .env.example .env</code>.'
    },
    {
      key: 'playwrightInstalled',
      label: 'Playwright Installed',
      tip: '<strong>What it means:</strong> Runs real Chrome/Chromium/Firefox browser tests &amp; captures Ortoni step screenshots.<br/><strong>Install (3 steps):</strong><br/>1. <code>cd automation</code><br/>2. <code>npm install</code><br/>3. <code>npx playwright install chromium</code>'
    },
    {
      key: 'ragIndexed',
      label: 'RAG Index (SQLite)',
      tip: '<strong>What it means:</strong> Local search index of your Page Objects, locators &amp; tests so AI reads only top-5 chunks (<strong>95%+ token savings</strong>).<br/><strong>Build/Refresh:</strong> Run <code>npm run index</code>.'
    },
    {
      key: 'excelCreated',
      label: 'Excel Test Suite (.xlsx)',
      tip: '<strong>What it means:</strong> 3-tab workbook (<code>Summary</code>, <code>TestCases</code>, <code>RCA_History</code>) generated from Jira and auto-updated on every test run.<br/><strong>Create:</strong> Run <code>npm run sync:jira</code>.'
    },
    {
      key: 'ideReady',
      label: 'IDE MCP (Claude/VS Code/IntelliJ)',
      tip: '<strong>What it means:</strong> Connects Claude Code, VS Code Copilot &amp; IntelliJ AI Assistant directly to low-token QA-RAG tools.<br/><strong>Setup (1 cmd):</strong> Run <code>npm run init:ide</code>.'
    }
  ];

  function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function renderMd(txt) {
    return esc(txt)
      .replace(/\`\`\`[a-z]*\\n([\\s\\S]*?)\`\`\`/g, '<pre style="background:#0b1220;padding:10px;border-radius:8px;overflow:auto;margin:6px 0;"><code>$1</code></pre>')
      .replace(/\`([^\`]+)\`/g, '<code>$1</code>')
      .replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>')
      .replace(/^### (.+)$/gm, '<div style="font-size:15px;font-weight:700;margin-bottom:6px;color:#93c5fd;">$1</div>');
  }

  function addMessage(role, text, commands = []) {
    const row = document.createElement('div');
    row.className = 'msg-row ' + role;
    const av = document.createElement('div');
    av.className = 'avatar ' + role;
    av.textContent = role === 'bot' ? 'QA' : 'You';
    const div = document.createElement('div');
    div.className = 'msg ' + role;
    div.innerHTML = role === 'bot' ? renderMd(text) : esc(text);
    if (commands && commands.length) {
      const wrap = document.createElement('div');
      wrap.className = 'cmd-list';
      commands.forEach(c => {
        const b = document.createElement('button');
        b.className = 'cmd-btn';
        b.title = c.label;
        if (c.actionId) {
          b.textContent = '▶ ' + c.label;
          b.onclick = () => runQuickAction(c.actionId, b);
        } else {
          b.textContent = 'Copy: ' + c.cmd;
          b.onclick = () => { navigator.clipboard.writeText(c.cmd); b.textContent = 'Copied!'; setTimeout(() => b.textContent = 'Copy: ' + c.cmd, 1200); };
        }
        wrap.appendChild(b);
      });
      div.appendChild(wrap);
    }
    row.appendChild(av);
    row.appendChild(div);
    chatEl.appendChild(row);
    chatEl.scrollTop = chatEl.scrollHeight;
  }

  function renderAudit(audit) {
    badgeEl.className = 'badge ' + (audit.missingRequiredCount === 0 ? 'ok' : 'err');
    badgeEl.textContent = audit.missingRequiredCount === 0 ? 'Ready' : audit.missingRequiredCount + ' Missing';
    const banner = document.getElementById('sampleBanner');
    if (banner) banner.style.display = audit.hasEnvFile ? 'none' : 'block';

    if (checkListEl && audit.checks) {
      const ideReady = audit.checks.claudeConfigured && audit.checks.vscodeConfigured && audit.checks.intellijConfigured;
      const stateMap = { ...audit.checks, ideReady };
      let readyCount = 0;
      checkListEl.innerHTML = WORKSPACE_HELP.map(item => {
        const ok = Boolean(stateMap[item.key]);
        if (ok) readyCount++;
        return '<div class="env-item ' + (ok ? 'state-ok' : 'state-warn') + '"><div class="env-head"><span class="env-key" style="font-family:inherit;display:flex;align-items:center;gap:6px;">'
          + esc(item.label)
          + '<span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box">' + item.tip + '</span></span>'
          + '</span><span class="badge ' + (ok ? 'ok' : 'warn') + '">' + (ok ? 'Ready' : 'Setup') + '</span></div></div>';
      }).join('');
      const rc = document.getElementById('readyCounter');
      const rb = document.getElementById('readyBar');
      if (rc) rc.textContent = readyCount + '/' + WORKSPACE_HELP.length + ' Ready';
      if (rb) rb.style.width = Math.round((readyCount / WORKSPACE_HELP.length) * 100) + '%';
    }

    if (audit.nextStep) {
      latestNextStep = audit.nextStep;
      const nh = document.getElementById('nextHeadline');
      const nd = document.getElementById('nextDetail');
      const nb = document.getElementById('nextCtaBtn');
      if (nh) nh.textContent = audit.nextStep.headline;
      if (nd) nd.textContent = audit.nextStep.detail;
      if (nb) nb.textContent = audit.nextStep.ctaLabel;
    }

    envListEl.innerHTML = audit.envItems.map(i => {
      const cls = i.status === 'OK' ? 'ok' : i.required ? 'err' : 'warn';
      const tipHtml = '<strong>' + esc(i.key) + '</strong> (' + esc(i.group) + ')<br/>' + esc(i.why) + '<br/><strong>Sample:</strong> <code>' + esc(i.sample || i.example) + '</code>';
      const detailHtml = i.status === 'OK'
        ? '<div class="env-val">' + esc(i.maskedValue) + '</div>'
        : '<div class="env-val">' + esc(i.why) + '</div><div class="env-sample">Sample: ' + esc(i.sample || i.example) + '</div>';
      return '<div class="env-item state-' + cls + '"><div class="env-head"><span class="env-key" style="display:flex;align-items:center;gap:6px;">' + esc(i.key) + '<span class="tip-wrap" tabindex="0"><span class="tip-icon">?</span><span class="tip-box">' + tipHtml + '</span></span></span><span class="badge ' + cls + '">' + esc(i.status) + '</span></div>' + detailHtml + '</div>';
    }).join('');
  }

  async function refreshAudit() {
    const res = await fetch('/api/audit');
    const data = await res.json();
    renderAudit(data);
  }

  async function ask(text) {
    addMessage('user', text);
    const res = await fetch('/api/chat', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ message: text }) });
    const data = await res.json();
    if (data.audit) renderAudit(data.audit);
    addMessage('bot', data.reply, data.commands);
    if (data.openCreateRepoModal) openRepoModal();
    if (data.openJiraModal) openJiraModal(data.detectedJiraKey || '');
    if (data.openRunModal) openRunModal(data.detectedRunKey || '');
    if (data.openSavePushModal) openSavePushModal(false);
  }

  function sendInput() {
    const inp = document.getElementById('input');
    const val = inp.value.trim();
    if (!val) return;
    inp.value = '';
    ask(val);
  }

  let latestNextStep = null;
  let pendingEnvPayload = null;

  function openEnvModal() { document.getElementById('envModal').showModal(); }
  function openRepoModal() { document.getElementById('repoModal').showModal(); }
  function openJiraModal(prefillKey = '') {
    const inp = document.getElementById('jiraKeyInput');
    if (inp && prefillKey) inp.value = prefillKey;
    document.getElementById('jiraModal').showModal();
  }
  function openRunModal(prefillKey = '') {
    const inp = document.getElementById('runKeyInput');
    if (inp) inp.value = prefillKey || '';
    document.getElementById('runModal').showModal();
  }

  async function runQuickAction(actionId, btnEl) {
    const origText = btnEl ? btnEl.textContent : '';
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Running...'; }
    try {
      const res = await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: actionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        addMessage('bot', '**Action failed:** ' + (data.error || 'Unknown error'));
        return;
      }
      if (data.audit) renderAudit(data.audit);
      addMessage('bot', data.message || 'Done!');
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = origText; }
    }
  }

  async function executeTestsFromUi(e) {
    e.preventDefault();
    const btn = document.getElementById('runSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'Running Playwright...';
    const fd = new FormData(e.target);
    const payload = {
      issueKey: (fd.get('issueKey') || '').trim() || undefined,
      autoGenerate: fd.get('autoGenerate') === 'on',
      dryRunJira: fd.get('dryRunJira') === 'on',
      headless: fd.get('headless') === 'on',
    };
    try {
      const res = await fetch('/api/run-tests', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
      const data = await res.json();
      document.getElementById('runModal').close();
      if (!res.ok) {
        addMessage('bot', '**Test execution failed:** ' + (data.error || 'Unknown error'));
        return;
      }
      if (data.audit) renderAudit(data.audit);
      const s = data.execution.summary;
      const rcaLines = (data.execution.rcaFindings || []).map(r => '- \`' + r.tcId + '\` [' + r.category + ']: ' + r.suggestedFix).join('\\n');
      addMessage(
        'bot',
        '### Test Execution Complete' + (payload.issueKey ? ' (\`' + payload.issueKey + '\`)' : '') + '\\n'
        + '- **Passed:** ' + s.passed + '/' + s.total + ' (' + s.passRate + '%) | **Failed:** ' + s.failed + '\\n'
        + '- **Excel Auto-Updated:** \`' + data.execution.excel.xlsxPath + '\`\\n'
        + '- **HTML Report:** \`' + data.execution.reports.htmlPath + '\`\\n'
        + (rcaLines ? '\\n**Root Cause Analysis (RCA):**\\n' + rcaLines : '\\nAll executed test cases passed with 0 failures!'),
        [
          { label: 'Open Excel Sheet', actionId: 'open_excel' },
          { label: 'Open HTML Report', actionId: 'open_html_report' },
          { label: 'Open Ortoni Report', actionId: 'open_ortoni_report' },
        ]
      );
    } finally {
      btn.disabled = false;
      btn.textContent = 'Run Now';
    }
  }
  function openSavePushModal(hasPendingEnv = false) {
    const desc = document.getElementById('savePushDesc');
    if (desc) {
      desc.textContent = hasPendingEnv
        ? 'Before saving your .env changes — do you want to save locally only, or also get steps to push your code to a feature branch, main branch, or raise a PR?'
        : 'Choose how you want to save/push your local project changes safely without merge conflicts:';
    }
    document.getElementById('savePushModal').showModal();
  }
  function runNextCta() {
    if (!latestNextStep) return ask('What should I do next?');
    if (latestNextStep.ctaAction === 'env') return openEnvModal();
    if (latestNextStep.ctaAction === 'jira') return openJiraModal('');
    if (latestNextStep.ctaAction === 'pr') return openSavePushModal(false);
    if (latestNextStep.ctaAction === 'ide') return ask('How to setup in Claude and what changes for RAG QA?');
    if (latestNextStep.ctaAction === 'playwright') return ask('Explain Playwright, RAG index, Excel and how to install step by step');
    return ask('What should I do next?');
  }

  async function runJiraGenerate(e) {
    e.preventDefault();
    const btn = document.getElementById('jiraSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'Generating...';
    const fd = new FormData(e.target);
    const payload = {
      issueKey: (fd.get('issueKey') || '').trim() || undefined,
      jql: (fd.get('jql') || '').trim() || undefined,
      alsoGenerateAutomation: fd.get('alsoGenerateAutomation') === 'on',
    };
    try {
      const res = await fetch('/api/sync-jira', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
      const data = await res.json();
      document.getElementById('jiraModal').close();
      if (!res.ok) {
        addMessage('bot', '**Jira generation failed:** ' + (data.error || 'Unknown error'));
        return;
      }
      if (data.audit) renderAudit(data.audit);
      const genList = (data.automation?.generatedFiles || []).map(f => '- \`' + f.relPath + '\` (' + f.count + ' tests)').join('\\n');
      addMessage(
        'bot',
        '### Jira Test Cases Generated!\\n'
        + '- **Jira Tickets Fetched:** ' + data.jira.issuesFetched + '\\n'
        + '- **Test Cases Written to Excel:** ' + data.jira.testCasesPlanned + ' (Total in sheet: ' + data.jira.excel.total + ')\\n'
        + '- **Excel File:** \`' + data.jira.excel.xlsxPath + '\`\\n'
        + '- **Token Savings:** **' + (data.jira.stats?.savingsPercent ?? 0) + '%**\\n'
        + (genList ? '\\n**Generated Automated Specs:**\\n' + genList : ''),
        [
          { label: 'Open Excel Sheet', actionId: 'open_excel' },
          { label: 'Run Tests Now', cmd: 'node .\\bin\\qa-rag.js run --dry-run-jira' },
        ]
      );
    } finally {
      btn.disabled = false;
      btn.textContent = 'Start Generating';
    }
  }
  function toggleCustomBranch(val) {
    document.getElementById('customBranchField').style.display = val === 'custom' ? 'flex' : 'none';
  }

  async function createRepo(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const preset = fd.get('branchPreset');
    const chosenBranch = (preset === 'custom' ? (fd.get('customBranch') || '').trim() : preset) || 'feature/v1.0.0-qa-rag-initial-setup';
    const payload = {
      name: fd.get('name'),
      description: fd.get('description'),
      token: fd.get('token'),
      isPrivate: fd.get('isPrivate') === 'on',
      saveToEnv: fd.get('saveToEnv') === 'on',
    };
    const res = await fetch('/api/create-repo', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
    const data = await res.json();
    document.getElementById('repoModal').close();
    if (!res.ok) {
      addMessage('bot', '**Failed to create repository:** ' + (data.error || 'Unknown error'));
      return;
    }
    if (data.audit) renderAudit(data.audit);
    e.target.reset();
    toggleCustomBranch('feature/v1.0.0-qa-rag-initial-setup');
    addMessage(
      'bot',
      '### GitHub Repository Created!\\n- **Repo:** \`' + data.fullName + '\` (' + (data.private ? 'Private' : 'Public') + ')\\n- **URL:** ' + data.htmlUrl + '\\n- **Clone URL:** \`' + data.cloneUrl + '\` (saved to \`.env\` if checked)\\n- **Selected Feature Branch:** \`' + chosenBranch + '\`\\n\\nRun these commands to push your local project safely:',
      [
        { label: 'Set remote origin', cmd: 'git remote set-url origin ' + data.cloneUrl },
        { label: 'Pull latest main', cmd: 'git pull origin main' },
        { label: 'Create & push feature branch', cmd: 'git checkout -b ' + chosenBranch + '; git push -u origin ' + chosenBranch },
        { label: 'Push to main', cmd: 'git push -u origin main' },
      ]
    );
  }

  async function saveEnv(e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const payload = {};
    for (const [k, v] of form.entries()) if (v.trim()) payload[k] = v.trim();
    pendingEnvPayload = payload;
    document.getElementById('envModal').close();
    openSavePushModal(true);
  }

  async function confirmSaveOrPush(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const action = fd.get('gitAction') || 'local';
    const branch = (fd.get('targetBranch') || 'feature/v1.0.0-qa-update').trim();
    const baseBranch = (fd.get('baseBranch') || 'main').trim();
    document.getElementById('savePushModal').close();

    let savedNote = '';
    if (pendingEnvPayload && Object.keys(pendingEnvPayload).length > 0) {
      const res = await fetch('/api/save-env', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(pendingEnvPayload) });
      const data = await res.json();
      if (data.audit) renderAudit(data.audit);
      savedNote = 'Saved privately to your local \`.env\`: ' + data.updatedKeys.map(k => '\`' + k + '\`').join(', ') + ' (git-ignored, never pushed).\\n\\n';
    }
    pendingEnvPayload = null;

    if (action === 'local') {
      addMessage('bot', (savedNote || 'Confirmed: keeping all changes local on your PC.') + 'Click **What Should I Do Next?** anytime for your next guided step.');
      return;
    }
    if (action === 'feature') {
      addMessage(
        'bot',
        savedNote + '### Conflict-Free Steps to Push to \`' + branch + '\` (Synced With Target \`' + baseBranch + '\`)\\n1. Verify \`.env\` is NOT listed (\`git status\`).\\n2. Switch/create \`' + branch + '\` & commit your local work.\\n3. Sync latest \`origin/' + baseBranch + '\` BEFORE pushing so there are zero conflicts.\\n4. Push \`' + branch + '\` to GitHub.',
        [
          { label: '1. Check status (no .env)', cmd: 'git status' },
          { label: '2. Create/switch branch & commit', cmd: 'git checkout -b ' + branch + '; git add .; git commit -m "feat(qa): update QA tests"' },
          { label: '3. Sync latest target branch (no conflicts)', cmd: 'git fetch origin; git merge origin/' + baseBranch },
          { label: '4. Push feature branch', cmd: 'git push -u origin ' + branch },
        ]
      );
      return;
    }
    if (action === 'pr') {
      addMessage(
        'bot',
        savedNote + '### Push \`' + branch + '\` & Raise Pull Request (PR) Into Target \`' + baseBranch + '\`\\n1. Verify \`.env\` is NOT staged (\`git status\`).\\n2. Commit your edits on \`' + branch + '\` and merge latest \`origin/' + baseBranch + '\` locally (zero PR conflicts!).\\n3. Run \`npm test\` to confirm green tests.\\n4. Push \`' + branch + '\`, then open GitHub → **Compare & pull request** (**Base: \`' + baseBranch + '\` ← Compare: \`' + branch + '\`**) → wait for CI → **Squash & merge**.',
        [
          { label: '1. Commit on feature branch', cmd: 'git checkout -b ' + branch + '; git add .; git commit -m "feat(qa): update QA tests"' },
          { label: '2. Merge latest target branch + test', cmd: 'git fetch origin; git merge origin/' + baseBranch + '; npm test' },
          { label: '3. Push branch for PR', cmd: 'git push -u origin ' + branch },
        ]
      );
      return;
    }
    addMessage(
      'bot',
      savedNote + '### Push Directly to Target \`' + baseBranch + '\` (Use Only for Initial Setup)\\nAlways confirm \`.env\` is NOT in \`git status\` before pushing to \`' + baseBranch + '\`.',
      [
        { label: '1. Verify .env is ignored', cmd: 'git status' },
        { label: '2. Pull latest target & push', cmd: 'git pull origin ' + baseBranch + ' --rebase; git push -u origin ' + baseBranch },
      ]
    );
  }

  (async () => {
    await refreshAudit();
    await ask('What is missing in my setup?');
  })();
</script>
</body>
</html>`;
}

function openLocalPath(targetPath) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`File not found yet: ${targetPath}. Generate or run tests first.`);
  }
  if (process.platform === "win32") {
    execFile("cmd.exe", ["/c", "start", "", targetPath], { windowsHide: true });
  } else if (process.platform === "darwin") {
    execFile("open", [targetPath]);
  } else {
    execFile("xdg-open", [targetPath]);
  }
}

function handleQuickAction(action, root) {
  if (action === "open_excel") {
    const p = path.resolve(root, "output", "QA_Test_Cases.xlsx");
    openLocalPath(p);
    return { ok: true, message: `Opened **Excel Test Suite** (\`${p}\`).`, audit: auditWorkspaceSetup(root) };
  }
  if (action === "open_html_report") {
    const p = path.resolve(root, "output", "reports", "latest-report.html");
    openLocalPath(p);
    return { ok: true, message: `Opened **QA-RAG HTML Report** (\`${p}\`).`, audit: auditWorkspaceSetup(root) };
  }
  if (action === "open_ortoni_report") {
    const p = path.resolve(root, "automation", "ortoni-report", "index.html");
    openLocalPath(p);
    return { ok: true, message: `Opened **Ortoni Report** (\`${p}\`).`, audit: auditWorkspaceSetup(root) };
  }
  if (action === "init_ide") {
    const setup = initIdeSetup(root);
    const idx = runIndex({ root });
    return {
      ok: true,
      message: `### IDE & Local RAG Initialized!\n- Configured **VS Code**, **Claude**, and **IntelliJ IDEA** (${setup.created.length} files).\n- Indexed **${idx.totalFiles} files** (${idx.totalChunks} chunks) into \`.qa-rag/index.sqlite\`.`,
      audit: auditWorkspaceSetup(root),
    };
  }
  if (action === "install_playwright") {
    const autoDir = path.resolve(root, "automation");
    if (!fs.existsSync(path.join(autoDir, "package.json"))) {
      throw new Error(`automation/package.json not found in ${root}.`);
    }
    execSync("npm install", { cwd: autoDir, stdio: "pipe", maxBuffer: 20 * 1024 * 1024 });
    execSync("npx playwright install chromium", { cwd: autoDir, stdio: "pipe", maxBuffer: 20 * 1024 * 1024 });
    return {
      ok: true,
      message: `### Playwright Installed Successfully!\n- Installed dependencies & Chromium inside \`${autoDir}\`.\n- You can now click **▶ Run Tests** to execute Playwright!`,
      audit: auditWorkspaceSetup(root),
    };
  }
  if (action === "run_self_test") {
    const out = execSync("npm test", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const passMatch = out.match(/pass\s+(\d+)/i);
    const failMatch = out.match(/fail\s+(\d+)/i);
    return {
      ok: true,
      message: `### Engine Self-Test Passed!\n- Passed: **${passMatch ? passMatch[1] : "all"}** | Failed: **${failMatch ? failMatch[1] : "0"}**`,
      audit: auditWorkspaceSetup(root),
    };
  }
  throw new Error(`Unsupported action: ${action}`);
}

export function startBotServer({ root = process.cwd(), port = 4310 } = {}) {
  const server = http.createServer((req, res) => {
    const url = req.url || "/";
    if (req.method === "GET" && (url === "/" || url === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderHtml());
      return;
    }

    if (req.method === "GET" && url === "/api/audit") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(auditWorkspaceSetup(root)));
      return;
    }

    if (req.method === "POST" && (url === "/api/chat" || url === "/api/save-env" || url === "/api/create-repo" || url === "/api/sync-jira" || url === "/api/run-tests" || url === "/api/action")) {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", async () => {
        try {
          const parsed = JSON.parse(body || "{}");
          let result;
          if (url === "/api/chat") {
            result = answerBotQuestion(parsed.message, root);
          } else if (url === "/api/save-env") {
            result = saveEnvFields(root, parsed);
          } else if (url === "/api/create-repo") {
            result = await createGitHubRepository({ root, ...parsed });
          } else if (url === "/api/action") {
            result = handleQuickAction(parsed.action, root);
          } else if (url === "/api/sync-jira") {
            const jira = await runJiraSyncToExcel({ root, issueKey: parsed.issueKey, jql: parsed.jql });
            const automation = parsed.alsoGenerateAutomation ? runGenerateAutomation({ root }) : null;
            result = { jira, automation, audit: auditWorkspaceSetup(root) };
          } else {
            if (parsed.autoGenerate) {
              try {
                runGenerateAutomation({ root });
              } catch {
                // Continue even if Excel has no rows yet
              }
            }
            const prevHeadless = process.env.HEADLESS;
            const prevBrowser = process.env.BROWSER;
            process.env.HEADLESS = parsed.headless === false ? "false" : "true";
            process.env.BROWSER = parsed.headless === false ? "chrome" : "chromium";
            try {
              const safeKey = parsed.issueKey ? String(parsed.issueKey).replace(/[^a-zA-Z0-9_-]/g, "") : "";
              const testCmd = safeKey ? `npm --prefix automation test -- --grep ${safeKey}` : undefined;
              const execution = await runExecutionAndSync({
                root,
                testCmd,
                dryRunJira: parsed.dryRunJira !== false,
              });
              result = { execution, audit: auditWorkspaceSetup(root) };
            } finally {
              if (prevHeadless === undefined) delete process.env.HEADLESS;
              else process.env.HEADLESS = prevHeadless;
              if (prevBrowser === undefined) delete process.env.BROWSER;
              else process.env.BROWSER = prevBrowser;
            }
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr ? addr.port : port;
      resolve({ server, url: `http://127.0.0.1:${actualPort}`, port: actualPort });
    });
  });
}
