import { Locator, Page } from '@playwright/test';
import { browserConfig } from '../config/browser.config';

export async function highlightElement(locator: Locator, label = 'QA Action'): Promise<void> {
  if (!browserConfig.highlight) return;
  try {
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await locator.evaluate((el, text) => {
      const htmlEl = el as HTMLElement;
      htmlEl.style.outline = '3px solid #ef4444';
      htmlEl.style.outlineOffset = '3px';
      htmlEl.style.boxShadow = '0 0 14px rgba(239, 68, 68, 0.75)';
      htmlEl.style.transition = 'outline 0.15s ease, box-shadow 0.15s ease';

      const prev = document.getElementById('__qa_rag_highlight_badge');
      if (prev) prev.remove();

      const rect = htmlEl.getBoundingClientRect();
      const badge = document.createElement('div');
      badge.id = '__qa_rag_highlight_badge';
      badge.textContent = text || 'QA Action';
      Object.assign(badge.style, {
        position: 'fixed',
        left: `${Math.max(8, Math.min(window.innerWidth - 220, rect.left))}px`,
        top: `${Math.max(8, rect.top - 28)}px`,
        background: '#ef4444',
        color: '#ffffff',
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        fontWeight: '700',
        padding: '3px 8px',
        borderRadius: '6px',
        zIndex: '2147483647',
        pointerEvents: 'none',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      });
      document.body.appendChild(badge);
    }, label);

    if (browserConfig.slowMo > 0) {
      await locator.page().waitForTimeout(Math.min(browserConfig.slowMo, 2000));
    }
  } catch {
    // Non-fatal highlight helper
  }
}

export async function waitForPageReady(page: Page): Promise<void> {
  await page.waitForLoadState('domcontentloaded');
}
