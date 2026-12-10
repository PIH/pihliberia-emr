import { cleanupUser, createPatient, createUserWithRole, newLoggedInContext } from '@pih/pihemr-e2e';
import { type Page } from '@playwright/test';
import { cleanupPatient } from '../../commands';
import { expect, test as baseTest } from '../../core/test';

// Port of PatientRegistrationLiberiaFlowTest (the shared PatientRegistrationFlowTest): register a patient in the Registration app, then find the patient by given
// and family name from the home page; and edit the demographics of a registered patient. Liberia continues to the check-in page after a registration. The HFE
// registration forms are covered by specs/patientRegistration-*; this is the registration wizard itself.
const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');

// The Selenium test registered as an archivist (logInAsArchivist: a user with the archivistClerk role and a provider), so this does too, not as admin: on an instance
// built from the seed image the admin user is not a provider, and the registration app then fails with "Logged in user is not a Provider". The user and its
// session are created over REST and removed after the test. The page has no base URL, so the URLs below are absolute.
const test = baseTest.extend<{ archivist: Page }>({
  archivist: async ({ api, playwright, browser, site }, use) => {
    const user = await createUserWithRole(api, 'archivistClerk');
    const context = await newLoggedInContext(playwright, browser, site, user);
    try {
      await use(await context.newPage());
    } finally {
      await context.close();
      await cleanupUser(api, user);
    }
  },
});

test.describe('patient registration app', () => {
  test('registers a patient and finds the patient by name @smoke', async ({ archivist: page, api, site }) => {
    const givenName = `Tom${letters(8)}`;
    const familyName = `Jones${letters(8)}`;
    const goTo = (label: string) =>
      page
        .locator('#formBreadcrumb li.question-legend > span')
        .filter({ hasText: new RegExp(`^${label}$`) })
        .click();
    const fill = async (name: string, value: string) => {
      const field = page.locator(`#registration input[name="${name}"]`);
      await field.click();
      await field.fill(value);
      await field.press('Tab');
    };

    await page.goto(`${site.api.baseUrl}/registrationapp/registerPatient.page?appId=registrationapp.registerPatient`);
    await expect(page.locator('#registration')).toBeVisible();

    await goTo('Name');
    await fill('familyName', familyName);
    await fill('givenName', givenName);
    await goTo('Gender');
    await page.locator('#registration select[name=gender]').selectOption('M');
    await goTo('Birthdate');
    await fill('birthdateDay', '22');
    await page.locator('#registration select[name=birthdateMonth]').selectOption({ label: 'April' });
    await fill('birthdateYear', '1975');
    await goTo("Mother's First Name");
    await fill('mothersFirstName', 'Mary');
    await goTo('Address');
    await page.getByRole('textbox', { name: /skip to search manually/ }).pressSequentially('Zeno');
    await page.locator('ul.ui-autocomplete:visible li').filter({ hasText: /Zeno/ }).first().click();
    await fill('address1', '1 Main Street'); // the street is required, below the settlement
    await goTo('Phone Number');
    await fill('phoneNumber', '+231881112233');
    // The phone number is followed by the duplicate check, which has to be continued
    await page.getByRole('button', { name: 'Continue' }).click();
    await goTo('Place of Birth');
    await fill('obs.PIH:PLACE OF BIRTH', 'Zeno');
    await goTo('Occupation');
    await page.locator('#registration select[name="obs.PIH:Occupation"]').selectOption({ index: 1 });

    // The Confirm step lists the answers and has the submit button
    await page.locator('#confirmation_label').click();
    await page.locator('#registration #submit').click();
    // Liberia continues to the check-in page (the registration is saved by then)
    await expect(page).toHaveURL(/(checkin|liveCheckin|printIdCard|registrationSummary)/i);

    try {
      await page.goto(`${site.api.baseUrl}/index.htm`);
      await page.locator('#patient-search').fill(`${givenName} ${familyName}`);
      await page.locator('#patient-search').press('Enter');
      await expect(page.locator('#patient-search-results-table')).toContainText(familyName);
    } finally {
      const found = await (await api.get(`patient?q=${familyName}&v=custom:(uuid)`)).json();
      for (const p of found.results) {
        await cleanupPatient(api, p.uuid);
      }
    }
  });

  // Port of PatientRegistrationFlowTest.editExistingPatient (the demographics): find a registered patient in the Registration app by identifier, edit the names,
  // gender, birthdate and the mother's first name, and find the patient by the new name. The wizard shows one question at a time.
  test('edits the demographics of a registered patient and finds the patient by the new name', async ({ archivist: page, api, site }) => {
    const patient = await createPatient(api, site, { givenName: 'Edit', familyName: `Before${letters(10)}`, gender: 'M' });
    try {
      const givenName = `Billy${letters(8)}`;
      const familyName = `Thorton${letters(8)}`;
      const identifier: string = (await (await api.get(`patient/${patient.uuid}?v=custom:(identifiers:(identifier))`)).json()).identifiers[0].identifier;
      const goTo = (label: string) =>
        page
          .locator('#formBreadcrumb li.question-legend > span')
          .filter({ hasText: new RegExp(`^${label}$`) })
          .click();
      const fill = async (name: string, value: string) => {
        const field = page.locator(`input[name="${name}"]`);
        await field.click();
        await field.fill(value);
        await field.press('Tab');
      };

      await page.goto(`${site.api.baseUrl}/registrationapp/findPatient.page?appId=registrationapp.registerPatient`);
      await page.locator('#patient-search').fill(identifier);
      await page.locator('#patient-search').press('Enter');
      await page.locator('#demographics-edit-link').click();
      await goTo('Name');
      await fill('familyName', familyName);
      await fill('givenName', givenName);
      await goTo('Gender');
      await page.locator('select[name=gender]').selectOption('F');
      await goTo('Birthdate');
      await fill('birthdateDay', '10');
      await page.locator('select[name=birthdateMonth]').selectOption({ label: 'October' });
      await fill('birthdateYear', '1950');
      await goTo("Mother's First Name");
      await fill('mothersFirstName', 'Cathy');
      await page.locator('#registration-submit').click();
      await expect(page.locator('#demographics-edit-link')).toBeVisible(); // back on the registration summary

      const saved = await (await api.get(`patient/${patient.uuid}?v=custom:(person:(gender,birthdate,preferredName:(givenName,familyName)))`)).json();
      expect(saved.person.preferredName).toMatchObject({ givenName, familyName });
      expect(saved.person.gender).toBe('F');
      expect(saved.person.birthdate).toMatch(/^1950-10-10/);

      await page.goto(`${site.api.baseUrl}/index.htm`);
      await page.locator('#patient-search').fill(`${givenName} ${familyName}`);
      await page.locator('#patient-search').press('Enter');
      await expect(page.locator('#patient-search-results-table')).toContainText(familyName);
    } finally {
      await cleanupPatient(api, patient.uuid);
    }
  });
});
