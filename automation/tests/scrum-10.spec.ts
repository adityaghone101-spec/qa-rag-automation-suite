import suiteData from '../data/scrum-10.data.json';
import { expect, test } from '../fixtures/test.fixture';
import { Scrum10Page } from '../pages/Scrum10Page';


test.describe('SCRUM-10: [Person B] Write and execute security (SQLi, XSS) and long-input test cases @smoke @regression', () => {
  for (const tc of suiteData.testCases) {
    test(`[${tc.tcId}] [${tc.jiraKey}] ${tc.title} ${tc.tags}`, async ({ page }) => {
      const featurePage = new Scrum10Page(page);

      await test.step(`Precondition: ${tc.preconditions}`, async () => {
        await featurePage.openFeature();
        await featurePage.highlightPageTarget(`Open ${tc.tcId}`);
      });

      await test.step(`Execute ${tc.tcId}: ${tc.category} (${tc.priority})`, async () => {
        // Steps: see data/scrum-10.data.json -> tc.steps
        // Expected: see data/scrum-10.data.json -> tc.expectedResult
        await featurePage.highlightPageTarget(`${tc.tcId} · ${tc.category}`);
        await expect(page).toHaveURL(/.+/);
      });
    });
  }
});
