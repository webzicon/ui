/*  Getting Started: the Introduction as a front door
 *  with a working sample, the Installation page's downloads and privacy
 *  table, the Packages picker in columns beside a result that stays in view,
 *  the Starter Page running in a frame, and the two library classes the
 *  starter needed: .auto-grid-fit and .navbar-end.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function gotoDoc(page, slug) {
  await page.goto(`/docs/index.html?page=${slug}`);
  await page.locator(`body[data-page="${slug}"]`).waitFor();
}

test('the Introduction sample switches tabs, checks its note and sends it', async ({ page }) => {
  await gotoDoc(page, 'index');
  const sample = page.locator('.doc-intro-sample');
  await sample.getByRole('tab', { name: 'Items' }).click();
  await expect(sample.locator('#doc-intro-items')).toBeVisible();
  await expect(sample.locator('#doc-intro-items')).toContainText('Walnut desk organizer');
  await sample.getByRole('tab', { name: 'Note' }).click();
  await sample.getByRole('button', { name: 'Send note' }).click();
  await expect(page.locator('#doc-intro-text')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#doc-intro-error')).toHaveText('Write the note before you send it.');
  await page.locator('#doc-intro-text').fill('Leave it with the front desk');
  await expect(page.locator('#doc-intro-error')).toBeEmpty();
  await sample.getByRole('button', { name: 'Send note' }).click();
  await expect(page.locator('.toast', { hasText: 'Note sent to Thomas Brennan' })).toBeVisible();
  await expect(page.locator('#doc-intro-text')).toHaveValue('');
});

test('the Introduction lists every component page by group, counted from the sidebar', async ({ page }) => {
  await gotoDoc(page, 'index');
  const manifest = JSON.parse(readFileSync(new URL('../docs/src/manifest.json', import.meta.url), 'utf8'));
  const reading = ['Getting Started', 'Theming & Customization', 'Guides'];
  const groups = manifest.groups.filter((g) => !reading.includes(g.title));
  const total = groups.reduce((n, g) => n + g.pages.length, 0);
  await expect(page.locator('.doc-intro-group')).toHaveCount(groups.length);
  await expect(page.locator('.doc-intro-pages a')).toHaveCount(total);
  await expect(page.locator('.doc-intro-hero')).toContainText(`of the ${total} components work with the stylesheet alone`);
  /* the four starting paths are whole-card links */
  await expect(page.locator('.doc-intro-paths .stretched-link')).toHaveText(['Installation', 'Starter Page', 'Page Templates', 'Themes']);
});

test('every Installation download link saves a file that exists', async ({ page, request }) => {
  await gotoDoc(page, 'install');
  const links = await page.locator('#install-download a.link-download').evaluateAll((as) => as.map((a) => ({ href: a.href, download: a.hasAttribute('download') })));
  expect(links.length).toBeGreaterThan(12);
  for (const link of links) {
    expect(link.download, link.href).toBe(true);
    expect((await request.get(link.href)).status(), link.href).toBe(200);
  }
  /* the privacy table lists all eight theme.js keys and the four script keys */
  await expect(page.locator('.doc-install-keys tbody tr')).toHaveCount(12);
  /* the CDN now comes after the download, not before it */
  const order = await page.locator('#install .doc-subsection').evaluateAll((s) => s.map((x) => x.id));
  expect(order.indexOf('install-download')).toBeLessThan(order.indexOf('install-cdn'));
});

test('the Packages picker flows in columns, keeps its result in view and links each package', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'packages');
  /* the On this page list shows each package by its title alone */
  await expect(page.locator('.doc-toc a', { hasText: 'webzicon-' })).toHaveCount(0);
  /* the tags are a standard code block with its Copy button in the header */
  await expect(page.locator('.doc-pkg-tags .doc-code-block-header .copy-btn')).toBeVisible();
  /* the groups sit in more than one column */
  const lefts = await page.locator('#doc-pkg-list .doc-pkg-group').evaluateAll((gs) => new Set(gs.map((g) => Math.round(g.getBoundingClientRect().left))).size);
  expect(lefts).toBeGreaterThan(1);
  /* tick one near the end of the list: the result is still on screen */
  const toasts = page.locator('#doc-pkg-list label', { hasText: /^ ?Toasts / });
  await toasts.scrollIntoViewIfNeeded();
  await toasts.locator('input').check();
  await expect(page.locator('.doc-pkg-result')).toBeInViewport();
  /* each package section links its files for download */
  const hrefs = await page.locator('#pkg-forms a.link-download').evaluateAll((as) => as.map((a) => a.href));
  expect(hrefs.length).toBe(2);
  for (const href of hrefs) expect((await request.get(href)).status(), href).toBe(200);
});

test('the starter runs in a frame on its page and carries no style attributes', async ({ page }) => {
  const source = readFileSync(new URL('../docs/src/starter.html', import.meta.url), 'utf8');
  expect(source).not.toMatch(/\sstyle="/);
  expect(source).not.toContain('&times;');
  await gotoDoc(page, 'starter');
  const frame = page.frameLocator('#starter-live iframe');
  await frame.getByRole('button', { name: 'New project' }).click();
  await expect(frame.getByRole('dialog', { name: 'New project' })).toBeVisible();
  await expect(frame.locator('.tpl-back')).toHaveCount(0);
});

test('the starter header ends with the text size button and theme switch, and its cards share the row', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/templates/starter-preview.html');
  const header = await page.locator('.shell-header').boundingBox();
  const end = await page.locator('.navbar-end').boundingBox();
  expect(Math.abs((end.x + end.width) - (header.x + header.width))).toBeLessThan(24);
  await page.getByRole('button', { name: 'Text size' }).click();
  await page.getByRole('menuitemradio', { name: 'Large', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
  /* three cards fill the row at 1440px rather than its left half */
  const grid = await page.locator('.auto-grid').boundingBox();
  const cards = await page.locator('.auto-grid > .card').evaluateAll((cs) => cs.map((c) => c.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), right: r.right })));
  expect(new Set(cards.map((c) => c.top)).size).toBe(1);
  expect(Math.abs(cards[2].right - (grid.x + grid.width))).toBeLessThan(2);
});

test('.navbar-end sits at the end, and beside the toggle when the navbar folds', async ({ page }) => {
  await gotoDoc(page, 'navbar');
  const bar = page.locator('#doc-nb-basic');
  const right = async (sel) => { const b = await bar.locator(sel).boundingBox(); return b.x + b.width; };
  const barBox = await bar.boundingBox();
  expect(barBox.x + barBox.width - await right('.navbar-end')).toBeLessThan(40);
  await page.locator('#doc-nb-width button', { hasText: 'Phone' }).click();
  await expect(bar.locator('.navbar-toggle')).toBeVisible();
  const toggle = await bar.locator('.navbar-toggle').boundingBox();
  const end = await bar.locator('.navbar-end').boundingBox();
  expect(Math.abs(toggle.y - end.y)).toBeLessThan(12);
});
