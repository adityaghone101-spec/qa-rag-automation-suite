import { estimateTokens } from "./config.js";

function extractAcceptanceCriteria(issue) {
  const lines = [];
  const source = `${issue.acceptanceCriteria || ""}\n${issue.description || ""}`;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-*•\d.)]+\s*/, "");
    if (!line || line.length < 8) continue;
    if (
      /^(given|when|then|and|should|must|user|verify|ensure|allow|prevent|display|return|validate)/i.test(line) ||
      issue.acceptanceCriteria
    ) {
      lines.push(line);
    }
  }
  return [...new Set(lines)].slice(0, 8);
}

function mapPriority(jiraPriority) {
  const p = String(jiraPriority || "").toLowerCase();
  if (p.includes("highest") || p.includes("blocker") || p.includes("critical")) return "P0";
  if (p.includes("high")) return "P1";
  if (p.includes("low")) return "P3";
  return "P2";
}

function detectTestType(issue) {
  const text = `${issue.summary} ${issue.description} ${(issue.labels || []).join(" ")}`.toLowerCase();
  if (/\b(api|endpoint|rest|graphql|webhook|status code|json|payload)\b/.test(text)) return "API";
  if (/\b(login|auth|token|permission|role|rbac|xss|csrf|security)\b/.test(text)) return "Security";
  return "E2E";
}

function deterministicCasesForIssue(issue, ragHits = []) {
  const priority = mapPriority(issue.priority);
  const testType = detectTestType(issue);
  const acList = extractAcceptanceCriteria(issue);
  const locatorHint = ragHits.find((h) => h.kind === "page-object")?.path || ragHits[0]?.path || "";
  const cases = [];
  let seq = 1;

  const nextId = () => `TC-${issue.key}-${String(seq++).padStart(2, "0")}`;

  // 1. Happy Path / Primary AC scenarios
  if (acList.length > 0) {
    for (const ac of acList.slice(0, 4)) {
      cases.push({
        TC_ID: nextId(),
        Jira_Key: issue.key,
        Story_Summary: issue.summary,
        Title: `Verify: ${ac.slice(0, 90)}`,
        Category: "Positive",
        Priority: priority,
        Test_Type: testType,
        Preconditions: `System is running; test user and required data for ${issue.key} are ready.`,
        Steps: `1. Navigate/invoke flow for "${issue.summary}".\n2. Perform action for AC: ${ac}.\n3. Capture response/UI state.`,
        Expected_Result: `Requirement satisfied without errors: ${ac}`,
        Automation_File: locatorHint ? `/* reuse ${locatorHint} */` : "",
      });
    }
  } else {
    cases.push({
      TC_ID: nextId(),
      Jira_Key: issue.key,
      Story_Summary: issue.summary,
      Title: `Happy Path: ${issue.summary}`,
      Category: "Positive",
      Priority: priority,
      Test_Type: testType,
      Preconditions: `Application is accessible and test data for ${issue.key} exists.`,
      Steps: `1. Open feature for ${issue.key}.\n2. Execute primary workflow with valid inputs.\n3. Verify state persistence and UI/API response.`,
      Expected_Result: `${issue.summary} completes successfully with expected output.`,
      Automation_File: "",
    });
  }

  // 2. Negative / Invalid input validation
  cases.push({
    TC_ID: nextId(),
    Jira_Key: issue.key,
    Story_Summary: issue.summary,
    Title: `Negative Validation: Invalid or missing inputs for ${issue.summary}`,
    Category: "Negative",
    Priority: priority === "P0" ? "P0" : "P1",
    Test_Type: testType,
    Preconditions: `User is on the entry point for ${issue.key}.`,
    Steps: `1. Submit empty, malformed, or out-of-range inputs.\n2. Observe validation feedback and backend response.`,
    Expected_Result: `Clear validation error is displayed; invalid state is rejected safely (HTTP 400/422 or inline error).`,
    Automation_File: "",
  });

  // 3. Boundary / Edge case
  cases.push({
    TC_ID: nextId(),
    Jira_Key: issue.key,
    Story_Summary: issue.summary,
    Title: `Boundary & Edge Case: Limits, special characters, and idempotency for ${issue.key}`,
    Category: "Boundary",
    Priority: "P2",
    Test_Type: testType,
    Preconditions: `Standard test environment for ${issue.key}.`,
    Steps: `1. Test min/max field lengths, special/Unicode characters, and rapid double-submit.\n2. Verify no duplicate records or unhandled exceptions occur.`,
    Expected_Result: `Boundary values handled gracefully without crashes, truncation bugs, or duplicate submissions.`,
    Automation_File: "",
  });

  // 4. Security / Auth check when relevant
  if (testType === "Security" || /\b(login|auth|user|account|payment|admin|delete|update)\b/i.test(issue.summary)) {
    cases.push({
      TC_ID: nextId(),
      Jira_Key: issue.key,
      Story_Summary: issue.summary,
      Title: `Security & Authorization: Unauthorized access blocked for ${issue.key}`,
      Category: "Security",
      Priority: "P0",
      Test_Type: "Security",
      Preconditions: `Unauthenticated or low-privilege session.`,
      Steps: `1. Attempt to access or mutate ${issue.key} resource without valid role/token.\n2. Verify HTTP 401/403 and no sensitive data leakage.`,
      Expected_Result: `Access is denied cleanly with 401/403 and audit/error handling intact.`,
      Automation_File: "",
    });
  }

  return cases;
}

async function callLlmJson(llmConfig, systemPrompt, userPrompt, useSmart = false) {
  const model = useSmart ? llmConfig.modelSmart : llmConfig.modelFast;
  if (llmConfig.provider === "openai" && llmConfig.openaiApiKey) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${llmConfig.openaiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI error (${res.status}): ${await res.text()}`);
    const data = await res.json();
    return JSON.parse(data.choices?.[0]?.message?.content || "{}");
  }

  if (llmConfig.provider === "anthropic" && llmConfig.anthropicApiKey) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": llmConfig.anthropicApiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 1200,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic error (${res.status}): ${await res.text()}`);
    const data = await res.json();
    const txt = data.content?.[0]?.text || "{}";
    const jsonMatch = txt.match(/\{[\s\S]*\}/);
    return JSON.parse(jsonMatch ? jsonMatch[0] : "{}");
  }

  if (llmConfig.provider === "ollama") {
    const res = await fetch(`${llmConfig.ollamaBaseUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        format: "json",
        stream: false,
        prompt: `${systemPrompt}\n\n${userPrompt}`,
      }),
    });
    if (!res.ok) throw new Error(`Ollama error (${res.status}): ${await res.text()}`);
    const data = await res.json();
    return JSON.parse(data.response || "{}");
  }

  return null;
}

export async function planTestCasesForIssues(issues, { ragStore, config }) {
  const allCases = [];
  let llmUsed = false;

  for (const issue of issues) {
    // Low-token RAG lookup: only retrieve top-K compact chunks matching this Jira story
    const ragResult = ragStore
      ? ragStore.search(`${issue.key} ${issue.summary} ${issue.components.join(" ")}`, {
          topK: config.rag.topK,
          maxTokens: Math.min(config.rag.maxResponseTokens, 700),
        })
      : { hits: [] };

    let generated = null;
    if (config.llm.provider && config.llm.provider !== "none") {
      try {
        const compactContext = ragResult.hits
          .map((h) => `[${h.path}:${h.lineRange}] ${h.snippet.slice(0, 240)}`)
          .join("\n");
        const systemPrompt =
          'You are a Principal QA Architect. Return strict JSON: {"testCases":[{"Title":"","Category":"Positive|Negative|Boundary|Security|Regression","Priority":"P0|P1|P2|P3","Test_Type":"E2E|API|Security","Preconditions":"","Steps":"","Expected_Result":""}]}. Keep concise, deduplicated, max 6 cases.';
        const userPrompt = `Jira ${issue.key} (${issue.type}, ${issue.priority}): ${issue.summary}\nAC: ${issue.acceptanceCriteria}\nDesc: ${issue.description.slice(0, 600)}\nCode Context:\n${compactContext}`;

        const parsed = await callLlmJson(config.llm, systemPrompt, userPrompt, false);
        if (Array.isArray(parsed?.testCases) && parsed.testCases.length > 0) {
          llmUsed = true;
          generated = parsed.testCases.map((tc, idx) => ({
            TC_ID: `TC-${issue.key}-${String(idx + 1).padStart(2, "0")}`,
            Jira_Key: issue.key,
            Story_Summary: issue.summary,
            Title: tc.Title || issue.summary,
            Category: tc.Category || "Positive",
            Priority: tc.Priority || mapPriority(issue.priority),
            Test_Type: tc.Test_Type || detectTestType(issue),
            Preconditions: tc.Preconditions || "",
            Steps: tc.Steps || "",
            Expected_Result: tc.Expected_Result || "",
            Automation_File: "",
          }));
          if (ragStore) {
            ragStore.recordTokenSavings(
              `plan_llm:${issue.key}`,
              estimateTokens(issue.description) + (ragResult.totalRepoTokens || 0),
              estimateTokens(userPrompt)
            );
          }
        }
      } catch {
        // Graceful fallback to deterministic zero-token planner
      }
    }

    if (!generated) {
      generated = deterministicCasesForIssue(issue, ragResult.hits);
    }
    allCases.push(...generated);
  }

  return { testCases: allCases, llmUsed };
}
