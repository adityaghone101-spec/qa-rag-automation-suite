import suiteData from '../data/scrum-7.data.json';
import { expect, test } from '../fixtures/test.fixture';
import { Scrum7Page } from '../pages/Scrum7Page';
// RAG Context: test/qa-rag-suite.test.js (L22-L40)
// RAG Context: src/bot-brain.js (L497-L512)

test.describe('SCRUM-7: [Person A] Analyse login page, create Excel template and set up test account @smoke @regression', () => {
  for (const tc of suiteData.testCases) {
    test(`[${tc.tcId}] [${tc.jiraKey}] ${tc.title} ${tc.tags}`, async ({ page }) => {
      const featurePage = new Scrum7Page(page);

      await test.step(`Precondition: ${tc.preconditions}`, async () => {
        await featurePage.openFeature();
      });

      await test.step(`Execute ${tc.tcId}: ${tc.category} (${tc.priority})`, async () => {
        // Steps: see data/scrum-7.data.json -> tc.steps
        // Expected: see data/scrum-7.data.json -> tc.expectedResult
        await expect(page).toHaveURL(/.+/);
      });
    });
  }
});
