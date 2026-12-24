import { defineConfig, devices, PlaywrightTestProject } from '@playwright/test';
import { browserConfig, SingleBrowser } from './config/browser.config';
import { envConfig } from './config/env.config';

const DESKTOP_VIEWPORT = { width: 1440, height: 900 };
const CHROMIUM_LAUNCH_OPTIONS = {
  args: ['--allow-file-access-from-files'],
  slowMo: browserConfig.slowMo,
};

const browserProjects: Record<SingleBrowser, PlaywrightTestProject> = {
  chromium: {
    name: 'chromium',
    use: { ...devices['Desktop Chrome'], viewport: DESKTOP_VIEWPORT, launchOptions: CHROMIUM_LAUNCH_OPTIONS },
  },
  firefox: {
    name: 'firefox',
    use: { ...devices['Desktop Firefox'], viewport: DESKTOP_VIEWPORT, launchOptions: { slowMo: browserConfig.slowMo } },
  },
  webkit: {
    name: 'webkit',
    use: { ...devices['Desktop Safari'], viewport: DESKTOP_VIEWPORT, launchOptions: { slowMo: browserConfig.slowMo } },
  },
  chrome: {
    name: 'chrome',
    use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: DESKTOP_VIEWPORT, launchOptions: CHROMIUM_LAUNCH_OPTIONS },
  },
  msedge: {
    name: 'msedge',
    use: { ...devices['Desktop Edge'], channel: 'msedge', viewport: DESKTOP_VIEWPORT, launchOptions: CHROMIUM_LAUNCH_OPTIONS },
  },
};

function hasExplicitProjectFlag(cliArgs: readonly string[]): boolean {
  return cliArgs.some((arg) => arg === '--project' || arg === '-p' || arg.startsWith('--project='));
}

function buildProjects(): PlaywrightTestProject[] {
  if (hasExplicitProjectFlag(process.argv) || process.env.__PW_EXPLICIT_PROJECT === '1') {
    process.env.__PW_EXPLICIT_PROJECT = '1';
    return Object.values(browserProjects);
  }
  if (browserConfig.browserName === 'all') {
    return [browserProjects.chromium, browserProjects.firefox, browserProjects.webkit];
  }
  return [browserProjects[browserConfig.browserName]];
}

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: envConfig.isCI,
  retries: envConfig.retries,
  workers: envConfig.workers,
  timeout: envConfig.timeouts.test,
  expect: { timeout: envConfig.timeouts.expect },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
    [
      'ortoni-report',
      {
        open: 'never',
        folderPath: 'ortoni-report',
        filename: 'index.html',
        title: 'QA-RAG Web Automation — Execution Dashboard',
        projectName: 'QA-RAG Suite',
        testType: 'Functional & Regression',
        authorName: 'QA Automation Team',
        base64Image: false,
        stdIO: true,
        saveHistory: false,
        showProject: true,
      },
    ],
  ],
  use: {
    baseURL: envConfig.appUrl,
    headless: browserConfig.headless,
    acceptDownloads: true,
    ignoreHTTPSErrors: true,
    actionTimeout: envConfig.timeouts.action,
    navigationTimeout: envConfig.timeouts.navigation,
    screenshot: 'on',
    video: 'on-first-retry',
    trace: 'on-first-retry',
  },
  projects: buildProjects(),
});
