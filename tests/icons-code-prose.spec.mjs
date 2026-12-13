/*  The icon catalogue and picker, the
 *  code viewer's line numbers, wrapping and new languages, and the
 *  prose additions. */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const FIXTURE = '/tests/fixtures/icons-code-prose.html';
const catalogue = JSON.parse(readFileSync(new URL('../webzicon-icons.json', import.meta.url), 'utf8'));
const iconsCss = readFileSync(new URL('../webzicon-icons.css', import.meta.url), 'utf8');

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('Icon picker, code viewer and prose fixture');
  page.__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

test('the catalogue lists exactly the stylesheet\'s icons, with labels and keywords', async () => {
  const fromCss = [...iconsCss.matchAll(/^\.icon-([a-z0-9-]+) \{ --icon-image:/gm)].map((m) => m[1]);
  const fromJson = catalogue.groups.flatMap((g) => g.icons.map((i) => i.name));
  expect(fromJson).toEqual(fromCss);
  expect(catalogue.count).toBe(fromCss.length);
  const build = catalogue.groups.flatMap((g) => g.icons).find((i) => i.name === 'build');
  expect(build.label).toBeTruthy();
  expect(build.keywords).toContain('hammer');   /* the artwork's own name */
});

test('the icon picker filters by name and keywords, and says when nothing matches', async ({ page }) => {
  const search = page.locator('#picker .icon-picker-search');
  await search.fill('hammer');
  await expect(page.locator('#picker .icon-picker-option:visible')).toHaveCount(1);
  await search.fill('cloud');
  await expect(page.locator('#picker .icon-picker-option:visible')).toHaveCount(1);
  await search.fill('nothing like this');
  await expect(page.locator('#picker .icon-picker-option:visible')).toHaveCount(0);
  await expect(page.locator('#picker .icon-picker-empty')).toBeVisible();
  await search.fill('');
  await expect(page.locator('#picker .icon-picker-option:visible')).toHaveCount(8);
});

test('down and up move by a row in the icon grid', async ({ page }) => {
  await page.locator('#picker input[value="database"]').focus();
  const start = await page.evaluate(() => { const o = document.querySelector('#picker input:checked').closest('label'); return { top: o.offsetTop, left: o.offsetLeft }; });
  await page.keyboard.press('ArrowDown');
  /* the new choice is directly below: the same column, the next row */
  const below = await page.evaluate(() => { const o = document.querySelector('#picker input:checked').closest('label'); return { top: o.offsetTop, left: o.offsetLeft, focused: document.activeElement === o.querySelector('input') }; });
  expect(below.left).toBe(start.left);
  expect(below.top).toBeGreaterThan(start.top);
  expect(below.focused).toBe(true);
  await page.keyboard.press('ArrowUp');
  expect(await page.evaluate(() => document.querySelector('#picker input:checked').value)).toBe('database');
});

test('iconPicker.render builds options from catalogue entries', async ({ page }) => {
  const entries = catalogue.groups[0].icons.slice(0, 5);
  const r = await page.evaluate((icons) => {
    const host = document.getElementById('rendered');
    WebziconUI.iconPicker.render(host, icons, { name: 'rendered-icon', value: icons[2].name });
    const radios = host.querySelectorAll('input[type="radio"]');
    return { count: radios.length, checked: host.querySelector('input:checked').value, label: host.querySelector('.sr-only').textContent };
  }, entries);
  expect(r).toEqual({ count: 5, checked: entries[2].name, label: entries[0].label });
});

test('line numbers sit beside each line, and the copy button leaves them out', async ({ page }) => {
  const numbers = page.locator('#lines .code-num');
  await expect(numbers).toHaveText(['1', '2', '3', '4']);
  await expect(numbers.first()).toHaveAttribute('aria-hidden', 'true');
  await page.evaluate(() => {
    window.__copied = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } } });
  });
  await page.locator('#lines-frame .code-block-header button').click();
  await expect.poll(() => page.evaluate(() => window.__copied)).toBe('name: build\non: push\njobs:\n  test: true');
  /* a wrapping block keeps its numbers now, and its lines wrap */
  await expect(page.locator('#wrapping .code-num')).toHaveText(['1', '2']);
  await expect(page.locator('#wrapping .code-line').first()).toHaveCSS('white-space', 'pre-wrap');
});

test('the five new languages highlight their key constructs', async ({ page }) => {
  const r = await page.evaluate(() => {
    const cls = (code, lang, text) => (WebziconUI.codeBlock.tokens(code, lang).find((t) => t.text === text) || {}).className;
    return {
      yamlKey: cls('name: build\n  runs-on: ubuntu', 'yaml', 'runs-on'),
      yamlBool: cls('enabled: true', 'yaml', 'true'),
      mdHeading: cls('# Release notes\ntext', 'markdown', '# Release notes'),
      mdTask: cls('- [x] done', 'markdown', '[x]'),
      dockerFrom: cls('FROM node:24 AS build', 'dockerfile', 'FROM'),
      dockerFlag: cls('COPY --from=build /app .', 'dockerfile', '--from=build'),
      scssVar: cls('$gap: 1rem;', 'scss', '$gap'),
      scssLine: cls('// note\n.a {}', 'scss', '// note'),
      jsxTag: cls('return <div className="x">{a}</div>;', 'jsx', '<div'),
      jsxAttr: cls('return <div className="x">{a}</div>;', 'jsx', 'className'),
    };
  });
  expect(r).toEqual({
    yamlKey: 'hl-attr', yamlBool: 'hl-keyword', mdHeading: 'hl-keyword', mdTask: 'hl-attr',
    dockerFrom: 'hl-keyword', dockerFlag: 'hl-attr', scssVar: 'hl-variable', scssLine: 'hl-comment',
    jsxTag: 'hl-tag', jsxAttr: 'hl-attr',
  });
});

test('prose: task lists, h5 and h6, full width, small size and bordered tables', async ({ page }) => {
  const r = await page.evaluate(() => {
    const cs = (id) => getComputedStyle(document.getElementById(id));
    return {
      task: cs('task').listStyleType,
      plain: cs('plain').listStyleType,
      h5: cs('h5').fontWeight,
      h6size: cs('h6').fontSize,
      body: cs('body-p').fontSize,
      capped: cs('prose').maxWidth,
      full: cs('prose-variants').maxWidth,
      small: cs('prose-variants').fontSize,
      cell: cs('cell').borderLeftWidth,
    };
  });
  expect(r.task).toBe('none');
  expect(r.plain).not.toBe('none');
  expect(Number(r.h5)).toBeGreaterThanOrEqual(600);
  expect(parseFloat(r.h6size)).toBeLessThan(parseFloat(r.body));
  expect(r.capped).not.toBe('none');
  expect(r.full).toBe('none');
  expect(r.small).toBe('14px');
  expect(r.cell).toBe('1px');
});
