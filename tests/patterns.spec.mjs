/*  Application patterns: the tint modifier
 *  and icon tile, the interactive card and revealed actions,
 *  dropdown swatches, sidebar counts and the phone strip,
 *  chip toggles, expanders, select-all and changed rows,
 *  key/value tiles and the zoned header, and the entry animation. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/patterns.html';

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('Application patterns fixture');
  page.__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

const style = (page, sel, prop, pseudo) => page.evaluate(([s, p, ps]) => getComputedStyle(document.querySelector(s), ps || null)[p], [sel, prop, pseudo]);

test('a .tint-<hue> colours an icon tile, and its icon scales with it', async ({ page }) => {
  expect(await style(page, '#tile', 'backgroundColor')).toBe(await style(page, '#sky-bg', 'backgroundColor'));
  expect(await style(page, '#tile', 'color')).toBe(await style(page, '#sky-bg', 'color'));
  const sizes = await page.evaluate(() => ({ tile: document.getElementById('tile').offsetWidth, icon: document.querySelector('#tile .icon').offsetWidth }));
  expect(sizes.tile).toBe(36);
  expect(sizes.icon).toBeGreaterThan(16);
  expect(sizes.icon).toBeLessThan(24);
});

test('an interactive card follows its link from anywhere, while inner buttons stay their own', async ({ page }) => {
  /* a raw click on the description: Playwright's own click would refuse,
     because the stretched link covers the paragraph, which is the point */
  const p = await page.locator('#card p').boundingBox();
  await page.mouse.click(p.x + 10, p.y + p.height / 2);
  await expect(page).toHaveURL(/#target$/);
  const onButton = await page.evaluate(() => {
    const b = document.getElementById('card-edit').getBoundingClientRect();
    return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2).id;
  });
  expect(onButton).toBe('card-edit');
});

test('revealed actions appear on hover and on focus within', async ({ page }) => {
  await page.mouse.move(0, 0);
  await expect.poll(() => style(page, '#reveal', 'opacity')).toBe('0');
  await page.locator('#card').hover();
  await expect.poll(() => style(page, '#reveal', 'opacity')).toBe('1');
  await page.mouse.move(0, 0);
  await page.locator('#card-link').focus();
  await expect.poll(() => style(page, '#reveal', 'opacity')).toBe('1');
});

test('a dropdown item lays out its swatch, which reads the tint', async ({ page }) => {
  expect(await style(page, '#dd-swatch', 'display')).toBe('flex');
  const ref = await page.evaluate(() => { const x = document.createElement('span'); x.style.color = 'var(--tint-emerald-text)'; document.body.appendChild(x); return getComputedStyle(x).color; });
  expect(await style(page, '#swatch', 'backgroundColor')).toBe(ref);
});

test('the sidebar becomes a horizontal strip on a phone', async ({ page }) => {
  expect(await style(page, '#strip nav', 'display')).toBe('block');
  await page.setViewportSize({ width: 375, height: 800 });
  /* WebKit can apply the new width a moment after the resize returns */
  await expect.poll(() => style(page, '#strip nav', 'display')).toBe('flex');
  expect(await style(page, '#strip nav', 'flexDirection')).toBe('row');
  expect(await style(page, '#strip nav', 'overflowX')).toBe('auto');
});

test('a chip toggle fills with its hue when pressed', async ({ page }) => {
  await page.locator('#chip').click();
  await expect(page.locator('#chip')).toHaveAttribute('aria-pressed', 'true');
  const red = await style(page, '#red-ref', 'backgroundColor');
  await page.mouse.move(0, 0);
  /* the fill fades in over the fast transition */
  await expect.poll(() => style(page, '#chip', 'backgroundColor')).toBe(red);
});

test('an expander shows its body from aria-expanded, and header buttons stay separate', async ({ page }) => {
  await expect(page.locator('#exp-body')).toBeHidden();
  await page.locator('#exp-toggle').click();
  await expect(page.locator('#exp-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#exp-body')).toBeVisible();
  await page.locator('#exp-action').click();
  await expect(page.locator('#exp-toggle')).toHaveAttribute('aria-expanded', 'true');
  /* a framework sets the attribute itself */
  await page.evaluate(() => document.getElementById('exp-toggle').setAttribute('aria-expanded', 'false'));
  await expect(page.locator('#exp-body')).toBeHidden();
});

test('select-all checks the group, and shows indeterminate when some are checked', async ({ page }) => {
  const state = () => page.evaluate(() => {
    const a = document.getElementById('all');
    return { checked: a.checked, mixed: a.indeterminate, members: ['g1', 'g2', 'g3'].map((id) => document.getElementById(id).checked) };
  });
  await page.locator('#g1').check();
  expect(await state()).toEqual({ checked: false, mixed: true, members: [true, false, false] });
  await page.locator('#all').click();
  expect(await state()).toEqual({ checked: true, mixed: false, members: [true, true, true] });
  await page.locator('#all').click();
  expect(await state()).toEqual({ checked: false, mixed: false, members: [false, false, false] });
  /* the app changes members in code, then asks for a refresh */
  await page.evaluate(() => { document.getElementById('g2').checked = true; WebziconUI.refresh(document.body); });
  expect((await state()).mixed).toBe(true);
});

test('a changed row takes the amber tint', async ({ page }) => {
  expect(await style(page, '#changed td', 'backgroundColor')).toBe(await style(page, '#amber-ref', 'backgroundColor'));
});

test('key/value tiles sit in columns and the zoned header centres its middle', async ({ page }) => {
  const kvColumns = (await style(page, '#kv', 'gridTemplateColumns')).split(' ').length;
  expect(kvColumns).toBe(4);
  const centre = await page.evaluate(() => {
    const bar = document.getElementById('zoned').getBoundingClientRect();
    const mid = document.getElementById('zone-center').getBoundingClientRect();
    return Math.abs((mid.left + mid.width / 2) - (bar.left + bar.width / 2));
  });
  expect(centre).toBeLessThan(2);
});

test('.enter animates in, and not under reduced motion', async ({ page }) => {
  expect(await style(page, '#entering', 'animationName')).toBe('wz-enter');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const seconds = parseFloat(await style(page, '#entering', 'animationDuration'));
  expect(seconds).toBeLessThan(0.001);   /* serialized as 1e-05s */
});
