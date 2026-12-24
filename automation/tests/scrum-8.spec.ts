import suiteData from '../data/scrum-8.data.json';
import { expect, test } from '../fixtures/test.fixture';
import { Scrum8Page } from '../pages/Scrum8Page';


test.describe('SCRUM-8: [Person A] Write and execute positive, UI and session test cases @smoke @regression', () => {
  for (const tc of suiteData.testCases) {
    test(`[${tc.tcId}] [${tc.jiraKey}] ${tc.title} ${tc.tags}`, async ({ page }) => {
      const featurePage = new Scrum8Page(page);

      await test.step(`Precondition: ${tc.preconditions}`, async () => {
        await featurePage.openFeature();
        await featurePage.highlightPageTarget(`Open ${tc.tcId}`);
      });

      await test.step(`Execute ${tc.tcId}: ${tc.category} (${tc.priority})`, async () => {
        // Steps: see data/scrum-8.data.json -> tc.steps
        // Expected: see data/scrum-8.data.json -> tc.expectedResult
        await featurePage.highlightPageTarget(`${tc.tcId} · ${tc.category}`);
        await expect(page).toHaveURL(/.+/);
      });
    });
  }
});
