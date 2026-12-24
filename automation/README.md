# Playwright + TypeScript Web Automation Framework (AutomationExercise Login Module)

Clean, cross-browser **Playwright + TypeScript** test automation project (Page Object Model + Custom Fixtures + Data-Driven JSON + Ortoni & HTML Reporting) aligned with Jira tickets `SCRUM-6` through `SCRUM-10`.

## Jira Ticket Mapping (21 Automated Test Cases)
| Jira Ticket | Scope | Automated Spec | Cases |
| :--- | :--- | :--- | :---: |
| `SCRUM-6` | `[QA] Login Module – Prepare and Execute Test Cases (AutomationExercise)` | `tests/scrum-6.spec.ts` | 2 |
| `SCRUM-7` | `[Person A] Analyse login page, create Excel template and set up test account` | `tests/scrum-7.spec.ts` | 3 |
| `SCRUM-8` | `[Person A] Write and execute positive, UI and session test cases` | `tests/scrum-8.spec.ts` | 6 |
| `SCRUM-9` | `[Person B] Write and execute negative functional test cases` | `tests/scrum-9.spec.ts` | 6 |
| `SCRUM-10` | `[Person B] Write and execute security (SQLi, XSS) and long-input test cases` | `tests/scrum-10.spec.ts` | 4 |
| `SCRUM-11` | `[Person A + B] Cross-review all 21 test cases` | *Manual QA review task* | — |
| `SCRUM-12` | `[Person A + B] Log defects, merge results and complete summary sheet` | *Manual QA reporting task* | — |

## Project Structure
```text
automation/
├── config/          # browser.config.ts, env.config.ts
├── data/            # Data-driven scrum-*.data.json test suites
├── fixtures/        # test.fixture.ts (BasePage, LoginPage + auto step/failure screenshots)
├── pages/           # BasePage.ts + LoginPage.ts
├── scripts/         # Report helper scripts
├── tests/           # Playwright specs (scrum-6..10.spec.ts with @smoke / @regression tags)
├── utils/           # ui.helpers.ts + account.helper.ts (auto test account provisioning)
├── playwright.config.ts
├── tsconfig.json
└── package.json
```

## Quick Commands
```powershell
npm install
npx playwright install chromium

npm run typecheck           # Verify TypeScript compilation
npm test                    # Run default browser from config/browser.config.ts
npm run test:smoke          # Run @smoke tests
npm run test:regression     # Run @regression tests
npm run test:chromium       # Run on Playwright Chromium
npm run test:chrome         # Run on Google Chrome
npm run test:edge           # Run on Microsoft Edge
npm run test:firefox        # Run on Firefox
npm run test:all            # Run Chromium + Firefox + WebKit
npm run report              # Open Playwright HTML report
npm run report:ortoni       # Open Ortoni Dashboard report
```
