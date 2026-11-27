import { expect, test } from '@playwright/test'

test.use({ locale: 'es-AR' })

test('only changed invoice evidence needs a new decision', async ({ page }) => {
  const libraryRequest = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/documents')
  await page.goto('/')
  const documents = await libraryRequest
  expect(await documents.request().headerValue('accept-language')).toBe('en')
  expect(await documents.headerValue('content-language')).toBe('en')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('tbody tr')).toHaveCount(3)
  await expect(
    page.getByRole('link', { name: 'Lease excerpt — 1200 Harbor Street, Unit 4B', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Market report excerpt — Eastport Rental Market, Q3', exact: true }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Invoice — Meridian Office Supplies', exact: true }).click()
  const vendor = page.locator('[data-field="vendor_name"]')
  await vendor.getByRole('button', { name: 'Correct value' }).click()
  await vendor.getByLabel('Corrected value').fill('Meridian Office Supplies LLC')
  await vendor.getByLabel('Note').fill('Verified against the supplier record.')
  await vendor.getByRole('button', { name: 'Save correction' }).click()
  await expect(vendor.getByText('Corrected', { exact: true })).toBeVisible()
  for (const key of ['invoice_number', 'issue_date', 'due_date', 'total_amount']) {
    const row = page.locator(`[data-field="${key}"]`)
    await row.getByRole('button', { name: 'Approve', exact: true }).click()
    await expect(row.getByText('Approved', { exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Upload new version' }).click()
  await page.getByLabel('PDF file').setInputFiles('fixtures/documents/invoice-001.v2.pdf')
  await page.getByRole('button', { name: 'Upload PDF' }).click()
  await expect(page.getByRole('heading', { name: 'Needs review 2' })).toBeVisible({ timeout: 90_000 })
  const pending = page.getByRole('region', { name: 'Needs review 2' })
  await expect(pending.getByRole('article')).toHaveCount(2)
  await expect(pending.locator('[data-field="due_date"]')).toContainText('Oct 14, 2025')
  await expect(pending.locator('[data-field="due_date"]')).toContainText('Nov 13, 2025')
  await expect(pending.locator('[data-field="total_amount"]')).toContainText('$5,230.29')
  await expect(pending.locator('[data-field="total_amount"]')).toContainText('$6,126.45')
  await expect(
    page.getByRole('region', { name: 'Reviewed 3', exact: true }).getByText(/Carried over/),
  ).toHaveCount(3)
  await expect(vendor).toContainText('Meridian Office Supplies LLC')
  await expect(vendor).toContainText('Verified against the supplier record.')
  await page.getByLabel('Document version').selectOption('1')
  await expect(page.locator('[data-field="total_amount"]')).toContainText('$5,230.29')
  await expect(page.locator('[data-field="total_amount"]')).toContainText('Approved')
  await expect(page.getByText('Viewing a previous version.', { exact: false })).toBeVisible()
})
