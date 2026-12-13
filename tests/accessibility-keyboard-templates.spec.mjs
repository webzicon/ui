/*  The Accessibility page (its
 *  sections in On this page, the keyboard reference built from
 *  docs/src/keyboard.json, the skip link and ring gap demos), the Keyboard
 *  section each component page now gets from the same file, the Page
 *  Templates gallery (filter, previews, linked components, downloads), and
 *  three keyboard fixes: a tooltip's Escape no longer closes
 *  the dialog it sits in, the arrows move the caret in a closed textarea
 *  autocomplete, and Page Down keeps the day where the next month has it.
 *  Also the segmented control's pill with seven options.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const keyboard = JSON.parse(readFileSync(new URL('../docs/src/keyboard.json', import.meta.url), 'utf8'));

async function gotoDoc(page, slug) {
  await page.goto(`/docs/index.html?page=${slug}`);
  await page.locator(`body[data-page="${slug}"]`).waitFor();
}

test('the Accessibility page lists its sections in On this page', async ({ page }) => {
  await gotoDoc(page, 'accessibility');
  const toc = page.locator('.doc-toc, .toc-nav').first();
  for (const name of ['What the library does, and what you do', 'What your application must do', 'Skip link',
    'Focus ring', 'Keyboard', 'Reader preferences', 'Testing your own pages', 'Known limits']) {
    await expect(toc.getByRole('link', { name, exact: true })).toHaveCount(1);
  }
});

test('the keyboard reference lists every component in keyboard.json and filters by key', async ({ page }) => {
  await gotoDoc(page, 'accessibility');
  const sections = Object.values(keyboard).reduce((n, e) => n + (e.sections ? e.sections.length : 1), 0);
  const items = page.locator('[data-kb-item]');
  await expect(items).toHaveCount(sections);
  await page.locator('[data-kb-filter]').fill('escape');
  const shown = page.locator('[data-kb-item]:not([hidden])');
  const n = await shown.count();
  expect(n).toBeGreaterThan(5);
  expect(n).toBeLessThan(sections);
  for (const text of await shown.evaluateAll((els) => els.map((e) => e.getAttribute('data-kb-text')))) {
    expect(text).toContain('escape');
  }
  await expect(page.locator('[data-kb-count]')).toHaveText(`${n} of ${sections} components shown`);
  await page.locator('[data-kb-filter]').fill('zzzz');
  await expect(page.locator('[data-kb-empty]')).toBeVisible();
  await expect(page.locator('[data-kb-group]:not([hidden])')).toHaveCount(0);
});

test('every component in keyboard.json gets a Keyboard section on its own page', async ({ page }) => {
  for (const slug of ['modals', 'tabs', 'tables', 'property-grid']) {
    await gotoDoc(page, slug);
    const section = page.locator(`#${slug}-keyboard`);
    await expect(section.locator('h2')).toHaveText('Keyboard');
    const rows = (keyboard[slug].sections || [keyboard[slug]]).reduce((sum, s) => sum + s.keys.length, 0);
    await expect(section.locator('tbody tr')).toHaveCount(rows);
    await expect(section.locator('tbody th[scope="row"] kbd').first()).toBeVisible();
    /* the row header reads as a cell, not as a column heading */
    expect(await section.locator('tbody th').first().evaluate((el) => getComputedStyle(el).textTransform)).toBe('none');
  }
  /* the hand-written Keyboard headings gave way to the generated section */
  await gotoDoc(page, 'date-picker');
  await expect(page.locator('h2', { hasText: /^Keyboard$/ })).toHaveCount(1);
});

test('the skip link demo appears on Tab and moves focus to the content', async ({ page, browserName }) => {
  await gotoDoc(page, 'accessibility');
  await page.locator('.doc-skip-start').click();
  const link = page.locator('.doc-skip-page .skip-link');
  /* WebKit, like Safari by default, leaves links out of the Tab order
     (Option+Tab reaches them, but not in Playwright's Windows port), so
     there a key is pressed first, which makes the scripted focus count as
     keyboard focus, and the link is focused directly */
  if (browserName === 'webkit') {
    await page.keyboard.press('Shift');
    await link.focus();
  } else {
    await page.keyboard.press('Tab');
  }
  await expect(link).toBeFocused();
  const frame = await page.locator('.doc-skip-page').boundingBox();
  await expect.poll(async () => (await link.boundingBox()).y).toBeGreaterThanOrEqual(frame.y);
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-skip-main')).toBeFocused();
});

test('the ring gap demo moves the rings in its row only', async ({ page }) => {
  await gotoDoc(page, 'accessibility');
  await page.locator('[data-ring-offset] label', { hasText: '4px' }).click();
  const button = page.locator('[data-ring-row] .btn');
  await button.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  expect(await button.evaluate((el) => getComputedStyle(el).outlineOffset)).toBe('4px');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--focus-ring-offset').trim())).not.toBe('4px');
});

test('the Page Templates gallery filters by kind and links each component', async ({ page }) => {
  await gotoDoc(page, 'templates');
  const cards = page.locator('.doc-tpl-card');
  await expect(cards).toHaveCount(15);
  await page.locator('[data-tpl-filter] label', { hasText: 'Records' }).click();
  await expect(page.locator('.doc-tpl-card:not([hidden])')).toHaveCount(3);
  await expect(page.locator('[data-tpl-count]')).toHaveText('3 templates');
  await page.locator('[data-tpl-filter] label', { hasText: 'All' }).click();
  await expect(page.locator('.doc-tpl-card:not([hidden])')).toHaveCount(15);
  /* every component name is a link to its docs page */
  const hrefs = await page.locator('.doc-tpl-uses a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs.length).toBeGreaterThan(60);
  for (const h of hrefs) expect(h).toMatch(/^\?page=[\w-]+$/);
  /* a preview loads only when its card nears the screen, not all fifteen at once */
  await page.locator('#tpl-gallery').scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator('.doc-tpl-preview iframe[src]').count()).toBeGreaterThan(0);
  expect(await page.locator('.doc-tpl-preview iframe[src]').count()).toBeLessThan(15);
  /* the previews are scaled to their cards */
  const scale = await page.locator('.doc-tpl-preview').first().evaluate((el) => parseFloat(el.style.getPropertyValue('--preview-scale')));
  expect(scale).toBeGreaterThan(0.1);
  expect(scale).toBeLessThan(1);
});

test('each template downloads as a page of its own, with the library files beside it', async ({ page, request }) => {
  await gotoDoc(page, 'templates');
  const links = await page.locator('.doc-tpl-actions .link-download').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.getAttribute('download')]));
  expect(links).toHaveLength(15);
  for (const [href, name] of links) {
    const res = await request.get(new URL(href, 'http://x/docs/').pathname);
    expect(res.status(), href).toBe(200);
    const html = await res.text();
    expect(name).toMatch(/^[\w-]+\.html$/);
    expect(html).toContain('href="webzicon-ui.css"');
    expect(html).toContain('src="webzicon-ui.js"');
    expect(html).not.toContain('site.css');
    expect(html).not.toContain('site.js');
    expect(html).not.toContain('../');
  }
});

test('Escape on a tooltip inside a dialog hides the tooltip and leaves the dialog open', async ({ page }) => {
  await gotoDoc(page, 'modals');
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <div id="tt-modal" class="modal-backdrop hidden"><div class="modal" role="dialog" aria-labelledby="tt-title">
        <div class="modal-header"><h2 class="modal-title" id="tt-title">Refund</h2></div>
        <div class="modal-body"><button type="button" class="btn" data-tooltip="Sends the money back to the card">Issue refund</button></div>
      </div></div>`);
    window.WebziconUI.modal.open('tt-modal');
  });
  const backdrop = page.locator('#tt-modal');
  await expect(backdrop).not.toHaveClass(/hidden/);
  await page.locator('#tt-modal .btn').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('.tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tooltip')).toHaveCount(0);
  await expect(backdrop).not.toHaveClass(/hidden/);
  await page.keyboard.press('Escape');
  await expect(backdrop).toHaveClass(/hidden/);
});

test('in a textarea autocomplete the arrows move the caret while the list is closed', async ({ page }) => {
  await gotoDoc(page, 'autocomplete');
  const area = page.locator('#doc-combo-emails');
  await area.fill('first line\nsecond line');
  await area.evaluate((el) => el.setSelectionRange(3, 3));
  await page.keyboard.press('ArrowDown');
  expect(await area.evaluate((el) => el.selectionStart)).toBeGreaterThan(10);
  await expect(area).not.toHaveAttribute('aria-activedescendant', /.+/);
});

test('Page Down in the date picker keeps the day when the next month has it', async ({ page }) => {
  await gotoDoc(page, 'date-picker');
  const picker = page.locator('[data-date-picker]').first();
  await picker.locator('input').fill('03/31/2027');
  await picker.locator('.date-picker-toggle').click();
  await expect(page.locator('.date-picker-day[data-date="03/31/2027"]')).toBeFocused();
  await page.keyboard.press('PageDown');
  await expect(page.locator('.date-picker-day[data-date="04/30/2027"]')).toBeFocused();
  await page.keyboard.press('PageDown');
  await expect(page.locator('.date-picker-day[data-date="05/30/2027"]')).toBeFocused();
});

test('a segmented control with seven options places its pill on the checked one', async ({ page }) => {
  await gotoDoc(page, 'templates');
  const filter = page.locator('[data-tpl-filter]');
  const option = filter.locator('.segmented-option').nth(6);
  await option.click();
  await page.waitForTimeout(400);
  const box = await option.boundingBox();
  const pill = await filter.evaluate((el) => {
    const s = getComputedStyle(el, '::before');
    const r = el.getBoundingClientRect();
    const m = new DOMMatrix(s.transform);
    return { x: r.left + parseFloat(s.insetInlineStart || s.left) + m.m41, w: parseFloat(s.width) };
  });
  expect(Math.abs(pill.x - box.x)).toBeLessThan(6);
  expect(Math.abs(pill.w - box.width)).toBeLessThan(6);
});
