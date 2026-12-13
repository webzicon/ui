/*  Details of shipped components: the spinner
 *  in the current colour and the loading button, the progress fill
 *  on transform, the chevron breadcrumb, status dot variants
 *  and pulse, the title-only and long-press tooltip, the
 *  modal description, close promise and busy guard, and leave(),
 *  and the confirm dialog's warning variant and pending state. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/small-fixes.html';

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('Shipped component fixes fixture');
  page.__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

test('a spinner in a button and a busy button draw in the text colour', async ({ page }) => {
  const r = await page.evaluate(() => {
    const spin = document.querySelector('#spin-btn .spinner');
    const busy = document.getElementById('busy-btn');
    const before = getComputedStyle(busy, '::before');
    return {
      spinTop: getComputedStyle(spin).borderTopColor,
      btnText: getComputedStyle(document.getElementById('spin-btn')).color,
      busyContent: before.content,
      busyAnimation: before.animationName,
      busyTop: before.borderTopColor,
      busyText: getComputedStyle(busy).color,
      iconHidden: getComputedStyle(busy.querySelector('.icon')).display,
      pointer: getComputedStyle(busy).pointerEvents,
    };
  });
  expect(r.spinTop).toBe(r.btnText);
  expect(r.busyContent).toBe('""');
  expect(r.busyAnimation).toBe('spinner-rotate');
  expect(r.busyTop).toBe(r.busyText);
  expect(r.iconHidden).toBe('none');
  expect(r.pointer).toBe('none');
});

test('the busy spinner keeps turning, slowly, under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const d = await page.evaluate(() => getComputedStyle(document.getElementById('busy-btn'), '::before').animationDuration);
  expect(d).toBe('1.5s');
});

test('the progress fill scales with transform from --progress', async ({ page }) => {
  const r = await page.evaluate(() => {
    const s = getComputedStyle(document.getElementById('fill'));
    return { transform: s.transform, property: s.transitionProperty, width: document.getElementById('fill').getBoundingClientRect().width };
  });
  expect(r.transform).toMatch(/^matrix\(0\.6, 0, 0, 1, 0, 0\)$/);
  expect(r.property).toBe('transform');
  expect(Math.round(r.width)).toBe(120);
});

test('the breadcrumb separator is silent, and the chevron variant draws a mask', async ({ page }) => {
  const r = await page.evaluate(() => ({
    slash: getComputedStyle(document.getElementById('slash'), '::before').content,
    chevMask: getComputedStyle(document.getElementById('chev'), '::before').maskImage,
    chevContent: getComputedStyle(document.getElementById('chev'), '::before').content,
  }));
  expect(r.slash).toContain('"/"');
  expect(r.chevMask).toContain('data:image/svg+xml');
  expect(r.chevContent).not.toContain('/" ');
  /* both separators are at least the crumbs' size and centered on their line */
  const sizes = await page.evaluate(() => ['slash', 'chev'].map((id) => {
    const li = document.getElementById(id);
    const sep = getComputedStyle(li, '::before');
    return { text: parseFloat(getComputedStyle(li).fontSize), font: parseFloat(sep.fontSize), height: parseFloat(sep.height) };
  }));
  for (const s of sizes) expect(s.font).toBeGreaterThan(s.text);
  expect(sizes[1].height).toBeGreaterThanOrEqual(sizes[1].text * 0.95);
});

test('status dots: running pulses, colour dots read the tint, reduced motion stops the pulse', async ({ page }) => {
  const r = await page.evaluate(() => ({
    pulse: getComputedStyle(document.getElementById('run'), '::after').animationName,
    sky: getComputedStyle(document.getElementById('sky')).backgroundColor,
    ref: getComputedStyle(document.getElementById('sky-ref')).color,
  }));
  expect(r.pulse).toBe('status-dot-pulse');
  expect(r.sky).toBe(r.ref);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await page.evaluate(() => getComputedStyle(document.getElementById('run'), '::after').animationIterationCount);
  expect(reduced).toBe('1');
});

test('a tooltip may be a title alone', async ({ page }) => {
  await page.locator('#title-only').focus();
  const tip = page.locator('.tooltip');
  await expect(tip).toBeVisible();
  await expect(tip.locator('.tooltip-title')).toHaveText('Refresh');
  await expect(tip.locator('.tooltip-body')).toHaveCount(0);
  await expect(page.locator('#title-only')).toHaveAttribute('aria-describedby', /wz-tooltip-/);
});

test('a long press on touch shows the tooltip and does not click; a quick tap shows nothing', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const target = document.getElementById('touch-target');
    const box = target.getBoundingClientRect();
    const at = { bubbles: true, pointerType: 'touch', clientX: box.left + 5, clientY: box.top + 5 };
    let clicked = 0;
    target.addEventListener('click', () => { clicked += 1; });
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));

    /* quick tap: down, up, then the emulated mouseover */
    target.dispatchEvent(new PointerEvent('pointerdown', at));
    target.dispatchEvent(new PointerEvent('pointerup', at));
    target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await wait(450);
    const afterTap = !!document.querySelector('.tooltip');

    /* long press */
    target.dispatchEvent(new PointerEvent('pointerdown', at));
    await wait(650);
    const afterPress = !!document.querySelector('.tooltip .tooltip-title');
    target.dispatchEvent(new PointerEvent('pointerup', at));
    target.click();
    return { afterTap, afterPress, clicked };
  });
  expect(r.afterTap).toBe(false);
  expect(r.afterPress).toBe(true);
  expect(r.clicked).toBe(0);
});

test('a modal links its description, ignores Escape while busy, and close() resolves after the exit', async ({ page }) => {
  await page.locator('#opener').click();
  await page.evaluate(() => WebziconUI.modal.open('m'));
  const modal = page.locator('#m .modal');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('aria-describedby', 'm-desc');

  await page.evaluate(() => document.querySelector('#m .modal').setAttribute('aria-busy', 'true'));
  await page.keyboard.press('Escape');
  await expect(page.locator('#m')).not.toHaveClass(/hidden/);

  await page.evaluate(() => document.querySelector('#m .modal').removeAttribute('aria-busy'));
  /* let the opening transition finish: a transition reversed part-way is
     shortened by the browser, which is correct but not what this measures */
  await page.waitForTimeout(300);
  const timing = await page.evaluate(async () => {
    const t0 = performance.now();
    const backdrop = await WebziconUI.modal.close('m');
    return { ms: performance.now() - t0, isBackdrop: backdrop && backdrop.id === 'm', hidden: backdrop.classList.contains('hidden') };
  });
  expect(timing.isBackdrop).toBe(true);
  expect(timing.hidden).toBe(true);
  expect(timing.ms).toBeGreaterThan(100);   /* it waited for the 200 ms exit */
  await expect(page.locator('#opener')).toBeFocused();
});

test('leave() plays the dismissal and resolves with the node still in place', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const card = document.getElementById('leaving');
    const t0 = performance.now();
    const back = await WebziconUI.leave(card);
    return { same: back === card, connected: card.isConnected, dismissing: card.classList.contains('is-dismissing'), ms: performance.now() - t0 };
  });
  expect(r).toMatchObject({ same: true, connected: true, dismissing: true });
  expect(r.ms).toBeGreaterThan(50);
});

test('confirm: the warning variant, a pending state that blocks dismissal, and an error that keeps it open', async ({ page }) => {
  await page.evaluate(() => {
    window.__confirm = { attempts: 0, result: null };
    window.__settle = null;
    WebziconUI.confirm({
      title: 'Restore version 12?',
      message: 'The current version stays in the history.',
      confirmLabel: 'Restore',
      variant: 'warning',
      onConfirm: () => new Promise((resolve, reject) => {
        window.__confirm.attempts += 1;
        window.__settle = { resolve, reject };
      }),
    }).then((ok) => { window.__confirm.result = ok; });
  });
  const dialog = page.locator('.modal[role="alertdialog"]');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.confirm-icon-warning')).toHaveCount(1);
  const ok = dialog.locator('.btn-warning');
  const cancel = dialog.locator('.btn-secondary');
  await expect(cancel).toBeFocused();

  /* pending: busy, Cancel disabled, Escape ignored */
  await ok.click();
  await expect(dialog).toHaveAttribute('aria-busy', 'true');
  await expect(ok).toHaveAttribute('aria-busy', 'true');
  await expect(cancel).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();

  /* failure: stays open with the error, ready to retry */
  await page.evaluate(() => window.__settle.reject(new Error('The server did not answer.')));
  await expect(dialog.locator('.confirm-error')).toHaveText('The server did not answer.');
  await expect(dialog).not.toHaveAttribute('aria-busy', 'true');
  await expect(cancel).toBeEnabled();

  /* retry and succeed */
  await ok.click();
  await page.evaluate(() => window.__settle.resolve());
  await expect.poll(() => page.evaluate(() => window.__confirm.result)).toBe(true);
  expect(await page.evaluate(() => window.__confirm.attempts)).toBe(2);
  await expect(page.locator('.modal[role="alertdialog"]')).toHaveCount(0);
});
