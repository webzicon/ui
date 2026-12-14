/*  The dark theme from the system with the stylesheet alone (no theme.js).
 *
 *  A root with no data-theme follows prefers-color-scheme; data-theme set
 *  by hand or by theme.js (which now writes "light" too) always wins. The
 *  twins build/system-dark.mjs writes must give exactly the dark theme's
 *  values, accents included. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/system-dark.html';
const TOKENS = ['--surface', '--surface-raised', '--text', '--text-soft', '--border', '--color-primary', '--color-primary-soft', '--focus-ring'];

async function snapshot(page) {
  return page.evaluate((tokens) => {
    const root = getComputedStyle(document.documentElement);
    const out = { body: getComputedStyle(document.body).backgroundColor, scheme: root.colorScheme,
      card: getComputedStyle(document.getElementById('card')).backgroundColor,
      primary: getComputedStyle(document.getElementById('primary')).backgroundColor };
    for (const t of tokens) out[t] = root.getPropertyValue(t).trim();
    return out;
  }, TOKENS);
}

async function themed(page, { scheme, theme, accent }) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto(FIXTURE);
  await page.evaluate(([t, a]) => {
    const html = document.documentElement;
    if (t) html.setAttribute('data-theme', t);
    if (a) html.setAttribute('data-accent', a);
    /* a new theme or accent starts the button's color transition; finish
       it, or a slow runner reads a color part way there */
    document.getAnimations().forEach((anim) => anim.finish());
  }, [theme, accent]);
  return snapshot(page);
}

test('with no data-theme, a dark system gets exactly the dark theme', async ({ page }) => {
  const system = await themed(page, { scheme: 'dark' });
  const dark = await themed(page, { scheme: 'light', theme: 'dark' });
  expect(system).toEqual(dark);
  const light = await themed(page, { scheme: 'light' });
  expect(light.body).not.toBe(dark.body);
});

test('an accent follows the system too', async ({ page }) => {
  for (const accent of ['indigo', 'teal', 'rose']) {
    const system = await themed(page, { scheme: 'dark', accent });
    const dark = await themed(page, { scheme: 'light', theme: 'dark', accent });
    expect(system, accent).toEqual(dark);
  }
});

test('an explicit data-theme wins over the system', async ({ page }) => {
  const forcedLight = await themed(page, { scheme: 'dark', theme: 'light' });
  const light = await themed(page, { scheme: 'light' });
  expect(forcedLight).toEqual(light);
  const hc = await themed(page, { scheme: 'dark', theme: 'high-contrast' });
  const hcLight = await themed(page, { scheme: 'light', theme: 'high-contrast' });
  expect(hc).toEqual(hcLight);
});

test('theme.js writes data-theme="light" too, so a light choice holds on a dark system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('webzicon-ui-theme', 'light'));
  await page.goto('/docs/index.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(bg);
});

test('theme.js with no stored choice writes the system theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/docs/index.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
