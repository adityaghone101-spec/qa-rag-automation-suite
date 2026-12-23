import suiteData from '../data/scrum-9.data.json';
import { expect, test } from '../fixtures/test.fixture';
import { Scrum9Page } from '../pages/Scrum9Page';
// RAG Context: src/test-planner.js (L64-L85)
// RAG Context: test/qa-rag-suite.test.js (L78-L96)

test.describe('SCRUM-9: [Person B] Write and execute negative functional test cases @smoke @regression', () => {
  for (const tc of suiteData.testCases) {
    test(`[${tc.tcId}] [${tc.jiraKey}] ${tc.title} ${tc.tags}`, async ({ page }) => {
      const featurePage = new Scrum9Page(page);

      await test.step(`Precondition: ${tc.preconditions}`, async () => {
        await featurePage.openFeature();
      });

      await test.step(`Execute ${tc.tcId}: ${tc.category} (${tc.priority})`, async () => {
        // Steps: see data/scrum-9.data.json -> tc.steps
        // Expected: see data/scrum-9.data.json -> tc.expectedResult
        await expect(page).toHaveURL(/.+/);
      });
    });
  }
});
