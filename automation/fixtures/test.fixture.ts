import { expect, Page, test as base, TestInfo } from '@playwright/test';
import { BasePage } from '../pages/BasePage';
import { LoginPage } from '../pages/LoginPage';

interface AppFixtures {
  _autoScreenshots: void;
  basePage: BasePage;
  loginPage: LoginPage;
}

const STEP_SCREENSHOTS_ENABLED = (process.env.STEP_SCREENSHOTS ?? 'true').toLowerCase() !== 'false';
let activeTestContext: { page: Page; testInfo: TestInfo; stepIndex: number } | null = null;

async function attachScreenshot(name: string, fullPage = false): Promise<void> {
  if (!activeTestContext) return;
  try {
    const buf = await activeTestContext.page.screenshot({ fullPage });
    await activeTestContext.testInfo.attach(name, { body: buf, contentType: 'image/png' });
  } catch {
    // Ignore if page already closed
  }
}

export const test = base.extend<AppFixtures>({
  _autoScreenshots: [
    async ({ page }, use, testInfo) => {
      activeTestContext = { page, testInfo, stepIndex: 0 };
      try {
        await use();
      } finally {
        if (testInfo.status !== testInfo.expectedStatus) {
          await attachScreenshot('test-fail-final', true);
        }
        activeTestContext = null;
      }
    },
    { auto: true },
  ],
  basePage: async ({ page }, use) => {
    await use(new BasePage(page));
  },
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
});

const originalStep = test.step.bind(test);
(test as unknown as { step: typeof test.step }).step = (async <T>(
  title: string,
  body: Parameters<typeof test.step<T>>[1],
  options?: Parameters<typeof test.step<T>>[2],
): Promise<T> => {
  return originalStep(
    title,
    async (step) => {
      try {
        const result = await body(step);
        if (STEP_SCREENSHOTS_ENABLED && activeTestContext) {
          activeTestContext.stepIndex += 1;
          await attachScreenshot(`step-${activeTestContext.stepIndex}-pass`);
        }
        return result;
      } catch (err) {
        if (activeTestContext) {
          activeTestContext.stepIndex += 1;
          await attachScreenshot(`step-${activeTestContext.stepIndex}-fail`, true);
        }
        throw err;
      }
    },
    options,
  );
}) as typeof test.step;

export { expect };
