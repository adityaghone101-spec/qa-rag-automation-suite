import { APIRequestContext } from '@playwright/test';
import { envConfig } from '../config/env.config';

export interface TestAccount {
  name: string;
  email: string;
  password: string;
  ephemeral: boolean;
}

/**
 * Returns the configured test account from .env, or provisions a disposable
 * AutomationExercise account via /api/createAccount when credentials are not set.
 */
export async function ensureTestAccount(request: APIRequestContext, prefix = 'qa'): Promise<TestAccount> {
  if (envConfig.testUser.email && envConfig.testUser.password) {
    return {
      name: envConfig.testUser.name,
      email: envConfig.testUser.email,
      password: envConfig.testUser.password,
      ephemeral: false,
    };
  }

  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const account: TestAccount = {
    name: `${envConfig.testUser.name} ${unique}`,
    email: `${prefix}.${unique}@example.com`,
    password: `QaPass!${unique}`,
    ephemeral: true,
  };

  const createUrl = new URL('/api/createAccount', envConfig.appUrl).toString();
  const response = await request.post(createUrl, {
    form: {
      name: account.name,
      email: account.email,
      password: account.password,
      title: 'Mr',
      birth_date: '15',
      birth_month: '6',
      birth_year: '1995',
      firstname: 'QA',
      lastname: 'Automation',
      company: 'QA Suite',
      address1: '123 Test Street',
      address2: 'Suite 100',
      country: 'United States',
      zipcode: '10001',
      state: 'NY',
      city: 'New York',
      mobile_number: '5551234567',
    },
  });

  const body = await response.text();
  if (!response.ok() || !body.includes('201')) {
    throw new Error(`Failed to provision test account (${response.status()}): ${body}`);
  }

  return account;
}

export async function cleanupTestAccount(request: APIRequestContext, account: TestAccount | undefined): Promise<void> {
  if (!account || !account.ephemeral) return;
  const deleteUrl = new URL('/api/deleteAccount', envConfig.appUrl).toString();
  await request
    .delete(deleteUrl, {
      form: {
        email: account.email,
        password: account.password,
      },
    })
    .catch(() => {});
}
