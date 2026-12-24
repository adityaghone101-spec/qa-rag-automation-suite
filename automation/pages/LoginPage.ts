import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';

/**
 * Page Object for the AutomationExercise Login Module (/login).
 * Covers login form controls, validation messages, signup form visibility,
 * authenticated session state, and logout flow.
 */
export class LoginPage extends BasePage {
  readonly loginHeading: Locator;
  readonly loginEmailInput: Locator;
  readonly loginPasswordInput: Locator;
  readonly loginButton: Locator;
  readonly loginErrorMessage: Locator;

  readonly signupHeading: Locator;
  readonly signupNameInput: Locator;
  readonly signupEmailInput: Locator;
  readonly signupButton: Locator;

  readonly loggedInBanner: Locator;
  readonly logoutLink: Locator;
  readonly loginNavLink: Locator;
  readonly consentButton: Locator;

  constructor(page: Page) {
    super(page);
    this.loginHeading = page.locator('.login-form h2');
    this.loginEmailInput = page.locator('input[data-qa="login-email"]');
    this.loginPasswordInput = page.locator('input[data-qa="login-password"]');
    this.loginButton = page.locator('button[data-qa="login-button"]');
    this.loginErrorMessage = page.locator('.login-form form p');

    this.signupHeading = page.locator('.signup-form h2');
    this.signupNameInput = page.locator('input[data-qa="signup-name"]');
    this.signupEmailInput = page.locator('input[data-qa="signup-email"]');
    this.signupButton = page.locator('button[data-qa="signup-button"]');

    this.loggedInBanner = page.locator('a', { hasText: 'Logged in as' });
    this.logoutLink = page.locator('a[href="/logout"]');
    this.loginNavLink = page.locator('a[href="/login"]');
    this.consentButton = page.locator('button.fc-cta-consent, button:has-text("Consent")').first();
  }

  async openLoginPage(): Promise<void> {
    await this.open('/login');
    await this.dismissConsentIfVisible();
    await expect(this.loginHeading).toBeVisible();
  }

  async dismissConsentIfVisible(): Promise<void> {
    if (await this.consentButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await this.consentButton.click().catch(() => {});
    }
  }

  async login(email: string, password: string): Promise<void> {
    if (email !== '') {
      await this.fillWithHighlight(this.loginEmailInput, email, 'Enter Login Email');
    } else {
      await this.loginEmailInput.clear();
    }

    if (password !== '') {
      await this.fillWithHighlight(this.loginPasswordInput, password, 'Enter Login Password');
    } else {
      await this.loginPasswordInput.clear();
    }

    await this.clickWithHighlight(this.loginButton, 'Click Login');
  }

  async loginWithEnterKey(email: string, password: string): Promise<void> {
    await this.fillWithHighlight(this.loginEmailInput, email, 'Enter Login Email');
    await this.fillWithHighlight(this.loginPasswordInput, password, 'Enter Login Password');
    await this.loginPasswordInput.press('Enter');
  }

  async logout(): Promise<void> {
    await this.clickWithHighlight(this.logoutLink, 'Click Logout');
    await expect(this.page).toHaveURL(/\/login/);
    await expect(this.loginHeading).toBeVisible();
  }

  async expectLoggedIn(expectedName?: string): Promise<void> {
    await expect(this.loggedInBanner).toBeVisible();
    await expect(this.logoutLink).toBeVisible();
    if (expectedName) {
      await expect(this.loggedInBanner).toContainText(expectedName);
    }
  }

  async expectInvalidCredentialsError(): Promise<void> {
    await expect(this.loginErrorMessage).toBeVisible();
    await expect(this.loginErrorMessage).toHaveText('Your email or password is incorrect!');
    await expect(this.page).toHaveURL(/\/login/);
  }

  async getValidationMessage(locator: Locator): Promise<string> {
    return locator.evaluate((el) => (el as HTMLInputElement).validationMessage);
  }
}
