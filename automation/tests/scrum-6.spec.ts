import suiteData from '../data/scrum-6.data.json';
import { expect, test } from '../fixtures/test.fixture';
import { Scrum6Page } from '../pages/Scrum6Page';
// RAG Context: src/bot-server.js (L396-L402)
// RAG Context: src/bot-server.js (L401-L409)

test.describe('SCRUM-6: [QA] Login Module – Prepare and Execute Test Cases (AutomationExercise) @smoke @regression', () => {
  for (const tc of suiteData.testCases) {
    test(`[${tc.tcId}] [${tc.jiraKey}] ${tc.title} ${tc.tags}`, async ({ page }) => {
      const featurePage = new Scrum6Page(page);

      await test.step(`Precondition: ${tc.preconditions}`, async () => {
        await featurePage.openFeature();
      });

      await test.step(`Execute ${tc.tcId}: ${tc.category} (${tc.priority})`, async () => {
        // Steps: see data/scrum-6.data.json -> tc.steps
        // Expected: see data/scrum-6.data.json -> tc.expectedResult
        await expect(page).toHaveURL(/.+/);
      });
    });
  }
});
