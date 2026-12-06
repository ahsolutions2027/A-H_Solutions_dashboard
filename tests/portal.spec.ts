import { createHash } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';

const password = 'LocalPreview26!';

async function signIn(page: Page, account: 'admin' | 'hr' | 'field', hash = '') {
  await page.goto('/' + hash);
  await page.getByLabel('Work email').fill(account + '@example.test');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

test('HR submits an offer, admin archives the exact PDF, and a fresh HR session retrieves it', async ({ browser, request }) => {
  const hr = await browser.newPage();
  const admin = await browser.newPage();
  const fresh = await browser.newPage();
  try {
    const noSession = await request.get('/api/offers');
    expect(noSession.status()).toBe(401);

    await signIn(hr, 'hr', '#offers');
    await hr.getByRole('button', { name: 'New offer letter' }).click();
    const picker = hr.getByLabel('Employee', { exact: true });
    await picker.fill('Amina');
    await expect(hr.locator('#offer-employees option[value="Amina Dar · DEMO-001"]')).toHaveCount(1);
    await picker.fill('Amina Dar · DEMO-001');
    await hr.getByRole('button', { name: 'Create draft' }).click();
    await expect(hr.getByRole('button', { name: 'Submit for approval' })).toBeEnabled();
    const submitResponse = hr.waitForResponse(response => response.url().endsWith('/action') && response.ok());
    await hr.getByRole('button', { name: 'Submit for approval' }).click();
    const submitted = await (await submitResponse).json();
    await expect(hr.getByRole('dialog').getByText('In review', { exact: false })).toBeVisible();
    await expect(hr.getByRole('button', { name: 'Approve offer' })).toHaveCount(0);

    await signIn(admin, 'admin', '#offers');
    const row = admin.locator(`[data-offer-id="${submitted.id}"]`);
    await row.getByRole('button', { name: 'Open offer' }).click();
    await admin.getByRole('button', { name: 'Approve offer' }).click();
    await expect(admin.getByRole('dialog').getByText('Approved', { exact: false })).toBeVisible();
    const issuedRecord = admin.waitForResponse(response => response.url().includes(`/offers/${submitted.id}/action`) && response.ok());
    await admin.getByRole('button', { name: 'Issue offer', exact: true }).click();
    const record = await (await issuedRecord).json();
    expect(record.state).toBe('issued');
    expect(record.checksum).toMatch(/^[a-f0-9]{64}$/);
    await expect(admin.getByTitle('Issued PDF')).toBeVisible();

    const signInResponse = await request.post(
      'http://127.0.0.1:9191/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local-emulator',
      { data: { email: 'admin@example.test', password, returnSecureToken: true } },
    );
    expect(signInResponse.ok()).toBe(true);
    const { idToken } = await signInResponse.json();
    const retries = await Promise.all(Array.from({ length: 2 }, () => request.post('/api/offers/' + record.id + '/action', {
      data: { action: 'issue' }, headers: { Authorization: 'Bearer ' + idToken },
    })));
    for (const response of retries) {
      expect(response.ok()).toBe(true);
      expect((await response.json()).checksum).toBe(record.checksum);
    }

    await signIn(fresh, 'hr', '#employees');
    await fresh.getByRole('button', { name: 'Amina Dar' }).click();
    const archived = fresh.waitForResponse(response => response.url().includes(`/offers/${record.id}/pdf`) && response.ok());
    await fresh.getByRole('button', { name: 'View PDF' }).first().click();
    const pdf = await (await archived).body();
    expect(pdf.toString('ascii', 0, 4)).toBe('%PDF');
    expect(createHash('sha256').update(pdf).digest('hex')).toBe(record.checksum);
    expect((await request.get('/api/offers/' + record.id + '/pdf')).status()).toBe(401);

    const header = { Authorization: 'Bearer ' + idToken };
    const path = '/api/offers/' + record.id;
    const replacement = await request.post(path + '/revision', {
      headers: header, data: { action: 'reissue', reason: 'Update employee details' },
    });
    expect(replacement.ok(), await replacement.text()).toBe(true);
    const newOffer = await replacement.json();
    expect(newOffer).toMatchObject({ replacesId: record.id, version: 2, state: 'draft' });
    const again = await request.post(path + '/revision', {
      headers: header, data: { action: 'reissue', reason: 'Retry' },
    });
    expect((await again.json()).id).toBe(newOffer.id);
    const voided = await request.post(path + '/revision', {
      headers: header, data: { action: 'void', reason: 'Offer withdrawn' },
    });
    expect((await voided.json()).voidReason).toBe('Offer withdrawn');
    const original = await request.get(path + '/pdf', { headers: header });
    expect(createHash('sha256').update(await original.body()).digest('hex')).toBe(record.checksum);

  } finally {
    await Promise.all([hr.close(), admin.close(), fresh.close()]);
  }
});

test('field staff see a restricted register on mobile', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await signIn(page, 'field', '#employees');
    await expect(page.getByText('This register is restricted to HR staff and administrators.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add employee' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('link', { name: 'Overview', exact: true }).click();
    await expect(page.getByRole('heading', { name: /^Good (morning|afternoon|evening)/ })).toBeVisible();
  } finally { await page.close(); }
});

test('administrator can reach all twelve sections on a narrow screen', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await signIn(page, 'admin');
  for (const [label, heading] of [
    ['Overview', 'Good'], ['Employees', 'Employees'], ['Projects', 'Projects'],
    ['Offer letters', 'Offer letters'], ['Agreements', 'Agreements'], ['Payslips', 'Payslips'],
    ['Experience letters', 'Experience letters'], ['Government projects', 'Government projects'],
    ['Field credentials', 'Field credentials'], ['Daily attendance', 'Daily attendance'],
    ['Performance tracking', 'Performance tracking'], ['Field reports', 'Field reports'],
  ]) {
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('link', { name: label, exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: heading === 'Good' ? /^Good (morning|afternoon|evening)/ : heading, exact: heading !== 'Good' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  await page.close();
});
