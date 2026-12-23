# QA-RAG Suite v2 — Simple Step-by-Step Setup Guide

> **Quick Mental Model — You Only Have 2 Folders:**
> | Folder | Example Path | Purpose |
> |---|---|---|
> | **1. Tool Folder** *(unzip once)* | `C:\Tools\qa-rag-suite` | Holds the reusable QA-RAG engine & Playwright runner. |
> | **2. Your Project Folder** *(clone here)* | `C:\Projects\your-project` | Holds your project code, your private `.env`, your Excel sheet & reports. |

---

## PART A — One-Time Tool Setup *(Do This ONCE on Your Laptop)*

### Step A1: Check Node.js & Git
Open **PowerShell** and run:
```powershell
node -v        # Needs v22.5.0 or higher (download from https://nodejs.org)
git --version  # Optional, needed for git clone/push
```

### Step A2: Unzip the Tool Into `C:\Tools\qa-rag-suite`
Extract `qa-rag-suite-v2-company-share.zip` so the files live in:
```text
C:\Tools\qa-rag-suite
```

### Step A3: Link `qa-rag` Globally & Install Playwright *(Run inside `C:\Tools\qa-rag-suite`)*
```powershell
cd C:\Tools\qa-rag-suite
npm link                              # Lets you run `qa-rag` from ANY project folder

cd C:\Tools\qa-rag-suite\automation
npm install                           # Installs Playwright, TypeScript & Ortoni Report
npx playwright install chromium       # Downloads Chromium browser
```
*(Done! You never need to repeat Part A again.)*

---

## PART B — Setup Your Project *(Do This ONCE Per Project)*

### Step B1: Clone Your Project Into Its Own Separate Folder
```powershell
mkdir C:\Projects
cd C:\Projects
git clone https://github.com/your-org/your-project.git
cd C:\Projects\your-project
```

### Step B2: Connect VS Code, Claude & IntelliJ + Build Local RAG Index *(Run inside `C:\Projects\your-project`)*
```powershell
cd C:\Projects\your-project
qa-rag init
```
This automatically wires up `.vscode/mcp.json`, `.mcp.json` + `CLAUDE.md`, `.idea/mcp-qa-rag.json`, and builds your local `.qa-rag/index.sqlite`.

### Step B3: Configure Your Private `.env` Credentials Using the Setup Bot *(Run inside `C:\Projects\your-project`)*
```powershell
cd C:\Projects\your-project
qa-rag bot
```
*(Windows 1-click option: drag-and-drop `C:\Projects\your-project` onto `C:\Tools\qa-rag-suite\Launch-QA-RAG-Bot.bat`.)*

1. Open **`http://127.0.0.1:4310`** in your browser.
2. Click **Configure `.env`** *(hover `?` on any field for step-by-step instructions)*.
3. Enter **your own** `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT_KEY`, `JIRA_JQL`, `APP_URL`, and optional `TARGET_REPO_URL` / `TEAMS_WEBHOOK_URL`.
4. Click **Save to `.env`** *(saved privately to `C:\Projects\your-project\.env`, never shared in Git)*.
5. Press `Ctrl + C` in PowerShell to stop the bot when finished.

---

## PART C — Daily QA Execution *(Run Anytime Inside `C:\Projects\your-project`)*

### Step C1: Pull Jira Stories → Create/Update Excel Test Cases
```powershell
cd C:\Projects\your-project
qa-rag sync-jira
```

### Step C2: Generate Playwright Automated Tests (POM + Data JSON + Specs)
```powershell
qa-rag generate-tests
```

### Step C3: Run Tests → Auto-Update Excel, RCA, Reports & Jira
Run a safe Jira dry-run first:
```powershell
qa-rag run --dry-run-jira
```
Once verified, run live *(also updates Jira tickets & notifies Teams/Slack if configured)*:
```powershell
qa-rag run
```

### Step C4: Open Your Excel Sheet & Visual Reports
```powershell
Start-Process .\output\QA_Test_Cases.xlsx
Start-Process .\output\reports\latest-report.html
```

---

## PART D — Before Pushing Code to GitHub (Safe PR & Feature Branch)
Never push directly to `main` and never commit `.env`:
```powershell
cd C:\Projects\your-project
git checkout main
git pull origin main
git checkout -b feature/v1.0.0-qa-tests
git status                    # Confirm .env is NOT listed
git add .
git commit -m "feat(qa): add automated tests"
git push -u origin feature/v1.0.0-qa-tests
```
Then open a **Pull Request** on GitHub and wait for CI checks before merging.

---

## Quick Troubleshooting & IDE Tips
- **VS Code:** Open `C:\Projects\your-project` → Copilot Chat (**Agent** mode) → check `qa-rag-suite` in Tools.
- **Claude Code:** Run `claude` inside `C:\Projects\your-project` → type `/mcp` to confirm `qa-rag-suite`.
- **Claude Desktop:** Copy `configs/claude-desktop.json` into `%APPDATA%\Claude\claude_desktop_config.json`, quit from system tray, and reopen.
- **IntelliJ IDEA:** **Settings → Tools → AI Assistant → MCP → Add → As JSON** → paste `configs/intellij-mcp.json`.
- **Offline Self-Test:** Run `npm test` inside `C:\Tools\qa-rag-suite` (expected: **4/4 passing**).
