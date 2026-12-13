/*  Tooltip: the rich-tooltip rules of the root UI defaults. Below the
 *  control and centred by default, flipping above and shifting sideways when
 *  it would be clipped, with the pointer still aimed at the control; a bold
 *  title line over the explanation; a short show delay on hover that is
 *  skipped when moving from one tooltip to the next; immediate on focus. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/tooltip.html';

/* Geometry of the open tooltip and its owner. */
const geometry = (page) => page.evaluate(() => {
  const t = document.querySelector('[role="tooltip"]');
  const o = document.querySelector('[aria-describedby^="wz-tooltip"]');
  const a = t.querySelector('.tooltip-arrow');
  const tr = t.getBoundingClientRect();
  const or = o.getBoundingClientRect();
  const ar = a.getBoundingClientRect();
  return {
    placement: t.getAttribute('data-placement'),
    below: tr.top >= or.bottom,
    above: tr.bottom <= or.top,
    centred: Math.abs((tr.left + tr.width / 2) - (or.left + or.width / 2)) < 1.5,
    arrowAimed: Math.abs((ar.left + ar.width / 2) - (or.left + or.width / 2)) < 2,
    inside: tr.left >= 0 && tr.right <= window.innerWidth && tr.top >= 0 && tr.bottom <= window.innerHeight,
  };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto(FIXTURE);
});

test('opens below the control, centred, with the pointer on the control, and shows a bold title', async ({ page }) => {
  await page.locator('#t-centre').focus();
  const tip = page.locator('[role="tooltip"]');
  await expect(tip).toBeVisible();
  const g = await geometry(page);
  expect(g).toMatchObject({ placement: 'bottom', below: true, centred: true, arrowAimed: true, inside: true });
  await expect(tip.locator('.tooltip-title')).toHaveText('Copy');
  await expect(tip.locator('.tooltip-body')).toHaveText('Copies the definition to the clipboard');
  const weight = await tip.locator('.tooltip-title').evaluate((e) => Number(getComputedStyle(e).fontWeight));
  expect(weight).toBeGreaterThanOrEqual(600);
});

test('flips above when there is no room below', async ({ page }) => {
  await page.locator('#t-bottom-edge').focus();
  await expect(page.locator('[role="tooltip"]')).toBeVisible();
  const g = await geometry(page);
  expect(g).toMatchObject({ placement: 'top', above: true, arrowAimed: true, inside: true });
});

test('shifts sideways at the edge of the window and keeps the pointer aimed at the control', async ({ page }) => {
  await page.locator('#t-right-edge').focus();
  await expect(page.locator('[role="tooltip"]')).toBeVisible();
  const g = await geometry(page);
  expect(g.inside, 'the bubble is clipped by the window').toBe(true);
  expect(g.centred, 'it should have shifted, not stayed centred').toBe(false);
  expect(g.arrowAimed, 'the pointer no longer points at the control').toBe(true);
});

test('data-tooltip-pos="top" prefers above', async ({ page }) => {
  await page.locator('#t-top').focus();
  await expect(page.locator('[role="tooltip"]')).toBeVisible();
  expect((await geometry(page)).placement).toBe('top');
});

test('hover waits a moment before showing; moving to the next tooltip shows it at once', async ({ page }) => {
  await page.mouse.move(5, 5);
  const box = await page.locator('#t-centre').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(120);
  await expect(page.locator('[role="tooltip"]'), 'shown with no delay').toHaveCount(0);
  await expect(page.locator('[role="tooltip"]')).toBeVisible({ timeout: 2000 });
  /* straight across to the neighbour: no second wait */
  const next = await page.locator('#t-next').boundingBox();
  await page.mouse.move(next.x + next.width / 2, next.y + next.height / 2);
  await page.waitForTimeout(80);
  await expect(page.locator('[role="tooltip"] .tooltip-body')).toHaveText('Downloads the definition as a .sql file');
  /* leaving the controls closes it */
  await page.mouse.move(5, 5);
  await expect(page.locator('[role="tooltip"]')).toHaveCount(0);
});

test('under reduced motion the tooltip appears without a transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(FIXTURE);
  await page.locator('#t-centre').focus();
  const duration = await page.locator('[role="tooltip"]').evaluate((t) => getComputedStyle(t).transitionDuration);
  /* the library's global reduced-motion rule clamps every transition to
     0.01ms, which is instant to a person; anything at or under 1ms passes */
  const seconds = duration.split(',').map((d) => parseFloat(d) * (d.trim().endsWith('ms') ? 0.001 : 1));
  expect(seconds.every((s) => s <= 0.001), `transition ${duration}`).toBe(true);
});

test('a control whose menu is open shows no tooltip, and opening the menu hides one', async ({ page }) => {
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 't-menu';
    b.type = 'button';
    b.textContent = 'Style';
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('data-tooltip-title', 'Button style');
    b.setAttribute('data-tooltip', 'How every button looks');
    document.body.appendChild(b);
  });
  const btn = page.locator('#t-menu');
  const tip = page.locator('[role="tooltip"]');
  await btn.focus();
  await expect(tip).toBeVisible();
  /* the menu opens: the bubble would cover it, so it goes */
  await btn.evaluate((b) => b.setAttribute('aria-expanded', 'true'));
  await expect(tip).toHaveCount(0);
  await expect(btn).not.toHaveAttribute('aria-describedby', /wz-tooltip/);
  /* while the menu is open, neither hover nor focus brings it back */
  await btn.hover();
  await page.waitForTimeout(500);
  await expect(tip).toHaveCount(0);
  await btn.blur();
  await btn.focus();
  await expect(tip).toHaveCount(0);
  /* closed again, it shows as usual */
  await btn.evaluate((b) => b.setAttribute('aria-expanded', 'false'));
  await btn.blur();
  await btn.focus();
  await expect(tip).toBeVisible();
});

test('pressing a control hides its tooltip until the pointer leaves, and a click never shows one', async ({ page }) => {
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 't-used';
    b.type = 'button';
    b.textContent = 'Copy';
    b.style.cssText = 'position:fixed; top:300px; left:300px;';
    b.setAttribute('data-tooltip-title', 'Copy code');
    b.setAttribute('data-tooltip', 'Puts this sample on the clipboard');
    document.body.appendChild(b);
  });
  const btn = page.locator('#t-used');
  const tip = page.locator('[role="tooltip"]');
  /* hover shows it */
  await btn.hover();
  await expect(tip).toBeVisible();
  /* the click hides it, and the focus the click gave does not bring it back */
  await btn.click();
  await expect(tip).toHaveCount(0);
  /* (WebKit does not focus a button on click; the others do) */
  await page.waitForTimeout(500);
  await expect(tip).toHaveCount(0);
  /* leaving and coming back shows it again */
  await page.mouse.move(10, 10);
  await btn.hover();
  await expect(tip).toBeVisible();
  /* a hover tooltip goes with the pointer even while the control has focus */
  await page.mouse.move(10, 10);
  await expect(tip).toHaveCount(0);
  /* a keyboard user still gets it on focus, and it stays while focused */
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(btn).toBeFocused();
  await expect(tip).toBeVisible();
});
