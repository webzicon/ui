/*  Tab panel transition. A tab switch moves the content with the indicator:
 *  the old panel fades out as it moves a short way off, the new one fades in
 *  from the other side, and both are settled by the time the indicator is.
 *  Runs on the Settings template, whose panels carry their own inline style,
 *  so the test also proves that style comes back untouched.
 */
import { test, expect } from '@playwright/test';

const panels = (page) => page.evaluate(() =>
  ['st-profile', 'st-notifications', 'st-appearance', 'st-security'].map((id) => {
    const el = document.getElementById(id);
    return {
      id,
      hidden: el.classList.contains('hidden'),
      style: el.getAttribute('style'),
      opacity: Number(getComputedStyle(el).opacity),
      x: new DOMMatrixReadOnly(getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform).m41,
      animations: el.getAnimations().length,
    };
  }));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/templates/settings.html');
  await page.locator('[role="tablist"][data-wz-ready]').waitFor();
});

test('moving right, the old panel leaves to the left and the new one comes in from the right', async ({ page }) => {
  const original = await page.locator('#st-profile').getAttribute('style');
  /* pause every animation the moment it starts, to read its first frame */
  const mid = await page.evaluate(() => {
    document.querySelector('[data-tab-target="st-notifications"]').click();
    const out = document.getElementById('st-profile').getAnimations()[0];
    const into = document.getElementById('st-notifications').getAnimations()[0];
    out.pause(); into.pause();
    out.currentTime = out.effect.getComputedTiming().duration / 2;
    into.currentTime = 0;
    const x = (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;
    return {
      outX: x(document.getElementById('st-profile')),
      inX: x(document.getElementById('st-notifications')),
      inOpacity: Number(getComputedStyle(document.getElementById('st-notifications')).opacity),
      outShown: !document.getElementById('st-profile').classList.contains('hidden'),
      outPosition: getComputedStyle(document.getElementById('st-profile')).position,
      outHiddenFromAT: document.getElementById('st-profile').getAttribute('aria-hidden'),
    };
  });
  expect(mid.outShown, 'the old panel stays on screen while it fades').toBe(true);
  expect(mid.outPosition, 'lifted out of the layout').toBe('absolute');
  expect(mid.outHiddenFromAT).toBe('true');
  expect(mid.outX).toBeLessThan(0);
  expect(mid.inX).toBeGreaterThan(0);
  expect(mid.inOpacity).toBe(0);

  /* let it finish: only the new panel shows and the old one is as it was */
  await page.evaluate(() => document.getAnimations().forEach((a) => a.play()));
  await expect.poll(async () => (await panels(page)).every((p) => p.animations === 0)).toBe(true);
  const after = await panels(page);
  expect(after.filter((p) => !p.hidden).map((p) => p.id)).toEqual(['st-notifications']);
  /* the same declarations, as the style API writes them back */
  expect(after[0].style.replace(/\s/g, '')).toBe(original.replace(/\s/g, ''));
  await expect(page.locator('#st-profile')).not.toHaveAttribute('aria-hidden', /.*/);
});

test('moving left reverses the direction', async ({ page }) => {
  await page.locator('[data-tab-target="st-security"]').click();
  await expect.poll(async () => (await panels(page)).every((p) => p.animations === 0)).toBe(true);
  const xs = await page.evaluate(() => {
    document.querySelector('[data-tab-target="st-appearance"]').click();
    const x = (el) => { const a = el.getAnimations()[0]; a.pause(); a.currentTime = 50; return new DOMMatrixReadOnly(getComputedStyle(el).transform).m41; };
    return { outX: x(document.getElementById('st-security')), inX: x(document.getElementById('st-appearance')) };
  });
  expect(xs.outX).toBeGreaterThan(0);
  expect(xs.inX).toBeLessThan(0);
});

test('a quick second click settles the first switch, and one panel ends up shown', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('[data-tab-target="st-notifications"]').click();
    document.querySelector('[data-tab-target="st-appearance"]').click();
    document.querySelector('[data-tab-target="st-security"]').click();
  });
  await expect.poll(async () => (await panels(page)).every((p) => p.animations === 0)).toBe(true);
  const after = await panels(page);
  expect(after.filter((p) => !p.hidden).map((p) => p.id)).toEqual(['st-security']);
  expect(after.every((p) => p.opacity === 1)).toBe(true);
});

test('the slide never makes the page scroll sideways', async ({ page }) => {
  const widest = await page.evaluate(async () => {
    let max = 0;
    const tabs = ['st-notifications', 'st-appearance', 'st-security', 'st-profile'];
    for (const id of tabs) {
      document.querySelector(`[data-tab-target="${id}"]`).click();
      const start = performance.now();
      while (performance.now() - start < 300) {
        const shell = document.querySelector('.shell-workspace') || document.documentElement;
        max = Math.max(max, document.documentElement.scrollWidth - innerWidth, shell.scrollWidth - shell.clientWidth);
        await new Promise(requestAnimationFrame);
      }
    }
    return max;
  });
  expect(widest).toBeLessThanOrEqual(0);
});

for (const [label, setup] of [
  ['the system setting', (page) => page.emulateMedia({ reducedMotion: 'reduce' })],
  ['the in-app motion choice', (page) => page.evaluate(() => document.documentElement.setAttribute('data-motion', 'reduced'))],
  ['data-tab-transition="none"', (page) => page.evaluate(() => document.querySelector('[role="tablist"]').setAttribute('data-tab-transition', 'none'))],
]) {
  test(`with ${label} the switch is instant`, async ({ page }) => {
    await setup(page);
    const state = await page.evaluate(() => {
      document.querySelector('[data-tab-target="st-notifications"]').click();
      return {
        running: document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.id && a.effect.target.id.startsWith('st-')).length,
        oldHidden: document.getElementById('st-profile').classList.contains('hidden'),
      };
    });
    expect(state.running).toBe(0);
    expect(state.oldHidden).toBe(true);
  });
}

test('"fade" cross-fades without moving', async ({ page }) => {
  const x = await page.evaluate(() => {
    document.querySelector('[role="tablist"]').setAttribute('data-tab-transition', 'fade');
    document.querySelector('[data-tab-target="st-notifications"]').click();
    const el = document.getElementById('st-notifications');
    const a = el.getAnimations()[0];
    a.pause(); a.currentTime = 0;
    return { x: new DOMMatrixReadOnly(getComputedStyle(el).transform).m41, opacity: Number(getComputedStyle(el).opacity) };
  });
  expect(x.x).toBe(0);
  expect(x.opacity).toBe(0);
});
