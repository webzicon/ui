/*  Layout knobs and helpers: the .auto-grid column
 *  cap and exact count, the 1920 and 2560 px breakpoint tokens, the
 *  text and overflow helpers and the icon-text size. */

import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/tests/fixtures/layout-helpers.html');
  await expect(page.locator('h1')).toHaveText('Layout helpers fixture');
});

const columns = (page, style) => page.evaluate((st) => {
  const g = document.createElement('div');
  g.className = 'auto-grid';
  g.setAttribute('style', st);
  for (let i = 0; i < 12; i++) g.appendChild(document.createElement('div'));
  document.getElementById('stage').appendChild(g);
  const n = getComputedStyle(g).gridTemplateColumns.split(' ').length;
  g.remove();
  return n;
}, style);

test('.auto-grid caps its columns, and shows an exact count with --auto-grid-min: 0px', async ({ page }) => {
  expect(await columns(page, '--auto-grid-min: 8rem;')).toBeGreaterThan(4);
  expect(await columns(page, '--auto-grid-min: 8rem; --auto-grid-max-columns: 4;')).toBe(4);
  expect(await columns(page, '--auto-grid-min: 0px; --auto-grid-max-columns: 7;')).toBe(7);
  expect(await columns(page, '--auto-grid-min: 0px; --auto-grid-max-columns: 1;')).toBe(1);
});

test('the breakpoint scale reaches 1920 and 2560 px', async ({ page }) => {
  const bp = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return [cs.getPropertyValue('--breakpoint-2xl').trim(), cs.getPropertyValue('--breakpoint-3xl').trim()];
  });
  expect(bp).toEqual(['1920px', '2560px']);
});

test('text and overflow helpers behave, and a colour role wins over a component colour', async ({ page }) => {
  const r = await page.evaluate(() => {
    const t = document.getElementById('t');
    const c = document.getElementById('c');
    const s = document.getElementById('s');
    return {
      truncated: t.scrollWidth > t.clientWidth && getComputedStyle(t).textOverflow === 'ellipsis',
      clampLines: Math.round(c.clientHeight / parseFloat(getComputedStyle(c).lineHeight)),
      scrolls: s.scrollHeight > s.clientHeight && s.clientHeight <= 80,
      badge: getComputedStyle(document.getElementById('b')).color,
      danger: getComputedStyle(document.getElementById('danger')).color,
    };
  });
  expect(r.truncated).toBe(true);
  expect(r.clampLines).toBe(2);
  expect(r.scrolls).toBe(true);
  expect(r.badge).toBe(r.danger);
});

test('icon-text is the body-text size', async ({ page }) => {
  await expect(page.locator('#i')).toHaveCSS('width', '14px');
});
