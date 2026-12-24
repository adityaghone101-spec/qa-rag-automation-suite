import { Page } from '@playwright/test';
import { BasePage } from './BasePage';


/**
 * Page Object for SCRUM-9: [Person B] Write and execute negative functional test cases
 * Add your stable data-testid / role locators and page actions here.
 */
export class Scrum9Page extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openFeature(): Promise<void> {
    await this.open();
  }
}
