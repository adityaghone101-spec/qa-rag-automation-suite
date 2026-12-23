import { expect, Locator, Page } from '@playwright/test';
import { envConfig } from '../config/env.config';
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
  }

  async clickWithHighlight(locator: Locator, label = 'click'): Promise<void> {
    await expect(locator).toBeVisible();
    await highlightElement(locator, label);
    await locator.click();
  }

  async fillWithHighlight(locator: Locator, value: string, label = 'fill'): Promise<void> {
    await expect(locator).toBeVisible();
    await highlightElement(locator, label);
    await locator.fill(value);
  }
}
