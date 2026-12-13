/*  Lifecycle contract: init is idempotent and root-inclusive, destroy
 *  undoes document-level behaviour and clears the markers, observe runs both
 *  from a MutationObserver. This is what a framework that owns the DOM
 *  (Blazor, HTMX, Turbo) relies on, so each promise has a test of its own. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/lifecycle.html';

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('Lifecycle fixture');
  page.__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

test('init(root) initializes the root element itself and is idempotent', async ({ page }) => {
  const counts = await page.evaluate(() => {
    const table = window.fx.add('tpl-table');
    /* the table IS the root: querySelectorAll alone would miss it */
    WebziconUI.init(table);
    const after1 = table.querySelectorAll('th button').length;
    const ready1 = table.hasAttribute('data-wz-ready');
    WebziconUI.init(table);
    WebziconUI.init(document.getElementById('stage'));
    const after2 = table.querySelectorAll('th button').length;
    return { after1, ready1, after2 };
  });
  expect(counts.ready1).toBe(true);
  expect(counts.after1).toBe(2);   /* one sort button per sortable header */
  expect(counts.after2).toBe(2);   /* re-running init did not wrap them again */
});

test('init returns the node and marks components that use their own guard', async ({ page }) => {
  const result = await page.evaluate(() => {
    const dd = window.fx.add('tpl-dropdown');
    const wrapper = document.createElement('div');
    wrapper.innerHTML = '<div class="btn-group" data-segmented><button class="btn" type="button" aria-pressed="true">A</button><button class="btn" type="button">B</button></div>';
    document.getElementById('stage').appendChild(wrapper);
    const returned = WebziconUI.init(document.getElementById('stage'));
    return {
      returnedIsStage: returned === document.getElementById('stage'),
      dropdownReady: dd.hasAttribute('data-wz-ready'),
      segmentedReady: wrapper.firstElementChild.hasAttribute('data-wz-ready'),
    };
  });
  expect(result).toEqual({ returnedIsStage: true, dropdownReady: true, segmentedReady: true });
});

test('destroy(root) removes document-level listeners and clears the markers', async ({ page }) => {
  await page.evaluate(() => { WebziconUI.init(window.fx.add('tpl-menu')); });
  /* the context menu listens on document for right-clicks on #target */
  await page.locator('#target').click({ button: 'right' });
  await expect(page.locator('#stage .menu-list')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#stage .menu-list')).toBeHidden();

  const cleared = await page.evaluate(() => {
    const menu = document.querySelector('#stage [data-menu]');
    WebziconUI.destroy(document.getElementById('stage'));
    return {
      ready: menu.hasAttribute('data-wz-ready'),
      anyReady: document.getElementById('stage').querySelectorAll('[data-wz-ready]').length,
    };
  });
  expect(cleared).toEqual({ ready: false, anyReady: 0 });

  /* after destroy the right-click must no longer reach the (still present) menu */
  await page.locator('#target').click({ button: 'right' });
  await page.waitForTimeout(150);
  await expect(page.locator('#stage .menu-list')).toBeHidden();
});

test('destroy is safe to call twice and on markup that was never initialized', async ({ page }) => {
  const ok = await page.evaluate(() => {
    const stage = document.getElementById('stage');
    window.fx.add('tpl-dropdown');
    WebziconUI.destroy(stage);
    WebziconUI.destroy(stage);
    WebziconUI.init(stage);
    WebziconUI.destroy(stage);
    WebziconUI.destroy(document.querySelector('#stage [data-dropdown]'));
    return true;
  });
  expect(ok).toBe(true);
});

test('observe(root) initializes added markup and destroys removed markup', async ({ page }) => {
  await page.evaluate(() => { WebziconUI.observe(document.getElementById('stage')); });

  /* added: a framework drops a context menu in; nothing else calls init */
  await page.evaluate(() => { window.fx.add('tpl-menu'); });
  await expect.poll(() => page.evaluate(() => document.querySelector('#stage [data-menu]').hasAttribute('data-wz-ready'))).toBe(true);
  await page.locator('#target').click({ button: 'right' });
  await expect(page.locator('#stage .menu-list')).toBeVisible();
  await page.keyboard.press('Escape');

  /* removed: the framework takes it out again; the document listener must go with it */
  await page.evaluate(() => { window.fx.clear(); });
  await page.waitForTimeout(100);
  await page.locator('#target').click({ button: 'right' });
  await page.waitForTimeout(150);
  const stray = await page.evaluate(() => document.querySelectorAll('.menu-list:not(.hidden)').length);
  expect(stray).toBe(0);

  /* re-rendered: a fresh table arrives and is sortable without any call */
  await page.evaluate(() => { window.fx.add('tpl-table'); });
  await expect(page.locator('#stage th button')).toHaveCount(2);

  /* unobserve: new markup is no longer picked up */
  await page.evaluate(() => { WebziconUI.unobserve(document.getElementById('stage')); window.fx.clear(); window.fx.add('tpl-table'); });
  await page.waitForTimeout(100);
  await expect(page.locator('#stage th button')).toHaveCount(0);
});

test('observe(root) also initializes markup that was already there when it started', async ({ page }) => {
  /* a framework renders first and starts observing afterwards */
  const ready = await page.evaluate(() => {
    const table = window.fx.add('tpl-table');
    const before = table.hasAttribute('data-wz-ready');
    WebziconUI.observe(document.getElementById('stage'));
    return { before, after: table.hasAttribute('data-wz-ready') };
  });
  expect(ready).toEqual({ before: false, after: true });
  await expect(page.locator('#stage th button')).toHaveCount(2);
});

test('observe stays cheap when a framework adds many plain nodes', async ({ page }) => {
  /* the cost is counted, not timed: a few queries per added node, never one
     per hook, and nodes inside another added node cost nothing extra */
  const counts = await page.evaluate(async () => {
    const stage = document.getElementById('stage');
    WebziconUI.observe(stage);
    let queries = 0;
    const qsa = Element.prototype.querySelectorAll;
    const qs = Element.prototype.querySelector;
    const matches = Element.prototype.matches;
    Element.prototype.querySelectorAll = function (s) { queries++; return qsa.call(this, s); };
    Element.prototype.querySelector = function (s) { queries++; return qs.call(this, s); };
    Element.prototype.matches = function (s) { queries++; return matches.call(this, s); };
    const table = document.createElement('table');
    const body = document.createElement('tbody');
    table.appendChild(body);
    stage.appendChild(table);
    for (let i = 0; i < 300; i++) {
      const tr = document.createElement('tr');
      for (const text of ['row', 'value']) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
      }
      body.appendChild(tr);
    }
    await new Promise((r) => setTimeout(r, 50));
    Element.prototype.querySelectorAll = qsa;
    Element.prototype.querySelector = qs;
    Element.prototype.matches = matches;
    return { queries, rows: body.children.length };
  });
  expect(counts.rows).toBe(300);
  expect(counts.queries).toBeLessThan(300 * 4);
});

test('observe is idempotent per root and returns the root', async ({ page }) => {
  const result = await page.evaluate(() => {
    const stage = document.getElementById('stage');
    const a = WebziconUI.observe(stage);
    const b = WebziconUI.observe(stage);
    const c = WebziconUI.unobserve(stage);
    return a === stage && b === stage && c === stage;
  });
  expect(result).toBe(true);
});
