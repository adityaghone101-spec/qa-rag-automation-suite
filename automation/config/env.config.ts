import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const envConfig = {
  appUrl: process.env.APP_URL || process.env.BASE_URL || 'https://automationexercise.com',
  testUser: {
    name: process.env.TEST_USER_NAME || 'QA Automation User',
    email: process.env.TEST_USER_EMAIL || '',
    password: process.env.TEST_USER_PASSWORD || '',
  },
  isCI: process.env.CI === 'true',
  workers: Number(process.env.WORKERS || (process.env.CI === 'true' ? 2 : 1)),
  retries: Number(process.env.RETRIES || (process.env.CI === 'true' ? 2 : 0)),
  timeouts: {
    test: 60_000,
    expect: 10_000,
    action: 15_000,
    navigation: 30_000,
  },
} as const;
