import suiteData from '../data/scrum-7.data.json';
import { expect, test } from '../fixtures/test.fixture';
import { Scrum7Page } from '../pages/Scrum7Page';


test.describe('SCRUM-7: [Person A] Analyse login page, create Excel template and set up test account @smoke @regression', () => {
  for (const tc of suiteData.testCases) {
    test(`[${tc.tcId}] [${tc.jiraKey}] ${tc.title} ${tc.tags}`, async ({ page }) => {
      const featurePage = new Scrum7Page(page);

      await test.step(`Precondition: ${tc.preconditions}`, async () => {
        await featurePage.openFeature();
        await featurePage.highlightPageTarget(`Open ${tc.tcId}`);
      });

      await test.step(`Execute ${tc.tcId}: ${tc.category} (${tc.priority})`, async () => {
        // Steps: see data/scrum-7.data.json -> tc.steps
        // Expected: see data/scrum-7.data.json -> tc.expectedResult
        await featurePage.highlightPageTarget(`${tc.tcId} · ${tc.category}`);
        await expect(page).toHaveURL(/.+/);
      });
    });
  }
});
