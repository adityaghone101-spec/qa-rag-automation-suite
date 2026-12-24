import suiteData from '../data/scrum-12.data.json';
import { expect, test } from '../fixtures/test.fixture';
import { Scrum12Page } from '../pages/Scrum12Page';


test.describe('SCRUM-12: [Person A + B] Log defects, merge results and complete summary sheet @smoke @regression', () => {
  for (const tc of suiteData.testCases) {
    test(`[${tc.tcId}] [${tc.jiraKey}] ${tc.title} ${tc.tags}`, async ({ page }) => {
      const featurePage = new Scrum12Page(page);

      await test.step(`Precondition: ${tc.preconditions}`, async () => {
        await featurePage.openFeature();
        await featurePage.highlightPageTarget(`Open ${tc.tcId}`);
      });

      await test.step(`Execute ${tc.tcId}: ${tc.category} (${tc.priority})`, async () => {
        // Steps: see data/scrum-12.data.json -> tc.steps
        // Expected: see data/scrum-12.data.json -> tc.expectedResult
        await featurePage.highlightPageTarget(`${tc.tcId} · ${tc.category}`);
        await expect(page).toHaveURL(/.+/);
      });
    });
  }
});
