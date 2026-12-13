/*  Framework contract. A
 *  framework that owns the DOM (React, Blazor) sets component state itself,
 *  so the library must adopt markup the framework rendered, follow state the
 *  framework changed, and offer pure functions where it would otherwise
 *  rewrite nodes the framework owns. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/framework-contract.html';

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('Framework contract fixture');
  page.__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

test('a resizable drawer adopts the splitter the framework rendered instead of adding one', async ({ page }) => {
  const shell = await page.evaluate(() => {
    const sp = document.getElementById('own-splitter');
    return {
      splitters: document.querySelectorAll('#shell > .shell-splitter').length,
      role: sp.getAttribute('role'),
      controls: sp.getAttribute('aria-controls'),
      max: sp.getAttribute('aria-valuemax'),
      tabIndex: sp.tabIndex,
    };
  });
  expect(shell).toEqual({ splitters: 1, role: 'separator', controls: 'drawer', max: '320', tabIndex: 0 });
  const splitter = page.locator('#own-splitter');
  await splitter.focus();
  const before = Number(await splitter.getAttribute('aria-valuenow'));
  await page.keyboard.press('ArrowRight');
  expect(Number(await splitter.getAttribute('aria-valuenow'))).toBe(before + 16);
});

test('the theme switch takes a fourth option, and its pill fits and follows it', async ({ page }) => {
  await page.locator('#theme4 .theme-switch-option').nth(3).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'high-contrast');
  const geometry = await page.evaluate(() => {
    const group = document.getElementById('theme4');
    const pill = getComputedStyle(group, '::before');
    const last = group.children[3].getBoundingClientRect();
    return {
      count: getComputedStyle(group).getPropertyValue('--segmented-count').trim(),
      index: getComputedStyle(group).getPropertyValue('--segmented-index').trim(),
      pillWidth: parseFloat(pill.width),
      optionWidth: last.width,
    };
  });
  expect(geometry.count).toBe('4');
  expect(geometry.index).toBe('3');
  expect(Math.abs(geometry.pillWidth - geometry.optionWidth)).toBeLessThan(2);
  await page.evaluate(() => WebziconTheme.set('system'));
});

test('a segmented control is a native radio group whose pill follows a value the app sets', async ({ page }) => {
  const seg = page.locator('#seg');
  await expect(seg.locator('input:checked')).toHaveValue('glyph');
  /* keyboard: the browser's own radio-group arrows */
  await seg.locator('input').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(seg.locator('input:checked')).toHaveValue('emoji');
  /* the app sets the value directly, as a framework re-render would */
  await page.evaluate(() => { document.querySelector('#seg input[value="glyph"]').checked = true; });
  await expect.poll(() => seg.evaluate((g) => getComputedStyle(g).getPropertyValue('--segmented-index').trim())).toBe('');
  await page.evaluate(() => { document.querySelector('#seg input[value="emoji"]').checked = true; });
  await expect.poll(() => seg.evaluate((g) => getComputedStyle(g).getPropertyValue('--segmented-index').trim())).toBe('1');
  await expect.poll(() => seg.evaluate((g) => getComputedStyle(g).getPropertyValue('--segmented-count').trim())).toBe('2');
});

for (const [id, attr] of [['tabs', 'aria-selected'], ['segbtn', 'aria-pressed']]) {
  test(`the ${id} indicator follows a selection the framework sets itself`, async ({ page }) => {
    const second = page.locator(`#${id} > :nth-child(2)`);
    const x = () => page.locator(`#${id}`).evaluate((n) => Number(n.style.getPropertyValue('--indicator-x')));
    const w = () => page.locator(`#${id}`).evaluate((n) => Number(n.style.getPropertyValue('--indicator-w')));
    /* the first item's own offset: a button group keeps a 3px focus-ring gutter */
    const start = await page.locator(`#${id} > :first-child`).evaluate((n) => n.offsetLeft);
    await expect.poll(x).toBe(start);
    /* the framework moves the selection; nothing calls the library */
    await page.evaluate(([sel, a]) => {
      const items = document.querySelectorAll(`${sel} > *`);
      items[0].setAttribute(a, 'false');
      items[1].setAttribute(a, 'true');
    }, [`#${id}`, attr]);
    const target = await second.evaluate((n) => ({ x: n.offsetLeft, w: n.offsetWidth }));
    await expect.poll(x).toBe(target.x);
    await expect.poll(w).toBe(target.w);
  });

  test(`the ${id} bare .active class no longer moves the selection`, async ({ page }) => {
    /* the alias was removed at 1.0: the state is the ARIA attribute alone */
    await page.evaluate((sel) => {
      const items = document.querySelectorAll(`${sel} > *`);
      items[0].classList.remove('active');
      items[1].classList.add('active');
    }, `#${id}`);
    await expect(page.locator(`#${id} > :nth-child(1)`)).toHaveAttribute(attr, 'true');
    await expect(page.locator(`#${id} > :nth-child(2)`)).toHaveAttribute(attr, 'false');
  });
}

test('refresh(root) re-measures components after a change the script cannot see', async ({ page }) => {
  const result = await page.evaluate(() => {
    const nav = document.getElementById('tabs');
    const first = nav.children[0];
    /* change the active tab's width without touching a watched attribute */
    first.textContent = 'Overview, now with a much longer label';
    const before = Number(nav.style.getPropertyValue('--indicator-w'));
    const returned = WebziconUI.refresh(document.body);
    return { before, after: Number(nav.style.getPropertyValue('--indicator-w')), width: first.offsetWidth, same: returned === document.body };
  });
  expect(result.same).toBe(true);
  expect(result.after).toBe(result.width);
  expect(result.after).toBeGreaterThan(result.before);
});

test('codeBlock.tokens returns highlighting tokens without touching the DOM', async ({ page }) => {
  const result = await page.evaluate(() => ({
    sql: WebziconUI.codeBlock.tokens("SELECT [Name] FROM dbo.Customer -- all", 'sql'),
    unknown: WebziconUI.codeBlock.tokens('x', 'no-such-language'),
  }));
  expect(result.unknown).toBeNull();
  expect(result.sql.map((t) => t.text).join('')).toBe("SELECT [Name] FROM dbo.Customer -- all");
  expect(result.sql.find((t) => t.text === 'SELECT').className).toBe('hl-keyword');
  expect(result.sql.find((t) => t.text === '-- all').className).toBe('hl-comment');
});
