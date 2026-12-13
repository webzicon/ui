/*  The Content Security Policy page's claim, tested: under the policy it
 *  recommends (script-src and style-src 'self', no 'unsafe-inline') plus
 *  Trusted Types, the library loads and every scripted component works
 *  with no violation. A violation is caught by the
 *  securitypolicyviolation event, listened for before any page script. */

import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__violations.push(`${e.violatedDirective} blocked ${e.blockedURI || 'inline'} (${e.sourceFile || ''}:${e.lineNumber || ''})`);
    });
  });
});

test('the library runs under the strict policy and Trusted Types with no violation', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/tests/fixtures/csp-strict.html');
  await expect(page.locator('#csp-tabs')).toHaveAttribute('role', 'tablist');

  /* theme, with its cross-fade */
  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  /* tabs, with the panel lift and slide that set and restore inline styles */
  await page.locator('#csp-tabs .tab-btn', { hasText: 'Items' }).click();
  await expect(page.locator('#csp-p2')).toBeVisible();
  await expect(page.locator('#csp-p1')).toBeHidden();

  /* modal: scroll lock, focus, close */
  await page.locator('#csp-open').click();
  await expect(page.locator('#csp-modal .modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#csp-modal')).toBeHidden();

  /* dropdown in the top layer, then type-ahead and a choice */
  await page.locator('#csp-dd-trigger').click();
  await page.keyboard.press('s');
  await page.keyboard.press('Enter');
  await expect(page.locator('#csp-dd-trigger')).toContainText('Shipped');

  /* date picker: builds its whole calendar */
  await page.locator('#csp-dp .date-picker-toggle').click();
  await expect(page.locator('#csp-dp .date-picker-grid')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#csp-date')).not.toHaveValue('');

  /* autocomplete: builds its list as you type */
  await page.locator('#csp-ac').fill('Ap');
  await expect(page.getByRole('option', { name: 'Apricot' })).toBeVisible();
  await page.keyboard.press('Escape');

  /* tree, tooltip and a toast whose text holds markup, shown as text */
  await page.locator('.tree-item', { hasText: 'Report' }).click();
  await page.locator('#csp-tip').hover();
  await expect(page.locator('[role="tooltip"]', { hasText: 'Copies the order number' })).toBeVisible();
  /* move away so the tooltip cannot cover the next button */
  await page.mouse.move(0, 0);
  await expect(page.locator('[role="tooltip"]', { hasText: 'Copies the order number' })).toBeHidden();
  await page.locator('#csp-toast').click();
  const toast = page.locator('.toast', { hasText: 'Saved' });
  await expect(toast).toContainText('Saved <b>not bold</b>');
  expect(await toast.locator('b').count()).toBe(0);

  expect(await page.evaluate(() => window.__violations)).toEqual([]);
  expect(errors).toEqual([]);
});
