import { expect, Locator, Page } from '@playwright/test';
import { envConfig } from '../config/env.config';
import { browserConfig } from '../config/browser.config';
import { highlightElement, waitForPageReady } from '../utils/ui.helpers';

export class BasePage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async open(urlPath = ''): Promise<void> {
    const target = urlPath ? new URL(urlPath, envConfig.appUrl).toString() : envConfig.appUrl;
    await this.page.goto(target, { waitUntil: 'domcontentloaded' });
    await waitForPageReady(this.page);
    if (browserConfig.slowMo > 0) {
      await this.page.waitForTimeout(Math.min(browserConfig.slowMo, 1500));
    }
  }

  async clickWithHighlight(locator: Locator, label = 'Click'): Promise<void> {
    await expect(locator).toBeVisible();
    await highlightElement(locator, label);
    await locator.click();
  }

  async fillWithHighlight(locator: Locator, value: string, label = 'Fill'): Promise<void> {
    await expect(locator).toBeVisible();
    await highlightElement(locator, label);
    await locator.fill(value);
  }

  async highlightPageTarget(label = 'Verify Page'): Promise<void> {
    const candidate = this.page.locator('h1, h2, form, button, input').first();
    if (await candidate.isVisible().catch(() => false)) {
      await highlightElement(candidate, label);
    }
  }
}
