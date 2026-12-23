import { Locator, Page } from '@playwright/test';
import { browserConfig } from '../config/browser.config';

export async function highlightElement(locator: Locator, label = ''): Promise<void> {
  if (!browserConfig.highlight) return;
  try {
    await locator.evaluate((el, text) => {
      const htmlEl = el as HTMLElement;
      htmlEl.style.outline = '3px solid #ef4444';
      htmlEl.style.outlineOffset = '2px';
      if (text) htmlEl.setAttribute('data-qa-action', text);
    }, label);
  } catch {
    // Non-fatal highlight helper
  }
}

export async function waitForPageReady(page: Page): Promise<void> {
  await page.waitForLoadState('domcontentloaded');
}
