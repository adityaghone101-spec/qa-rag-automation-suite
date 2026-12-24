import { Page } from '@playwright/test';
import { BasePage } from './BasePage';


/**
 * Page Object for SCRUM-12: [Person A + B] Log defects, merge results and complete summary sheet
 * Add your stable data-testid / role locators and page actions here.
 */
export class Scrum12Page extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openFeature(): Promise<void> {
    await this.open();
  }
}
