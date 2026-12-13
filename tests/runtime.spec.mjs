/*  Runtime health: every documentation page and the showcase must load with
 *  no JavaScript error, no failed request and nothing logged to console.error.
 *
 *  The accessibility suite would not catch any of this. axe inspects the DOM
 *  it is given, so a component whose init threw on the way in simply looks
 *  like a page with less on it, and every assertion still passes. This is the
 *  cheapest possible guard against shipping a page that is quietly broken. */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { TEMPLATES } from '../build/templates.mjs';

const manifest = JSON.parse(readFileSync(new URL('../docs/src/manifest.json', import.meta.url), 'utf8'));
const slugs = manifest.groups.flatMap((g) => g.pages.map((p) => p.slug));

test('every page loads with no JavaScript error and no failed request', async ({ page }) => {
  /* visits every documentation page in turn, so the default 30 s limit
     shrinks with each page added and runs out on a busy machine */
  test.slow();
  const problems = [];
  let where = '';

  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`${where}: console.error — ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${where}: uncaught — ${e.message}`));
  page.on('requestfailed', (r) => {
    /* a PDF shown in a frame (the Media Frame page) arrives with a 200,
       which the response check below still sees, and is then dropped
       because a headless browser has no PDF viewer; a real browser shows it */
    if (r.resourceType() === 'document' && /\.pdf(\?|$)/.test(r.url())) return;
    /* a preview frame (the Page Templates gallery) still loading when the
       test moves to the next page has its requests aborted by the move,
       which says nothing about either page */
    const aborted = /^(net::ERR_ABORTED|Load request cancelled|NS_BINDING_ABORTED)$/;
    if (aborted.test(r.failure()?.errorText || '') && r.frame() !== page.mainFrame()) return;
    /* so does a link the page prefetches for the next click */
    const h = r.headers();
    if (aborted.test(r.failure()?.errorText || '') && /prefetch/.test((h['sec-purpose'] || '') + (h.purpose || ''))) return;
    problems.push(`${where}: request failed — ${r.url()} (${r.failure()?.errorText})`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${where}: HTTP ${r.status()} — ${r.url()}`);
  });

  for (const slug of slugs) {
    where = `docs/${slug}`;
    await page.goto(`/docs/index.html?page=${slug}`);
    await page.locator(`body[data-page="${slug}"]`).waitFor();
    await page.waitForTimeout(50);
  }

  where = 'landing';
  await page.goto('/index.html');
  await page.waitForTimeout(300);

  for (const slug of [...TEMPLATES.map((t) => t.slug), 'starter']) {
    where = `template/${slug}`;
    await page.goto(`/templates/${slug}.html`);
    await page.waitForTimeout(200);
  }

  where = 'showcase';
  await page.goto('/showcase.html');
  await page.waitForTimeout(300);

  expect(problems, problems.join('\n')).toEqual([]);
});

test('an unknown page falls back to the introduction rather than breaking', async ({ page }) => {
  await page.goto('/docs/index.html?page=no-such-page');
  await page.locator('body[data-page="index"]').waitFor();
  /* the URL is corrected too, so a shared bad link does not stay bad */
  expect(new URL(page.url()).searchParams.get('page')).toBe('index');
});


test('every horizontally scrollable region is reachable by keyboard', async ({ page }) => {
  /* visits every documentation page in turn, so the default 30 s limit
     shrinks with each page added and runs out on a busy machine */
  test.slow();
  /* A container with overflow-x:auto that cannot take focus is unusable by
     keyboard, and axe only reports it where the content actually overflows --
     so it passed locally and failed on Linux CI twice, once for the theme
     generator's output and once for a docs table. Asserted directly here,
     for every wrapper on every page, because whether a table overflows
     depends on the viewport and the platform's fonts and is nobody's idea of
     a stable test signal.

     docs.js gives the wrappers it creates at runtime a tabindex, a role and a
     label, and skips any table already inside one -- so a wrapper emitted by
     a build generator has to carry them itself. Both times, that was the
     bug. */
  const offenders = [];

  for (const slug of slugs) {
    await page.goto(`/docs/index.html?page=${slug}`);
    await page.locator(`body[data-page="${slug}"]`).waitFor();

    const bad = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('.doc-table-scroll, .doc-gen-output')) {
        const focusable = el.tabIndex >= 0;
        const named = !!(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'));
        if (!focusable || !named) {
          out.push(`${el.className || el.tagName} (focusable: ${focusable}, named: ${named})`);
        }
      }
      return out;
    });
    for (const b of bad) offenders.push(`docs/${slug}: ${b}`);
  }

  expect(offenders, offenders.join('\n')).toEqual([]);
});
