/*  The Guides (React and other frameworks, Blazor, Server-Rendered Pages,
 *  Browser Support, Content Security Policy, Troubleshooting and the rest)
 *  teach with code the reader copies, and none of it runs as a demo, so a
 *  renamed attribute or call would go stale there without failing anything.
 *  This reads every name the guides mention in code (a WebziconUI call, a
 *  data- attribute, a custom property) and checks that the library still has
 *  it.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../docs/src/manifest.json', import.meta.url), 'utf8'));
const guides = manifest.groups.find((g) => g.title === 'Guides').pages.map((p) => p.slug);
const library = ['webzicon-ui.js', 'theme.js', 'webzicon-ui.css']
  .map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');

/* the code a guide shows: <pre> samples and inline <code>, entities decoded */
function codeOf(slug) {
  const html = readFileSync(new URL(`../docs/src/pages/${slug}.html`, import.meta.url), 'utf8');
  return [...html.matchAll(/<(pre|code)\b[^>]*>([\s\S]*?)<\/\1>/g)]
    .map((m) => m[2].replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'))
    .join('\n');
}

test('every attribute and custom property the guides name exists in the library', () => {
  const missing = [];
  for (const slug of guides) {
    const code = codeOf(slug);
    for (const [name] of code.matchAll(/\bdata-[a-z][a-z-]*[a-z]/g)) {
      if (!library.includes(name)) missing.push(`${slug}: ${name}`);
    }
    for (const [name] of code.matchAll(/--[a-z][a-z0-9-]*[a-z0-9]/g)) {
      if (!library.includes(name)) missing.push(`${slug}: ${name}`);
    }
  }
  expect([...new Set(missing)], 'names the library no longer has').toEqual([]);
});

test('every WebziconUI call the guides show exists in the script', async ({ page }) => {
  await page.goto('/docs/index.html?page=react');
  await page.locator('body[data-page="react"]').waitFor();
  const calls = new Set();
  for (const slug of guides) {
    for (const [, path] of codeOf(slug).matchAll(/WebziconUI\.([A-Za-z]+(?:\.[A-Za-z]+)?)/g)) calls.add(path);
  }
  expect(calls.size).toBeGreaterThan(8);
  const missing = await page.evaluate((paths) => paths.filter((p) => {
    let at = window.WebziconUI;
    for (const part of p.split('.')) {
      if (at == null || !(part in Object(at))) return true;
      at = at[part];
    }
    return false;
  }), [...calls]);
  expect(missing, 'WebziconUI calls the script does not have').toEqual([]);
});

test('the guides are written without em dashes', () => {
  for (const slug of guides) {
    const html = readFileSync(new URL(`../docs/src/pages/${slug}.html`, import.meta.url), 'utf8');
    expect(html.includes('—'), slug).toBe(false);
  }
});

test('the API and Events Index groups the names and filters both tables', async ({ page }) => {
  await page.goto('/docs/index.html?page=api-index');
  await page.locator('body[data-page="api-index"]').waitFor();
  const groups = page.locator('#api-index-names .doc-api-group');
  expect(await groups.count()).toBeGreaterThan(5);
  const all = await page.locator('[data-api-item]').count();
  await page.locator('[data-api-filter]').fill('sort-change');
  const shown = page.locator('[data-api-item]:not([hidden])');
  expect(await shown.count()).toBeGreaterThan(0);
  expect(await shown.count()).toBeLessThan(all);
  await expect(page.locator('#api-index-events [data-api-item]:not([hidden])').first()).toContainText('sort-change');
  await page.locator('[data-api-filter]').fill('zzzz');
  await expect(page.locator('[data-api-empty]')).toBeVisible();
});

test('the Migrating page is gone and the Changelog says how versions work', async ({ page }) => {
  expect(guides).not.toContain('migration');
  await page.goto('/docs/index.html?page=changelog');
  await page.locator('body[data-page="changelog"]').waitFor();
  await expect(page.locator('#cl-versions h2')).toHaveText('How versions work');
});
