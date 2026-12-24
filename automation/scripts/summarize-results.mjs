import fs from "node:fs";
import path from "node:path";

const resultsPath = path.resolve(process.cwd(), "test-results", "results.json");
if (!fs.existsSync(resultsPath)) {
  console.log("No test-results/results.json found yet. Run `npm test` first.");
  process.exit(0);
}
const raw = JSON.parse(fs.readFileSync(resultsPath, "utf8"));
const stats = raw.stats || {};
console.log(
  JSON.stringify(
    {
      resultsFile: resultsPath,
      expected: stats.expected ?? 0,
      unexpected: stats.unexpected ?? 0,
      flaky: stats.flaky ?? 0,
      skipped: stats.skipped ?? 0,
      durationMs: Math.round(stats.duration ?? 0),
    },
    null,
    2
  )
);
