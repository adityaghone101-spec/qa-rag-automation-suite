# QA-RAG Suite — Low-Token Agent Rules

Always minimize token usage when planning, automating, or triaging tests:
1. Call `rag_search` instead of reading entire directories or large files.
2. Call `jira_sync_to_excel` instead of fetching raw Jira payloads — it strips 90%+ noise and writes/updates `output/QA_Test_Cases.xlsx`.
3. Call `generate_automation` to scaffold Playwright / Pytest / JUnit tests tagged with `[TC_ID] [JIRA_KEY]`.
4. Call `run_and_sync_all` to execute tests, auto-update Excel, run Root Cause Analysis (RCA), update Jira (Resolved/Open), generate HTML/MD reports, and notify the group.
5. Call `token_stats` to monitor cumulative token savings.
