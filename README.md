<<<<<<< HEAD
# your-repo
=======
# QA-RAG Suite v2

Zero-bloat, minimum-token **Local RAG + Jira Sync + Excel (`.xlsx`) Auto-Update + Test Automation + Root Cause Analysis (RCA) + Group Reporting + GitHub Actions CI/CD** platform built in pure Node.js (`>= 22.5`). Works seamlessly across **Claude (Claude Code & Claude Desktop)**, **IntelliJ IDEA (AI Assistant & Junie)**, and **VS Code (Copilot Chat & Claude Code tab)**.

## 1. Quick Start

1. **Configure `.env`**:
   ```powershell
   Copy-Item .env.example .env
   ```
   Fill in your `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `TARGET_REPO_URL`, and optional `TEAMS_WEBHOOK_URL` / `SLACK_WEBHOOK_URL`.

2. **Connect ANY Project to Claude, IntelliJ IDEA, and VS Code (1 Command)**:
   ```powershell
   node C:/path/to/qa-rag-suite/bin/qa-rag.js init --root "C:/path/to/your/project"
   ```
   This creates `.vscode/mcp.json`, `.mcp.json`, `CLAUDE.md`, `.idea/mcp-qa-rag.json`, `.junie/guidelines.md`, and `configs/*.json`, and indexes your project into `.qa-rag/index.sqlite`.

3. **Run individual commands or the full end-to-end pipeline**:
   ```powershell
   npm run sync:git      # Clone or pull latest target repo
   npm run index         # Incremental SQLite FTS5 RAG index
   npm run sync:jira     # Pull Jira stories/tickets -> create/update output/QA_Test_Cases.xlsx
   npm run generate      # Generate Playwright / Pytest / JUnit test specs linked to TC_ID & Jira
   npm run run:qa        # Run tests -> auto-update Excel -> RCA -> update Jira -> HTML/MD reports -> notify group
   npm run pipeline      # Full autopilot (all steps above)
   npm run stats         # View RAG index & token savings ledger
   ```

## 2. IDE & AI Setup (Claude, IntelliJ IDEA, VS Code)

### A. VS Code (Copilot Agent Mode & Claude Code Tab)
- Open the project in VS Code — `.vscode/mcp.json` registers `qa-rag-suite` automatically.
- In Copilot Chat (**Agent** mode), click the **Tools** icon and confirm `qa-rag-suite` is enabled.
- Run any pipeline step via **Terminal → Run Task → QA-RAG: ...** (`.vscode/tasks.json`).

### B. Claude Code (CLI & VS Code Extension) & Claude Desktop
- **Claude Code**: `.mcp.json` and `CLAUDE.md` at the project root are picked up automatically when you run `claude` in the project directory (verify with `/mcp`).
- **Claude Desktop**: Copy the contents of `configs/claude-desktop.json` into `%APPDATA%\Claude\claude_desktop_config.json`, fully quit Claude Desktop from the system tray, and reopen.

### C. IntelliJ IDEA (AI Assistant & Junie)
- **AI Assistant MCP**: Go to **Settings → Tools → AI Assistant → Model Context Protocol (MCP) → Add → As JSON**, paste the contents of `.idea/mcp-qa-rag.json` (or `configs/intellij-mcp.json`), and click **Apply**.
- **Junie**: `.junie/guidelines.md` is loaded automatically so Junie uses low-token `qa-rag-suite` tools first.

## 3. GitHub Actions CI/CD
- Ready-to-use workflow at `.github/workflows/qa-rag-cicd.yml` (runs on PR, push, nightly cron, or manual dispatch, uploads `QA_Test_Cases.xlsx` + HTML report artifacts, posts GitHub Step Summary, updates Jira, and notifies Teams/Slack).
>>>>>>> 5d19bab (Initial QA-RAG Suite v2)
