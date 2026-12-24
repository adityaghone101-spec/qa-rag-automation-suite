import { Page } from '@playwright/test';
import { BasePage } from './BasePage';


/**
 * Page Object for SCRUM-6: [QA] Login Module – Prepare and Execute Test Cases (AutomationExercise)
 * Add your stable data-testid / role locators and page actions here.
 */
export class Scrum6Page extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async openFeature(): Promise<void> {
    await this.open();
  }
}
