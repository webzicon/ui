/*  Controls that line up at every size with a
 *  mouse and on a touch screen, dark pages that print light, closed sections
 *  that print open, density as a remembered preference that reaches lists,
 *  menus and the sidebar, the icon-only text size button, and the rebuilt
 *  Density, Sizing, Font-Size Control and Print Styles pages.
 */
import { test, expect } from '@playwright/test';

async function gotoDoc(page, slug) {
  await page.goto(`/docs/index.html?page=${slug}`);
  await page.locator(`body[data-page="${slug}"]`).waitFor();
}

/* heights of each row of the Sizing page's filter bars: fields and buttons,
   and the select apart, since a native select (no appearance: base-select,
   so Firefox and WebKit) takes its line box from the platform and is held
   to within 2px, as in the sized-controls test in a11y.spec.mjs */
const barHeights = (page) => page.locator('#sz-alignment .doc-sz-bar').evaluateAll((bars) => bars.map((bar) => {
  const h = (e) => Math.round(e.getBoundingClientRect().height * 2) / 2;
  const shown = [...bar.querySelectorAll('input, select, .form-select-rich, button')].filter((e) => e.offsetParent);
  return {
    exact: shown.filter((e) => e.tagName !== 'SELECT').map(h),
    select: shown.filter((e) => e.tagName === 'SELECT').map(h),
    themed: CSS.supports('appearance', 'base-select'),
  };
}));
const expectLevel = (row) => {
  expect(new Set(row.exact).size, `fields and buttons ${row.exact}`).toBe(1);
  for (const s of row.select) {
    if (row.themed) expect(s, `select ${s} against ${row.exact[0]}`).toBe(row.exact[0]);
    else expect(Math.abs(s - row.exact[0]), `select ${s} against ${row.exact[0]}`).toBeLessThanOrEqual(2);
  }
};

test.afterEach(async ({ page }) => {
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) { /* a page without storage */ } }).catch(() => {});
});

test('fields, selects and buttons of one size are one height with a mouse', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoDoc(page, 'sizing');
  for (const row of await barHeights(page)) expectLevel(row);
});

test('on a touch screen they stay level, at 16px text or more', async ({ browser, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox has no mobile emulation');
  const ctx = await browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 1024, height: 900 } });
  const page = await ctx.newPage();
  await gotoDoc(page, 'sizing');
  for (const row of await barHeights(page)) expectLevel(row);
  const sizes = await page.locator('#sz-alignment .doc-sz-bar').first().locator('input, button').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
  for (const s of sizes) expect(s).toBeGreaterThanOrEqual(16);
  await ctx.close();
});

test('a page in the dark theme prints with light colors and the light accent', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('webzicon-ui-theme', 'dark'); localStorage.setItem('webzicon-ui-accent', 'teal'); });
  await page.goto('/templates/record-detail.html');
  const read = () => page.evaluate(() => {
    const t = document.querySelector('.card-title');
    return {
      scheme: getComputedStyle(document.documentElement).colorScheme,
      title: getComputedStyle(t).color,
      card: getComputedStyle(document.querySelector('.card')).backgroundColor,
      primary: getComputedStyle(document.documentElement).getPropertyValue('--color-primary-text').trim(),
    };
  });
  const screen = await read();
  expect(screen.scheme).toBe('dark');
  await page.emulateMedia({ media: 'print' });
  const paper = await read();
  expect(paper.scheme).toBe('light');
  expect(paper.title).toBe('rgb(17, 24, 39)');
  expect(paper.card).toBe('rgb(255, 255, 255)');
  /* the teal accent's light text step, not its dark one */
  expect(paper.primary).toBe('#0f766e');   // teal-700, the light step
});

test('high contrast prints as it is', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('webzicon-ui-theme', 'high-contrast'));
  await page.goto('/templates/record-detail.html');
  const border = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--border').trim());
  const screen = await border();
  await page.emulateMedia({ media: 'print' });
  expect(await border()).toBe(screen);
});

test('closed accordions print open where the browser exposes their content', async ({ page }) => {
  await gotoDoc(page, 'print-styles');
  const supported = await page.evaluate(() => CSS.supports('selector(::details-content)'));
  test.skip(!supported, 'this browser has no ::details-content');
  const body = page.locator('#doc-pr-notes .accordion-body');
  await expect(body).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(body).toBeVisible();
});

test('setDensity stores and applies the density, and the control follows', async ({ page }) => {
  await gotoDoc(page, 'density');
  const group = page.locator('#dn-pref [data-density-control]');
  await expect(group.locator('input[value="comfortable"]')).toBeChecked();
  await group.locator('label:has(input[value="compact"])').click();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  expect(await page.evaluate(() => [localStorage.getItem('webzicon-ui-density'), WebziconTheme.currentDensity()])).toEqual(['compact', 'compact']);
  /* applied before first paint on the next page */
  await page.goto('/templates/records.html');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  await page.evaluate(() => WebziconTheme.setDensity('comfortable'));
  await expect(page.locator('html')).not.toHaveAttribute('data-density', /.*/);
  expect(await page.evaluate(() => localStorage.getItem('webzicon-ui-density'))).toBeNull();
  /* a name it does not know changes nothing */
  await page.evaluate(() => WebziconTheme.setDensity('tiny'));
  await expect(page.locator('html')).not.toHaveAttribute('data-density', /.*/);
});

test('compact reaches list rows, menu items and sidebar links, and keeps targets above 24px', async ({ page }) => {
  await gotoDoc(page, 'density');
  const rows = await page.locator('#doc-dn-measure tr').evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)));
  const by = Object.fromEntries(rows.map(([name, a, b]) => [name, [parseFloat(a), parseFloat(b)]]));
  for (const name of ['Button height', 'Field height', 'Table row height', 'List group row height', 'Menu item height', 'Sidebar link height']) {
    expect(by[name][1], name).toBeLessThan(by[name][0]);
    expect(by[name][1], name).toBeGreaterThanOrEqual(24);
  }
});

test('the density panel fits more orders in compact', async ({ page }) => {
  await gotoDoc(page, 'density');
  const fit = async () => parseInt(await page.locator('#doc-dn-count').textContent(), 10);
  const comfortable = await fit();
  await page.locator('#doc-dn-pick label:has(input[value="compact"])').click();
  expect(await fit()).toBeGreaterThan(comfortable);
});

test('the icon-only text size button opens on the current size and sets it', async ({ page }) => {
  await gotoDoc(page, 'font-size');
  const menu = page.locator('#fs-try .menu');
  const trigger = menu.locator('.menu-trigger');
  await expect(trigger).toHaveAttribute('aria-label', 'Text size');
  await trigger.click();
  await menu.locator('.menu-item[data-value="large"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
  await expect(page.locator('#doc-fs-readout [data-fs="root"]')).toHaveText('18px');
  /* every other control follows */
  await expect(page.locator('#fs-segmented input[value="large"]')).toBeChecked();
  await expect(page.locator('#doc-fs')).toHaveValue('large');
  /* it opens on the checked item, marked for assistive technology */
  await trigger.click();
  await expect(menu.locator('.menu-item[data-value="large"]')).toBeFocused();
  await expect(menu.locator('.menu-item[data-value="large"]')).toHaveAttribute('aria-checked', 'true');
  await expect(menu.locator('.menu-item[data-value="normal"]')).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'xl');
  await page.evaluate(() => WebziconTheme.setFontSize('normal'));
});

test('the docs header carries the text size button', async ({ page }) => {
  await gotoDoc(page, 'buttons');
  const trigger = page.locator('.doc-header-right .menu-trigger[aria-label="Text size"]');
  await trigger.click();
  await page.locator('.doc-header-right .menu-item[data-value="xl"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'xl');
  await page.evaluate(() => WebziconTheme.setFontSize('normal'));
});

test('sizing: the table reads in groups, and explicit sizes survive compact', async ({ page }) => {
  await gotoDoc(page, 'sizing');
  await expect(page.locator('.doc-size-group')).toHaveCount(4);
  await expect(page.locator('.doc-size-table tbody th[scope="row"]').first()).toHaveCSS('text-transform', 'none');
  await page.locator('label:has(#doc-sz-compact)').click();
  await expect(page.locator('#doc-sz-note')).toContainText('kept their size');
  const h = await page.locator('#doc-sz-box .doc-sz-h').allTextContents();
  /* small, default, large, field: small and large unchanged from comfortable */
  await page.locator('label:has(#doc-sz-compact)').click();
  const before = await page.locator('#doc-sz-box .doc-sz-h').allTextContents();
  expect(h[0]).toBe(before[0]);
  expect(h[2]).toBe(before[2]);
  expect(parseFloat(h[1])).toBeLessThan(parseFloat(before[1]));
});

test('print styles: the switch shows the paper version and puts the screen back', async ({ page }) => {
  await gotoDoc(page, 'print-styles');
  const sheet = page.locator('#doc-pr-sheet');
  await expect(sheet.locator('.doc-pr-ref')).toBeHidden();
  await page.locator('label:has(#doc-pr-toggle)').click();
  await expect(sheet.locator('.doc-pr-ref')).toBeVisible();
  await expect(sheet.locator('.btn').first()).toBeHidden();
  await expect(sheet).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#doc-pr-notes')).toHaveJSProperty('open', true);
  await page.locator('label:has(#doc-pr-toggle)').click();
  await expect(sheet.locator('.doc-pr-ref')).toBeHidden();
  await expect(sheet.locator('.btn').first()).toBeVisible();
  await expect(page.locator('#doc-pr-notes')).toHaveJSProperty('open', false);
});
