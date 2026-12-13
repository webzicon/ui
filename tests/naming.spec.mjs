/*  The library's naming decisions: the new names work, the old
 *  names were removed at 1.0 and do nothing, and the library's own pages,
 *  templates and showcase use only the new names. */

import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const FIXTURE = '/tests/fixtures/naming.html';

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('Naming fixture');
  page.__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

const bg = (page, sel) => page.locator(sel).evaluate((n) => getComputedStyle(n).backgroundColor);

test('status dot states are .dot-*, and the bare words do nothing', async ({ page }) => {
  expect(await bg(page, '#dot-new')).not.toBe('rgba(0, 0, 0, 0)');
  expect(await bg(page, '#dot-old')).toBe('rgba(0, 0, 0, 0)');
  const pulse = (sel) => page.locator(sel).evaluate((n) => getComputedStyle(n, '::after').animationName);
  expect(await pulse('#run-new')).toBe('status-dot-pulse');
  expect(await pulse('#run-old')).not.toBe('status-dot-pulse');
});

test('.text-softer applies the softer token, and .text-muted is gone', async ({ page }) => {
  const color = (sel) => page.locator(sel).evaluate((n) => getComputedStyle(n).color);
  expect(await color('#softer')).not.toBe(await color('#muted'));
});

test('data-wz-toggle and data-wz-dismiss work, and the old attributes do nothing', async ({ page }) => {
  await page.click('#toggle-new');
  await expect(page.locator('#toggle-new')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#toggle-old');
  await expect(page.locator('#toggle-old')).not.toHaveAttribute('aria-pressed', /.*/);
  await page.click('#alert-new .alert-dismiss');
  await expect(page.locator('#alert-new')).toHaveCount(0);
  await page.click('#alert-old .alert-dismiss');
  await expect(page.locator('#alert-old')).toHaveCount(1);
});

test('a renamed event fires under its new name only', async ({ page }) => {
  const seen = await page.evaluate(() => {
    const out = [];
    const btn = document.getElementById('toggle-new');
    document.addEventListener('webzicon:toggle-change', (e) => out.push('new:' + e.detail.pressed));
    document.addEventListener('webzicon:toggle', (e) => out.push('old:' + e.detail.pressed));
    btn.click();
    return out;
  });
  expect(seen).toEqual(['new:true']);
});

test('the current page is styled from aria-current, and the bare .active does nothing', async ({ page }) => {
  const current = await bg(page, '#page-aria');
  expect(await bg(page, '#page-old')).not.toBe(current);
  expect(await bg(page, '#page-old')).toBe(await bg(page, '#page-none'));
});

test('a dialog that closes fires only the bubbling close event', async ({ page }) => {
  const seen = await page.evaluate(async () => {
    const out = [];
    const backdrop = document.getElementById('dlg');
    document.addEventListener('webzicon:modal-close', () => out.push('new'));
    backdrop.addEventListener('wz-modal-closed', () => out.push('old'));
    WebziconUI.modal.open('dlg');
    await WebziconUI.modal.close('dlg');
    return out;
  });
  expect(seen).toEqual(['new']);
});

/* Renamed before 1.0: autocomplete's combo names,
   the per-component dismiss events, data-tree-persist, and the .is-* states. */
const RENAMED_1_0 = [
  [/\bdata-combo-|\bwebzicon:combo-|--combo-btn\b|(?<![\w-])combo-(clear|toggle)\b(?!able)/, 'an autocomplete name from before 1.0 (combo)'],
  [/webzicon:dismiss\b/, 'the shared webzicon:dismiss event'],
  [/\bdata-tree-remember\b/, 'data-tree-remember'],
  [/<ul class="open">|navbar-nav[^"']*(?<![\w-])open(?![\w-])|(?<![\w-])is-(invalid|modified|folded|foldable)(?![\w-])/, 'a state class from before 1.0'],
];

test('the library itself uses none of the names renamed before 1.0', () => {
  const problems = [];
  for (const f of ['webzicon-ui.js', 'src/components.css', 'theme.js', 'docs/src/api-notes.json', 'docs/src/keyboard.json', 'docs/src/token-notes.json']) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      for (const [re, what] of RENAMED_1_0) if (re.test(line)) problems.push(`${f}:${i + 1} uses ${what}`);
    });
  }
  expect(problems).toEqual([]);
});

test("the library's own pages use only the new names", () => {
  /* the names removed at 1.0 appear nowhere: not in markup, a code sample
     or prose */
  const files = [
    ...readdirSync('docs/src/pages').map((f) => `docs/src/pages/${f}`),
    /* the served templates and the copies offered for download */
    ...readdirSync('templates', { recursive: true }).filter((f) => f.endsWith('.html')).map((f) => `templates/${f.split(path.sep).join('/')}`),
    ...readdirSync('docs/src/templates').map((f) => `docs/src/templates/${f}`),
    'showcase.html', 'docs/src/shell.html', 'docs/src/landing.html',
  ];
  const STATE_COMPONENTS = 'tab-btn|pill-btn|sidebar-link|navbar-link|page-btn|toc-link|dropdown-item|command-palette-item|btn';
  const checks = [
    [new RegExp(`class="[^"]*\\b(${STATE_COMPONENTS})\\b[^"]*(?<![\\w-])(active|selected)(?![\\w-])`),'a bare .active or .selected state class'],
    [/class="[^"]*\bstatus-dot\b[^"]*(?<![\w-])(online|offline|error|warning|info|running|pulse)(?![\w-])/,'a bare status dot word'],
    [/\bdata-(toggle|dismiss)(?![\w-])/, 'data-toggle or data-dismiss'],
    [/class="[^"]*\btext-muted\b/, '.text-muted'],
    [/webzicon:(date|tags|files|rating|multiselect|toggle|day|sort|flip|selection|select-all|select)(?![\w-])/, 'an old event name'],
    [/\bwz-modal-closed\b/, 'the old wz-modal-closed event'],
    ...RENAMED_1_0,
  ];
  const problems = [];
  for (const f of files) {
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const [re, what] of checks) if (re.test(line)) problems.push(`${f}:${i + 1} uses ${what}`);
    });
  }
  expect(problems).toEqual([]);
});
