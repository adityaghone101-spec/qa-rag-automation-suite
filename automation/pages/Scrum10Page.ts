import { Page } from '@playwright/test';
import { BasePage } from './BasePage';


/**
 * Page Object for SCRUM-10: [Person B] Write and execute security (SQLi, XSS) and long-input test cases
 * Add your stable data-testid / role locators and page actions here.
 */
export class Scrum10Page extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openFeature(): Promise<void> {
    await this.open();
  }
}
