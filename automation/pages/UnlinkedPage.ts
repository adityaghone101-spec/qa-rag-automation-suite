import { Page } from '@playwright/test';
import { BasePage } from './BasePage';


/**
 * Page Object for UNLINKED: 
 * Add your stable data-testid / role locators and page actions here.
 */
export class UnlinkedPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openFeature(): Promise<void> {
    await this.open();
  }
}
