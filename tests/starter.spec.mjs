/*  The Starter Page: one complete page that people copy from the docs.
 *  docs/src/starter.html is the source; the docs page shows it verbatim and
 *  the build serves a copy at templates/starter.html with its three paths
 *  pointed one folder up, which is what a11y.spec.mjs runs axe on. These
 *  tests keep the three in step, so what somebody pastes is what was tested.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../docs/src/starter.html', import.meta.url), 'utf8');
const served = readFileSync(new URL('../templates/starter.html', import.meta.url), 'utf8');

test('the served copy is the source with only its paths changed and the site chrome added', () => {
  const pointedUp = source
    .replace('href="webzicon-ui.css"', 'href="../webzicon-ui.css"')
    .replace('src="theme.js"', 'src="../theme.js"')
    .replace('src="webzicon-ui.js"', 'src="../webzicon-ui.js"');
  /* the served copy adds exactly three things for the site: the page name
     the zoom from its gallery card needs, site.css, and Back to templates */
  const stripped = served
    .replace('<html lang="en" data-template-page>', '<html lang="en">')
    .replace('\n  <link rel="stylesheet" href="../site.css">', '')
    .replace(/\n {4}<a class="btn btn-outline btn-sm tpl-back" href="index.html">.*?<\/a>/, '');
  expect(stripped).toBe(pointedUp);
  expect(served).not.toBe(pointedUp);
});

test('the docs page shows the source exactly, with a Copy button', async ({ page }) => {
  await page.goto('/docs/index.html?page=starter');
  await page.locator('body[data-page="starter"]').waitFor();
  const block = page.locator('#starter-page .doc-code-block');
  /* the code viewer ends the block with a newline; the content must match */
  expect((await block.locator('pre').textContent()).trimEnd()).toBe(source.trimEnd());
  await expect(block.getByRole('button', { name: /copy/i })).toBeVisible();
});

test('the starter works: the theme switch and the dialog run with no code of its own', async ({ page }) => {
  await page.goto('/templates/starter.html');
  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'New project' }).click();
  await expect(page.getByRole('dialog', { name: 'New project' })).toBeVisible();
  await expect(page.locator('#project-name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'New project' })).toBeFocused();
});
