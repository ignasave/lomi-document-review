import { expect, test } from '@playwright/test';

test.use({ locale: 'es-AR' });

test('opens an invoice source from the mobile collection menu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('navigation')
    .getByRole('link', { name: 'Invoices' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Invoices', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.scrim')).toHaveCount(0);
  await page.getByRole('button', { name: 'Needs review' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page
    .getByRole('link', {
      name: 'Invoice — Meridian Office Supplies',
      exact: true,
    })
    .click();
  const sourceButton = page.getByRole('button', { name: 'Source text' });
  await sourceButton.click();
  const source = page.getByRole('dialog', { name: /Source text/ });
  await expect(
    source.getByRole('heading', { name: 'Page 1', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(source).toHaveCount(0);
  await expect(sourceButton).toBeFocused();
});

test('only changed invoice evidence needs a new decision', async ({ page }) => {
  const libraryRequest = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/documents',
  );
  await page.goto('/');
  const documents = await libraryRequest;
  expect(await documents.request().headerValue('accept-language')).toBe('en');
  expect(await documents.headerValue('content-language')).toBe('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await expect(
    page.getByRole('link', {
      name: 'Lease excerpt — 1200 Harbor Street, Unit 4B',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', {
      name: 'Market report excerpt — Eastport Rental Market, Q3',
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole('link', {
      name: 'Invoice — Meridian Office Supplies',
      exact: true,
    })
    .click();
  const vendor = page.locator('[data-field="vendor_name"]');
  await vendor.getByRole('button', { name: 'Correct value' }).click();
  await vendor
    .getByLabel('Corrected value')
    .fill('Meridian Office Supplies LLC');
  await vendor.getByLabel('Note').fill('Verified against the supplier record.');
  await vendor.getByRole('button', { name: 'Save correction' }).click();
  await expect(vendor.getByText('Corrected', { exact: true })).toBeVisible();
  for (const key of [
    'invoice_number',
    'issue_date',
    'due_date',
    'total_amount',
  ]) {
    const row = page.locator(`[data-field="${key}"]`);
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(row.getByText('Approved', { exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Upload new version' }).click();
  await page
    .getByLabel('PDF file')
    .setInputFiles('fixtures/documents/invoice-001.v2.pdf');
  await page.getByRole('button', { name: 'Upload PDF' }).click();
  await expect(
    page.getByRole('heading', { name: 'Needs review 2' }),
  ).toBeVisible({ timeout: 90_000 });
  const pending = page.getByRole('region', { name: 'Needs review 2' });
  await expect(pending.getByRole('article')).toHaveCount(2);
  await expect(pending.locator('[data-field="due_date"]')).toContainText(
    'Oct 14, 2025',
  );
  await expect(pending.locator('[data-field="due_date"]')).toContainText(
    'Nov 13, 2025',
  );
  await expect(pending.locator('[data-field="total_amount"]')).toContainText(
    '$5,230.29',
  );
  await expect(pending.locator('[data-field="total_amount"]')).toContainText(
    '$6,126.45',
  );
  await expect(
    page
      .getByRole('region', { name: 'Reviewed 3', exact: true })
      .getByText(/Carried over/),
  ).toHaveCount(3);
  await expect(vendor).toContainText('Meridian Office Supplies LLC');
  await expect(vendor).toContainText('Verified against the supplier record.');
  await page.getByLabel('Document version').selectOption('1');
  await expect(page.locator('[data-field="total_amount"]')).toContainText(
    '$5,230.29',
  );
  await expect(page.locator('[data-field="total_amount"]')).toContainText(
    'Approved',
  );
  await expect(
    page.getByText('Viewing a previous version.', { exact: false }),
  ).toBeVisible();
});
