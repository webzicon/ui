/*  The tab change
 *  and dialog open events, a scroll lock that hands back the author's own
 *  body overflow, dropdown type-ahead, and in-app reduced motion reaching
 *  the last few animations that followed only the system setting. */

import { test, expect } from '@playwright/test';

async function gotoDoc(page, slug) {
  await page.goto(`/docs/index.html?page=${slug}`);
  await page.locator(`body[data-page="${slug}"]`).waitFor();
}

/* records every listed event the document sees, with a summary of detail */
async function record(page, names) {
  await page.evaluate((list) => {
    window.__seen = [];
    for (const name of list) {
      document.addEventListener(name, (e) => {
        const d = e.detail || {};
        window.__seen.push({ name, target: e.target.id || e.target.className,
          tab: d.tab ? d.tab.textContent.trim() : undefined,
          previous: d.previous ? d.previous.textContent.trim() : d.previous,
          panel: d.panel ? d.panel.id : undefined,
          opener: d.opener ? d.opener.id || d.opener.tagName : d.opener });
      });
    }
  }, names);
}
const seen = (page) => page.evaluate(() => window.__seen);

test('selecting another tab fires webzicon:tab-change once, and reselecting fires nothing', async ({ page }) => {
  await gotoDoc(page, 'tabs');
  await record(page, ['webzicon:tab-change']);
  const nav = page.locator('#doc-tab-motion');
  await nav.locator('.tab-btn', { hasText: 'This week' }).click();
  await expect.poll(() => seen(page)).toEqual([
    { name: 'webzicon:tab-change', target: 'doc-tab-motion', tab: 'This week', previous: 'Today', panel: 'doc-tabt-p2', opener: undefined },
  ]);
  await expect(page.locator('#doc-tabt-said')).toHaveText('webzicon:tab-change: Today to This week.');
  /* the arrow key moves the selection too */
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await seen(page)).map((e) => e.tab)).toEqual(['This week', 'This month']);
  /* the tab already selected */
  await nav.locator('.tab-btn', { hasText: 'This month' }).click();
  expect((await seen(page)).length).toBe(2);
});

test('a modal fires webzicon:modal-open with its opener, and closing hands back the author\'s body overflow', async ({ page }) => {
  await gotoDoc(page, 'modals');
  await record(page, ['webzicon:modal-open', 'webzicon:modal-close']);
  await page.evaluate(() => { document.body.style.overflow = 'clip'; });
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  await page.locator('#doc-md-refund-open').click();
  await expect.poll(async () => (await seen(page)).map((e) => e.name)).toEqual(['webzicon:modal-open']);
  expect((await seen(page))[0]).toMatchObject({ target: 'doc-md-refund', opener: 'doc-md-refund-open' });
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  /* the page keeps its width: the scrollbar's space is kept, or there is none */
  expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(width);
  /* the close button, not Escape: the docs page's own Escape handler (its
     phone sidebar) also writes body overflow */
  await page.locator('#doc-md-refund [data-modal-close]').first().click();
  await expect.poll(async () => (await seen(page)).map((e) => e.name)).toEqual(['webzicon:modal-open', 'webzicon:modal-close']);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('clip');
});

test('a modal keeps an aria-labelledby the author set', async ({ page }) => {
  await gotoDoc(page, 'modals');
  await page.evaluate(() => document.querySelector('#doc-md-refund .modal').setAttribute('aria-labelledby', 'doc-md-refund-open'));
  await page.locator('#doc-md-refund-open').click();
  await expect(page.locator('#doc-md-refund .modal')).toHaveAttribute('aria-labelledby', 'doc-md-refund-open');
});

test('a drawer fires webzicon:drawer-open, not the modal event', async ({ page }) => {
  await gotoDoc(page, 'drawer');
  const backdrop = await page.evaluate(() => document.querySelector('.drawer-backdrop').id);
  await record(page, ['webzicon:drawer-open', 'webzicon:modal-open']);
  await page.evaluate((id) => WebziconUI.drawer.open(id), backdrop);
  await expect.poll(async () => (await seen(page)).map((e) => e.name)).toEqual(['webzicon:drawer-open']);
  expect((await seen(page))[0].target).toBe(backdrop);
});

test('a dropdown list jumps to the item a typed letter starts', async ({ page }) => {
  await gotoDoc(page, 'dropdowns');
  const trigger = page.locator('#doc-dd-trigger');
  const focused = () => page.evaluate(() => document.activeElement.textContent.trim());
  /* on the closed trigger, a letter opens the list at that item */
  await trigger.focus();
  await page.keyboard.press('s');
  await expect(page.locator('#doc-dd-status .dropdown-menu')).toBeVisible();
  await expect.poll(focused).toBe('Shipped');
  /* in the open list, after a pause (letters typed within half a second
     build one prefix): another letter, then one that wraps to the top */
  await page.waitForTimeout(600);
  await page.keyboard.press('r');
  await expect.poll(focused).toBe('Refunded');
  await page.waitForTimeout(600);
  await page.keyboard.press('a');
  await expect.poll(focused).toBe('Any status');
  /* Enter still chooses */
  await page.keyboard.press('Enter');
  await expect(trigger).toContainText('Any status');
});

test('data-motion="reduced" reaches the flip card, the busy tree item and view transitions; "full" keeps them under a reduced system', async ({ page }) => {
  await page.goto('/tests/fixtures/system-dark.html');
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="flip-card is-flipped" id="fc"><div class="flip-card-inner" id="fci">
        <div class="flip-card-face flip-card-front" id="fcf">Front</div>
        <div class="flip-card-face flip-card-back">Back</div></div></div>
      <ul class="tree"><li><button type="button" class="tree-item" aria-busy="true" id="busy">Loading</button></li></ul>`);
  });
  const look = () => page.evaluate(() => ({
    inner: getComputedStyle(document.getElementById('fci')).transform,
    front: getComputedStyle(document.getElementById('fcf')).opacity,
    busy: getComputedStyle(document.getElementById('busy'), '::before').opacity,
    busyAnim: getComputedStyle(document.getElementById('busy'), '::before').animationName,
  }));
  /* the page's own choice, on a system with no preference; the faces still
     cross-fade over 0.01ms, so read once that has ended */
  await page.evaluate(() => document.documentElement.setAttribute('data-motion', 'reduced'));
  await expect.poll(async () => (await look()).front).toBe('0');
  const reduced = await look();
  expect(reduced.inner).toBe('none');
  expect(reduced.front).toBe('0');
  expect(reduced.busy).toBe('0.5');
  expect(reduced.busyAnim).toBe('none');
  /* the same as the system setting gives */
  await page.evaluate(() => document.documentElement.removeAttribute('data-motion'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(look).toEqual(reduced);
  /* "full" opts back in: the card turns in 3D again */
  await page.evaluate(() => document.documentElement.setAttribute('data-motion', 'full'));
  const full = await look();
  expect(full.inner).not.toBe('none');
  expect(full.busyAnim).toBe('tree-busy');
});

test('a date picker writes and reads its own format, starts the week where told, and reports the ISO date', async ({ page }) => {
  await gotoDoc(page, 'date-picker');
  await record(page, ['webzicon:date-change']);
  const field = page.locator('#doc-dp-eu');
  const toggle = page.locator('#doc-dp-eu-picker .date-picker-toggle');
  /* a typed day-first date opens the calendar on that day */
  await field.fill('31/12/2026');
  await toggle.click();
  const dialog = page.locator('#doc-dp-eu-picker .date-picker-dialog');
  await expect(dialog.locator('th').first()).toHaveText('Mo');
  await expect(dialog.locator('th').last()).toHaveText('Su');
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', 'December 31, 2026');
  /* Home goes back to Monday the 28th; Enter writes it day first */
  await page.keyboard.press('Home');
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', 'December 28, 2026');
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('28/12/2026');
  const detail = await page.evaluate(() => new Promise((resolve) => {
    const root = document.getElementById('doc-dp-eu-picker');
    root.addEventListener('webzicon:date-change', (e) => resolve(e.detail), { once: true });
    root.querySelector('.date-picker-toggle').click();
    root.querySelector('.date-picker-today').click();
  }));
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  expect(detail).toEqual({
    value: `${two(now.getDate())}/${two(now.getMonth() + 1)}/${now.getFullYear()}`,
    iso: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`,
  });
  await expect(page.locator('#doc-dp-eu-help')).toContainText('sent to the server as');
});

test('a date picker with no format still writes mm/dd/yyyy and starts on Sunday', async ({ page }) => {
  await gotoDoc(page, 'date-picker');
  await page.locator('#doc-dp-ship').fill('12/31/2026');
  await page.locator('#doc-dp-ship').locator('xpath=..').locator('.date-picker-toggle').click();
  const dialog = page.locator('#doc-dp-ship').locator('xpath=..').locator('.date-picker-dialog');
  await expect(dialog.locator('th').first()).toHaveText('Su');
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', 'December 31, 2026');
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-dp-ship')).toHaveValue('12/31/2026');
});
