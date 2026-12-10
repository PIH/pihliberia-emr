import { chromium, request } from '@playwright/test';
import { LoginPage } from '@pih/pihemr-e2e';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { NCD_CLINIC_LOCATION_UUID } from './constants';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const STORAGE_STATE = 'storageState.json';

// Logs the administrator in once and saves the session (storageState.json) for the specs and, through `api` in core/test.ts, for the REST calls.
// A server with two-step verification (ces-ci and jjd-ci have it) refuses a REST login with Basic auth, so then the login page is used: password, then "Re-enter password"
// (E2E_USER_ADMIN_SECOND_STEP, the password by default), then the facility and location lists.
async function globalSetup() {
  const baseUrl = process.env.E2E_BASE_URL;
  const username = process.env.E2E_USER_ADMIN_USERNAME ?? '';
  const password = process.env.E2E_USER_ADMIN_PASSWORD ?? '';

  const requestContext = await request.newContext();
  // The HTML Form Entry UI needs a session location, so set one when logging in.
  const res = await requestContext.post(`${baseUrl}/ws/rest/v1/session`, {
    data: { locale: 'en', sessionLocation: NCD_CLINIC_LOCATION_UUID },
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` },
  });
  const session = res.ok() ? await res.json() : undefined;
  if (session?.authenticated) {
    await requestContext.storageState({ path: STORAGE_STATE });
    await requestContext.dispose();
    return;
  }
  await requestContext.dispose();

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ baseURL: `${baseUrl}/` });
    const page = await context.newPage();
    const login = new LoginPage(page);
    await login.goto();
    await login.logIn(username, password, 'NCD Clinic', process.env.E2E_USER_ADMIN_SECOND_STEP ?? password);
    await context.storageState({ path: STORAGE_STATE });
  } finally {
    await browser.close();
  }
}

export default globalSetup;
