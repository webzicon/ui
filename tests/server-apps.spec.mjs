/*  What a server-rendered application needs without writing script of its
 *  own: data-modal-open and data-modal-close for modals and drawers, a
 *  <form> inside a modal that leaves the layout alone, and data-sort-value
 *  for cells whose text is not the value to sort by. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/server-apps.html';

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('Server-rendered app fixture');
  page.__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

test('data-modal-open opens a modal and data-modal-close closes it, returning focus', async ({ page }) => {
  await page.click('#open-rename');
  await expect(page.locator('#rename')).not.toHaveClass(/hidden/);
  await expect(page.locator('#rename-name')).toBeFocused();
  await page.click('#rename-x');
  await expect(page.locator('#rename')).toHaveClass(/hidden/);
  await expect(page.locator('#open-rename')).toBeFocused();

  /* a close button may name the dialog it closes */
  await page.click('#open-rename');
  await page.click('#rename-cancel');
  await expect(page.locator('#rename')).toHaveClass(/hidden/);
});

test('the same attributes open and close a drawer', async ({ page }) => {
  await page.click('#open-filters');
  await expect(page.locator('#filters')).not.toHaveClass(/hidden/);
  await page.click('#filters-x');
  await expect(page.locator('#filters')).toHaveClass(/hidden/);
});

test('a form inside a modal takes no box, so the body and footer keep their layout', async ({ page }) => {
  await page.click('#open-rename');
  await expect(page.locator('#rename-form')).toHaveCSS('display', 'contents');
  await expect(page.locator('#rename .modal')).toHaveCSS('display', 'flex');
});

test('data-sort-value sorts by the attribute instead of the text', async ({ page }) => {
  await page.click('#sorted th:nth-child(2) .table-sort-btn');
  const order = await page.locator('#sorted tbody tr td:first-child').allTextContents();
  expect(order).toEqual(['C', 'A', 'B']);
});

test('chips written into a tag input are posted before anyone edits the list', async ({ page }) => {
  const hidden = page.locator('#saved-tags input[type="hidden"]');
  await expect(hidden).toHaveValue('Priority,Escalated');
  await page.click('#saved-tags [aria-label="Remove Priority"]');
  await expect(hidden).toHaveValue('Escalated');
});
