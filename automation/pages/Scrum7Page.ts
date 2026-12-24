import { Page } from '@playwright/test';
import { BasePage } from './BasePage';


/**
 * Page Object for SCRUM-7: [Person A] Analyse login page, create Excel template and set up test account
 * Add your stable data-testid / role locators and page actions here.
 */
export class Scrum7Page extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openFeature(): Promise<void> {
    await this.open();
  }
}
