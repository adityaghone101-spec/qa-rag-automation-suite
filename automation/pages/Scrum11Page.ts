import { Page } from '@playwright/test';
import { BasePage } from './BasePage';


/**
 * Page Object for SCRUM-11: [Person A + B] Cross-review all 21 test cases
 * Add your stable data-testid / role locators and page actions here.
 */
export class Scrum11Page extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openFeature(): Promise<void> {
    await this.open();
  }
}
