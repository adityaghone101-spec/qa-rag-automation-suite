import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export type SingleBrowser = 'chromium' | 'firefox' | 'webkit' | 'chrome' | 'msedge';
export type BrowserOption = SingleBrowser | 'all';

const envBrowser = process.env.BROWSER?.trim().toLowerCase();
const envHeadless = process.env.HEADLESS?.trim().toLowerCase();
const envSlowMo = process.env.SLOW_MO?.trim();
const envHighlight = process.env.HIGHLIGHT?.trim().toLowerCase();

const browserAliases: Record<string, BrowserOption> = {
  safari: 'webkit',
  edge: 'msedge',
};

function resolveBrowserName(defaultBrowser: BrowserOption): BrowserOption {
  const raw = envBrowser || defaultBrowser;
  const resolved = browserAliases[raw] ?? raw;
  const validOptions: readonly string[] = ['chromium', 'firefox', 'webkit', 'chrome', 'msedge', 'all'];
  if (!validOptions.includes(resolved)) {
    throw new Error(`Invalid browser "${raw}". Use one of: ${validOptions.join(', ')}.`);
  }
  return resolved as BrowserOption;
}

export const browserConfig = {
  browserName: resolveBrowserName('chrome'),
  headless: envHeadless !== undefined ? envHeadless === 'true' : process.env.CI === 'true',
  slowMo: envSlowMo !== undefined && envSlowMo !== '' ? Number(envSlowMo) : 500,
  highlight: envHighlight !== undefined ? envHighlight === 'true' : true,
} as const;
