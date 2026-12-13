/*  Framework-rendered and virtual tables (data-sortable="external",
 *  data-virtual). The Tables page demo is a stand-in for Blazor's
 *  <Virtualize>: it keeps only the visible rows, reuses row elements in
 *  place, and pads with aria-hidden spacer rows, exactly the markup .NET 10
 *  renders. These tests drive that demo, so they exercise what a Blazor page
 *  will actually hand the library. */

import { test, expect } from '@playwright/test';

async function gotoVirtual(page) {
  await page.goto('/docs/index.html?page=tables');
  await page.locator('body[data-page="tables"]').waitFor();
  const table = page.locator('#doc-virtual');
  await expect(table.locator('tbody tr[aria-rowindex]').first()).toBeVisible();
  return table;
}

/* the focused row is fully below the sticky header, not under it */
const focusedClearOfHeader = (page) => page.evaluate(() => {
  const r = document.activeElement;
  const t = r.closest('table');
  /* the th cells are what stick; the thead element itself scrolls away */
  const head = t.tHead.rows[0].cells[0].getBoundingClientRect();
  const box = t.closest('.table-container').getBoundingClientRect();
  const at = r.getBoundingClientRect();
  return at.top >= head.bottom - 1 && at.bottom <= box.bottom + 1;
});

const focusedIndex = (page) => page.evaluate(() => {
  const r = document.activeElement;
  return r && r.tagName === 'TR' ? Number(r.getAttribute('aria-rowindex')) : null;
});

test('a virtual table keeps a small window of 10,000 rows in the page, with hidden spacers', async ({ page }) => {
  const table = await gotoVirtual(page);
  const counts = await table.evaluate((t) => ({
    data: t.querySelectorAll('tbody tr[aria-rowindex]').length,
    spacers: [...t.tBodies[0].rows].filter((r) => r.getAttribute('aria-hidden') === 'true').length,
  }));
  expect(counts.data).toBeGreaterThan(5);
  expect(counts.data).toBeLessThan(60);
  expect(counts.spacers).toBe(2);
});

test('external sorting sets the header state and event but never moves the framework\'s rows', async ({ page }) => {
  const table = await gotoVirtual(page);
  const before = await table.evaluate((t) => {
    t.querySelector('th[data-sort="customer"] .table-sort-btn').dataset.probe = 'original';
    window.__wzSort = null;
    t.addEventListener('webzicon:sort-change', (e) => { window.__wzSort = e.detail; }, { once: true });
    const first = t.querySelector('tbody tr[aria-rowindex]');
    first.dataset.probe = 'first';
    return first.cells[1].textContent;
  });
  await table.locator('th[data-sort="customer"] .table-sort-btn').click();
  await expect(table.locator('th[data-sort="customer"]')).toHaveAttribute('aria-sort', 'ascending');
  const after = await table.evaluate((t) => ({
    detail: window.__wzSort,
    sameButton: t.querySelector('th[data-sort="customer"] .table-sort-btn').dataset.probe === 'original',
    buttons: t.querySelectorAll('th[data-sort="customer"] .table-sort-btn').length,
    firstStillFirst: t.querySelector('tbody tr[aria-rowindex]').dataset.probe === 'first',
    firstText: t.querySelector('tbody tr[aria-rowindex]').cells[1].textContent,
  }));
  expect(after.detail).toMatchObject({ key: 'customer', direction: 'ascending', external: true });
  expect(after.sameButton, 'the pre-rendered sort button was replaced').toBe(true);
  expect(after.buttons).toBe(1);
  /* the same row element is still first: the library did not reorder; the
     stand-in re-rendered its content from the sorted data */
  expect(after.firstStillFirst, 'the library moved a framework-rendered row').toBe(true);
  expect(after.firstText).not.toBe(before);
  expect(after.firstText.startsWith('Avery')).toBe(true);
});

test('the arrow keys move past the rendered window and the spacers are never focused', async ({ page }) => {
  const table = await gotoVirtual(page);
  await table.locator('tbody tr[aria-rowindex="2"]').click();
  expect(await focusedIndex(page)).toBe(2);
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => focusedIndex(page)).toBe(3 + i);
  }
  const focused = page.locator('#doc-virtual tbody tr:focus');
  await expect(focused).toBeInViewport();
  await expect(focused).toHaveAttribute('tabindex', '0');
  expect(await focusedClearOfHeader(page), 'the focused row is hidden under the sticky header').toBe(true);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => focusedIndex(page)).toBe(41 - i);
    expect(await focusedClearOfHeader(page), `row ${41 - i} is hidden under the sticky header`).toBe(true);
  }
});

test('Home and End reach the first and last of all 10,000 rows', async ({ page }) => {
  const table = await gotoVirtual(page);
  await table.locator('tbody tr[aria-rowindex="2"]').click();
  await page.keyboard.press('End');
  await expect.poll(() => focusedIndex(page), { timeout: 4000 }).toBe(10001);
  await expect(page.locator('#doc-virtual tbody tr:focus')).toBeInViewport();
  await page.keyboard.press('Home');
  await expect.poll(() => focusedIndex(page), { timeout: 4000 }).toBe(2);
  await expect.poll(() => focusedClearOfHeader(page)).toBe(true);
});

test('stripes follow each row\'s place in the list, however far the window moves', async ({ page }) => {
  const table = await gotoVirtual(page);
  const check = () => table.evaluate((t) => {
    const sunken = getComputedStyle(document.documentElement).getPropertyValue('--surface-sunken').trim();
    const probe = document.createElement('div');
    probe.style.background = sunken;
    document.body.appendChild(probe);
    const striped = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return [...t.querySelectorAll('tbody tr[aria-rowindex]')].every((r) => {
      const even = Number(r.getAttribute('aria-rowindex')) % 2 === 0;
      const bg = getComputedStyle(r).backgroundColor;
      return even ? bg === striped : bg !== striped;
    });
  });
  expect(await check()).toBe(true);
  /* move the window by an odd number of rows: nth-child stripes would flip */
  await table.evaluate((t) => {
    const box = t.closest('.table-container');
    box.scrollTop += t.querySelector('tbody tr[aria-rowindex]').offsetHeight * 7;
  });
  await page.waitForTimeout(150);
  await page.mouse.move(0, 0);
  expect(await check()).toBe(true);
});

test('destroy disconnects the virtual table\'s observer and init restores it', async ({ page }) => {
  const table = await gotoVirtual(page);
  const result = await table.evaluate(async (t) => {
    const frame = () => new Promise((r) => setTimeout(r, 50));
    const row = t.querySelector('tbody tr[aria-rowindex]');
    window.WebziconUI.destroy(t);
    const index = Number(row.getAttribute('aria-rowindex'));
    row.setAttribute('aria-rowindex', String(index + 1));
    await frame();
    const afterDestroy = row.hasAttribute('data-wz-alt') === ((index) % 2 === 0); /* unchanged */
    window.WebziconUI.init(t);
    await frame();
    const afterInit = row.hasAttribute('data-wz-alt') === ((index + 1) % 2 === 0);
    return { afterDestroy, afterInit, marker: t.hasAttribute('data-wz-virtual') };
  });
  expect(result.afterDestroy, 'the observer kept running after destroy').toBe(true);
  expect(result.afterInit, 'init did not restore the stripes').toBe(true);
  expect(result.marker).toBe(true);
});

test('external sorting works on an ordinary table too, and leaves the rows where they are', async ({ page }) => {
  await page.goto('/tests/fixtures/virtual-tables.html');
  const table = page.locator('#t-external');
  await table.locator('th[data-sort="name"] .table-sort-btn').click();
  await expect(table.locator('th[data-sort="name"]')).toHaveAttribute('aria-sort', 'ascending');
  await expect(table.locator('tbody tr td:first-child')).toHaveText(['Charlie', 'Alpha', 'Bravo']);
});

test('in a virtual table, select-all is the application\'s: the library reports clicks and leaves its state alone', async ({ page }) => {
  await page.goto('/tests/fixtures/virtual-tables.html');
  const table = page.locator('#t-virtual-select');
  await table.evaluate((t) => {
    window.__wzEvents = [];
    t.addEventListener('webzicon:select-all-change', (e) => window.__wzEvents.push(['all', e.detail.checked]));
    t.addEventListener('webzicon:selection-change', (e) => window.__wzEvents.push(['row', e.detail.checked, !!e.detail.row, e.detail.virtual]));
  });
  await table.getByLabel('Select WZ-100011').check();
  const all = table.locator('.table-select-all');
  /* one of three rendered rows is checked, but the list has 1,000: the
     library must not claim "some selected" or "all selected" on its own */
  await expect(all).not.toBeChecked();
  expect(await all.evaluate((c) => c.indeterminate)).toBe(false);
  await all.check();
  const events = await page.evaluate(() => window.__wzEvents);
  expect(events[0]).toEqual(['row', true, true, true]);
  expect(events).toContainEqual(['all', true]);
  await expect(table.locator('.table-select-row:checked')).toHaveCount(3);
});
