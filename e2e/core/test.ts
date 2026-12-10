import { test as pihemrTest, type PihemrFixtures, type PihemrWorkerFixtures } from '@pih/pihemr-e2e';
import type { APIRequestContext } from '@playwright/test';

// The fixtures (api, createSectionEncounter, createEntryContext, attachDiagnostics, failOnJsError, allowedJsErrors) are implemented once, in pihemr
// (e2e/src/fixtures/test.ts). The site they act on is Liberia's: core/site.ts, set in playwright.config.ts (`use: { siteConfig: { getSite } }`).
export { expect } from '@pih/pihemr-e2e';
export type CustomTestFixtures = PihemrFixtures;
export type CustomWorkerFixtures = PihemrWorkerFixtures;
export type { EntryContext, SectionEncounter, SectionEncounterOptions } from '@pih/pihemr-e2e';
export { birthdateYearsAgo } from '@pih/pihemr-e2e';

// jjd-ci has two-step verification, which a REST call with Basic credentials cannot pass. `api` therefore sends the session that core/global-setup.ts saved (the
// administrator's login, through the login page when needed) instead of the credentials.
export const test = pihemrTest.extend<{}, { api: APIRequestContext }>({
  api: [
    async ({ playwright, site }, use) => {
      const ctx = await playwright.request.newContext({ baseURL: `${site.api.baseUrl}/ws/rest/v1/`, storageState: 'storageState.json' });
      await use(ctx);
      await ctx.dispose();
    },
    { scope: 'worker' },
  ],
});
