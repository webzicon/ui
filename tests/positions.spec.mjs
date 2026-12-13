/*  Where the floating pieces sit: Back to Top at the bottom center or a
 *  bottom corner, and the toast region in any of six positions, below a
 *  sticky header, or contained in a panel. Motion is
 *  reduced so every measurement is of the resting position. */

import { test, expect } from '@playwright/test';

const EDGE = 16; /* --space-4 */

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.__errors = errors;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/showcase.html');
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

/* gaps between a box and the viewport's edges, scrollbar excluded */
/* headless Chromium may draw no frames, so end any entrance first */
/* finishes what can finish; a spinner turns for ever, even with reduced motion */
const settle = (page) => page.evaluate(() => document.getAnimations()
  .filter((a) => a.effect && a.effect.getComputedTiming().endTime !== Infinity)
  .forEach((a) => a.finish()));

async function gaps(page, locator) {
  await settle(page);
  const box = await locator.boundingBox();
  const vw = await page.evaluate(() => document.documentElement.clientWidth);
  const vh = await page.evaluate(() => document.documentElement.clientHeight);
  return { left: box.x, right: vw - box.x - box.width, top: box.y, bottom: vh - box.y - box.height };
}

test('back to top sits at the bottom center, or a bottom corner with a class', async ({ page }) => {
  const btt = page.locator('[data-back-to-top]');
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(btt).not.toHaveClass(/hidden/);

  let g = await gaps(page, btt);
  expect(Math.abs(g.left - g.right)).toBeLessThanOrEqual(1);
  expect(g.bottom).toBeCloseTo(EDGE, 0);

  await btt.evaluate((b) => b.classList.add('back-to-top-left'));
  g = await gaps(page, btt);
  expect(g.left).toBeCloseTo(EDGE, 0);
  expect(g.bottom).toBeCloseTo(EDGE, 0);

  await btt.evaluate((b) => b.classList.replace('back-to-top-left', 'back-to-top-right'));
  g = await gaps(page, btt);
  expect(g.right).toBeCloseTo(EDGE, 0);
  expect(g.bottom).toBeCloseTo(EDGE, 0);
});

test('back to top keeps its position classes inside an app shell workspace', async ({ page }) => {
  await page.goto('/templates/records.html');
  const ws = page.locator('.shell-workspace');
  const btt = ws.locator('> [data-back-to-top]');
  /* measure the resting layout whether or not this size scrolls far enough */
  await btt.evaluate((b) => b.classList.remove('hidden'));
  const inner = () => ws.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left + el.clientLeft, right: r.left + el.clientLeft + el.clientWidth };
  });
  const w = await inner();
  let b = (await settle(page), await btt.boundingBox());
  expect(Math.abs((b.x - w.left) - (w.right - b.x - b.width))).toBeLessThanOrEqual(1);

  await btt.evaluate((el) => el.classList.add('back-to-top-left'));
  b = (await settle(page), await btt.boundingBox());
  expect(b.x - w.left).toBeCloseTo(EDGE, 0);

  await btt.evaluate((el) => el.classList.replace('back-to-top-left', 'back-to-top-right'));
  b = (await settle(page), await btt.boundingBox());
  expect(w.right - b.x - b.width).toBeCloseTo(EDGE, 0);
});

test('a toast goes to the region the page placed, in each of six positions', async ({ page }) => {
  for (const pos of ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']) {
    await page.evaluate((p) => {
      document.querySelectorAll('.toast-region').forEach((r) => r.remove());
      const r = document.createElement('div');
      r.className = 'toast-region toast-' + p;
      document.body.appendChild(r);
      window.WebziconUI.toast.show('At ' + p + '.', { duration: 0 });
    }, pos);
    const toast = page.locator('.toast-region.toast-' + pos + ' > .toast');
    await expect(toast, pos).toHaveCount(1);
    const g = await gaps(page, toast);
    const [v, h] = pos.split('-');
    expect(g[v], pos).toBeCloseTo(EDGE, 0);
    if (h === 'center') expect(Math.abs(g.left - g.right), pos).toBeLessThanOrEqual(1);
    else expect(g[h], pos).toBeCloseTo(EDGE, 0);
  }
});

test('without a placed region, toasts use one the library makes at the bottom right', async ({ page }) => {
  await page.evaluate(() => window.WebziconUI.toast.show('Saved.'));
  const toast = page.locator('body > .toast-region > .toast');
  await expect(toast).toHaveCount(1);
  const g = await gaps(page, toast);
  expect(g.right).toBeCloseTo(EDGE, 0);
  expect(g.bottom).toBeCloseTo(EDGE, 0);
});

test('the newest toast lands nearest the edge, and a top region clears a sticky header', async ({ page }) => {
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--toast-offset-top', '80px');
    const top = document.createElement('div');
    top.className = 'toast-region toast-top-right';
    document.body.appendChild(top);
    window.WebziconUI.toast.show('First.', { duration: 0 });
    window.WebziconUI.toast.show('Second.', { duration: 0 });
  });
  await settle(page);
  const first = await page.locator('.toast', { hasText: 'First.' }).boundingBox();
  const second = await page.locator('.toast', { hasText: 'Second.' }).boundingBox();
  expect(second.y).toBeLessThan(first.y);
  expect(second.y).toBeCloseTo(80, 0);

  await page.evaluate(() => {
    document.querySelector('.toast-region').remove();
    const bottom = document.createElement('div');
    bottom.className = 'toast-region toast-bottom-left';
    document.body.appendChild(bottom);
    window.WebziconUI.toast.show('Third.', { duration: 0 });
    window.WebziconUI.toast.show('Fourth.', { duration: 0 });
  });
  await settle(page);
  const third = await page.locator('.toast', { hasText: 'Third.' }).boundingBox();
  const fourth = await page.locator('.toast', { hasText: 'Fourth.' }).boundingBox();
  expect(fourth.y).toBeGreaterThan(third.y);
});

test('a contained region keeps its toasts inside the panel, reached only by the region option', async ({ page }) => {
  await page.evaluate(() => {
    const panel = document.createElement('div');
    panel.id = 'panel';
    panel.style.cssText = 'position:fixed; top:100px; left:100px; width:500px; height:300px;';
    panel.innerHTML = '<div class="toast-region toast-region-contained toast-top-left" id="panel-toasts"></div>';
    document.body.appendChild(panel);
    window.WebziconUI.toast.show('In the panel.', { region: '#panel-toasts', duration: 0 });
    window.WebziconUI.toast.show('By element.', { region: document.getElementById('panel-toasts'), duration: 0 });
    window.WebziconUI.toast.show('On the page.', { duration: 0 });
    window.WebziconUI.toast.show('Unknown region.', { region: '#nowhere', duration: 0 });
  });
  await expect(page.locator('#panel-toasts > .toast')).toHaveCount(2);
  /* toasts without the option, or naming nothing, go to the page's region */
  await expect(page.locator('body > .toast-region:not(.toast-region-contained) > .toast')).toHaveCount(2);

  await settle(page);
  /* newest first in a top region */
  const t = await page.locator('#panel-toasts > .toast').last().boundingBox();
  expect(t.x).toBeCloseTo(100 + EDGE, 0);
  expect(t.y).toBeCloseTo(100 + EDGE, 0);
  expect(t.x + t.width).toBeLessThanOrEqual(600);
});
