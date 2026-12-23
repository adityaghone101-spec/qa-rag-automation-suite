import { getRecentChangedFiles } from "./git-sync.js";

const RCA_RULES = [
  {
    category: "LOCATOR_DRIFT",
    pattern: /(waiting for locator|strict mode violation|element is not attached|selector resolved to|no such element|element not interactable|timeout.*locator)/i,
    shouldReopenJira: false,
    suggestedFix:
      "UI selector changed or element detached. Inspect recent frontend PRs, switch to stable data-testid / role locators, and update Page Object.",
  },
  {
    category: "ENV_OR_NETWORK",
    pattern: /(econnrefused|enotfound|etimedout|net::err_|502 bad gateway|503 service unavailable|504 gateway|socket hang up|fetch failed)/i,
    shouldReopenJira: false,
    suggestedFix:
      "Target environment or upstream API was unreachable. Verify staging service health, DNS/VPN, and retry before logging a product defect.",
  },
  {
    category: "AUTH_OR_DATA",
    pattern: /(401 unauthorized|403 forbidden|invalid token|jwt expired|csrf|seed data|duplicate key|unique constraint|user not found)/i,
    shouldReopenJira: false,
    suggestedFix:
      "Authentication token expired or test data is out of sync. Refresh test credentials/storageState and isolate per-test seed data.",
  },
  {
    category: "FLAKY_TIMING",
    pattern: /(timeout \d+ms exceeded|navigation timeout|detached from dom|element is obscured|intercepted pointer events|animation)/i,
    shouldReopenJira: false,
    suggestedFix:
      "Timing/race condition detected. Replace hard sleeps with network/state assertions (waitForResponse / expect.toBeVisible) and check flake history.",
  },
  {
    category: "ASSERTION_REGRESSION",
    pattern: /(assertionerror|expect\(.*\)\.|expected.*received|expected.*to equal|expected.*to contain|status.*500|internal server error)/i,
    shouldReopenJira: true,
    suggestedFix:
      "Functional assertion or HTTP 500 regression detected. Compare expected vs actual against Jira Acceptance Criteria and recent commits; reopen/flag Jira ticket.",
  },
];

function findSuspectedFiles(result, recentCommits) {
  const hay = `${result.file || ""} ${result.title || ""} ${result.errorSummary || ""}`.toLowerCase();
  const matched = new Set();
  for (const commit of recentCommits) {
    for (const f of commit.files || []) {
      const base = f.split("/").pop()?.replace(/\.[^.]+$/, "").toLowerCase() || "";
      if (base.length >= 3 && hay.includes(base)) {
        matched.add(`${f} (${commit.sha})`);
      }
    }
  }
  return Array.from(matched).slice(0, 5);
}

export function analyzeFailures(results, { repoDir, ragStore = null }) {
  const failures = results.filter((r) => r.status === "FAIL" || r.status === "FLAKY");
  if (failures.length === 0) return [];

  const recentCommits = repoDir ? getRecentChangedFiles(repoDir, 8) : [];
  const findings = [];

  for (const f of failures) {
    const errText = `${f.errorSummary || ""} ${f.rawError || ""}`;
    const flakeInfo = ragStore ? ragStore.getFlakeScore(f.tcId) : { runs: 1, transitions: 0, flakeRate: 0 };

    let matchedRule = RCA_RULES.find((r) => r.pattern.test(errText));
    if (!matchedRule) {
      matchedRule = {
        category: "RUNTIME_EXCEPTION",
        shouldReopenJira: true,
        suggestedFix:
          "Unhandled runtime error during test execution. Review top stack frame and correlate with latest commit changes.",
      };
    }

    // Override to FLAKY_TIMING if historical flip rate is high (>= 0.4 across >= 3 runs)
    let category = matchedRule.category;
    let suggestedFix = matchedRule.suggestedFix;
    let shouldReopenJira = matchedRule.shouldReopenJira;

    if (flakeInfo.runs >= 3 && flakeInfo.flakeRate >= 0.4 && category !== "ASSERTION_REGRESSION") {
      category = "FLAKY_TIMING";
      shouldReopenJira = false;
      suggestedFix = `Test flipped pass/fail in ${Math.round(flakeInfo.flakeRate * 100)}% of recent runs. Quarantine or stabilize async waits & test data isolation.`;
    }

    const suspectedFiles = findSuspectedFiles(f, recentCommits);

    findings.push({
      tcId: f.tcId,
      jiraKey: f.jiraKey || "",
      title: f.title || f.tcId,
      category,
      confidence: suspectedFiles.length > 0 ? "HIGH" : "MEDIUM",
      flakeRate: flakeInfo.flakeRate,
      suspectedFiles,
      errorSummary: f.errorSummary || "No error output captured",
      suggestedFix,
      shouldReopenJira,
    });
  }

  return findings;
}
