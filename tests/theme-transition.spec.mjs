/*  Theme changes. A theme the person picks cross-fades the page through a
 *  view transition, and any movement in progress (the theme switch's own
 *  pill, a tab indicator) keeps going through theme.js's style refresh
 *  instead of snapping to its end. A theme set by code applies at once,
 *  and reduced motion always switches at once.
 *  Runs on the Settings template, whose Appearance tab drives theme.js.
 */
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/templates/settings.html');
  await page.locator('[role="tablist"][data-wz-ready]').waitFor();
  await page.locator('[data-tab-target="st-appearance"]').click();
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
});

/* notes whether a cross-fade ever started (theme.js marks <html> with
   data-theme-changing for the length of one) */
const watchFade = (page) => page.evaluate(() => {
  window.__fade = false;
  new MutationObserver(() => { if (document.documentElement.hasAttribute('data-theme-changing')) window.__fade = true; })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme-changing'] });
});
const faded = (page) => page.evaluate(() => window.__fade);
const pillAt = (page) => page.evaluate(() =>
  new DOMMatrixReadOnly(getComputedStyle(document.querySelector('input[name="st-theme"]').closest('.segmented'), '::before').transform).m41);

test('picking Dark slides the pill and cross-fades the page', async ({ page }) => {
  /* a slow pill (3s), so the slide can be caught mid-way after the theme
     has changed, whatever the frame rate of a headless browser */
  await page.evaluate(() => document.querySelector('input[name="st-theme"]').closest('.segmented').style.setProperty('--duration-base', '3s'));
  const from = await pillAt(page);
  await watchFade(page);
  await page.locator('input[name="st-theme"][value="dark"]').check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.waitForTimeout(400);
  const mid = await pillAt(page);
  const to = await page.evaluate(() => {
    const seg = document.querySelector('input[name="st-theme"]').closest('.segmented');
    seg.getAnimations({ subtree: true }).forEach((a) => a.finish());
    return new DOMMatrixReadOnly(getComputedStyle(seg, '::before').transform).m41;
  });
  expect(to).toBeGreaterThan(from);
  /* still between the two options: the theme change did not end the slide */
  expect(mid, 'the pill is still sliding').toBeGreaterThan(from);
  expect(mid, 'the pill is still sliding').toBeLessThan(to);
  const supported = await page.evaluate(() => typeof document.startViewTransition === 'function');
  if (supported) expect(await faded(page), 'the page cross-fades').toBe(true);
  /* and it all ends settled in the dark theme */
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme-changing', /.*/);
  expect(await page.evaluate(() => WebziconTheme.current())).toBe('dark');
});

test('a theme set by code applies at once, without a fade', async ({ page }) => {
  const state = await page.evaluate(() => {
    const ret = WebziconTheme.set('dark');
    return {
      attr: document.documentElement.getAttribute('data-theme'),
      fading: document.documentElement.hasAttribute('data-theme-changing'),
      promise: ret instanceof Promise,
    };
  });
  expect(state).toEqual({ attr: 'dark', fading: false, promise: true });
});

test('transition: true fades from code, and the promise resolves once the theme is applied', async ({ page }) => {
  test.skip(!(await page.evaluate(() => typeof document.startViewTransition === 'function')), 'no view transitions in this browser');
  const state = await page.evaluate(async () => {
    const p = WebziconTheme.set('dark', { transition: true });
    const during = {
      attr: document.documentElement.getAttribute('data-theme'),
      current: WebziconTheme.current(),
      fading: document.documentElement.hasAttribute('data-theme-changing'),
    };
    await p;
    return { during, after: document.documentElement.getAttribute('data-theme') };
  });
  /* until the old page is captured, the old theme is still on screen, but
     current() already answers with the one on its way in */
  expect(state.during).toEqual({ attr: 'light', current: 'dark', fading: true });
  expect(state.after).toBe('dark');
});

test('a slide that is under way when the theme changes keeps going', async ({ page }) => {
  /* start the Motion pill moving, then change the theme in the same moment */
  const xs = await page.evaluate(async () => {
    const seg = document.querySelector('input[name="st-motion"]').closest('.segmented');
    const x = () => new DOMMatrixReadOnly(getComputedStyle(seg, '::before').transform).m41;
    const start = x();
    document.querySelector('input[name="st-motion"][value="reduced"]').checked = true;
    document.getAnimations();
    WebziconTheme.set('dark');
    const mid = x();
    const running = seg.getAnimations({ subtree: true }).length;
    return { start, mid, running };
  });
  expect(xs.running, 'the slide was restarted after the style refresh').toBeGreaterThan(0);
  expect(xs.mid).toBeLessThan(xs.start + 8);
});

for (const [label, setup] of [
  ['the system setting', (page) => page.emulateMedia({ reducedMotion: 'reduce' })],
  ['the in-app motion choice', (page) => page.locator('input[name="st-motion"][value="reduced"]').check()],
]) {
  test(`with reduced motion from ${label}, picking a theme switches at once`, async ({ page }) => {
    await setup(page);
    await watchFade(page);
    await page.locator('input[name="st-theme"][value="dark"]').check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await faded(page)).toBe(false);
  });
}

test('the docs header switch cross-fades too', async ({ page }) => {
  test.skip(!(await page.evaluate(() => typeof document.startViewTransition === 'function')), 'no view transitions in this browser');
  await page.goto('/docs/index.html?page=themes');
  await watchFade(page);
  await page.locator('.doc-header [data-theme-switch] input[value="dark"]').check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await faded(page)).toBe(true);
});
