import { Page } from '@playwright/test';
import { BasePage } from './BasePage';


/**
 * Page Object for SCRUM-8: [Person A] Write and execute positive, UI and session test cases
 * Add your stable data-testid / role locators and page actions here.
 */
export class Scrum8Page extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openFeature(): Promise<void> {
    await this.open();
  }
}
