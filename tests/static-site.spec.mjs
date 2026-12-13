import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

/* The published site is what build/stage.mjs writes to _site/, which differs
   from the repository in two ways the other tests cannot see: every docs page
   is also a static file (docs/<slug>.html) with its content, title,
   description and canonical address in place, and every page links the
   minified files. playwright.config.mjs stages the site and serves it on
   port 4518 for these tests. */

const SITE = 'http://localhost:4518';
const manifest = JSON.parse(readFileSync(new URL('../docs/src/manifest.json', import.meta.url), 'utf8'));
const slugs = manifest.groups.flatMap((g) => g.pages.map((p) => p.slug));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('every docs page has a static file with its own title, description and canonical address', async ({ request }) => {
  const descriptions = new Set();
  for (const slug of slugs) {
    const file = slug === 'index' ? 'index.html' : `${slug}.html`;
    const res = await request.get(`${SITE}/docs/${file}`, { maxRedirects: 5 });
    expect(res.status(), file).toBe(200);
    const html = await res.text();
    /* the content is in the file, readable without script */
    expect(html, `${file} carries its own content`).toContain(`<div class="doc-content" data-slug="${slug}"`);
    expect(html).toContain('data-docs-static');
    const canonical = `${pkg.homepage.replace(/[/]$/, '')}/docs/${slug === 'index' ? '' : slug}`;
    expect(html, `${file} canonical`).toContain(`<link rel="canonical" href="${canonical}">`);
    const description = html.match(/<meta name="description" content="([^"]*)">/)[1];
    expect(description.length, `${file} description`).toBeGreaterThan(40);
    expect(description.length).toBeLessThanOrEqual(200);
    descriptions.add(description);
    if (slug !== 'index') expect(html).toMatch(/<title>[^<]+ — Webzicon UI<\/title>/);
    /* links are static files; no ?page= routes are left */
    expect(/href="[^"]*[?]page=/.test(html), `${file} still has a ?page= link`).toBe(false);
  }
  expect(descriptions.size, 'each page describes itself').toBe(slugs.length);
});

test('staged pages link the minified files, and the files exist', async ({ request }) => {
  for (const file of ['index.html', 'showcase.html', 'docs/index.html', 'docs/buttons.html', 'templates/dashboard.html']) {
    const html = await (await request.get(`${SITE}/${file}`, { maxRedirects: 5 })).text();
    const assets = [...html.matchAll(/(?:href|src)="((?:\.\.\/)*(?:webzicon-ui|webzicon-icons|webzicon-brands|theme)\.[\w.]+)"/g)].map((m) => m[1]);
    expect(assets.length, `${file} links the library`).toBeGreaterThan(0);
    for (const asset of assets) expect(asset, file).toMatch(/\.min\.(css|js)$/);
  }
  for (const asset of ['webzicon-ui.min.css', 'webzicon-icons.min.css', 'webzicon-brands.min.css', 'webzicon-ui.min.js', 'theme.min.js']) {
    expect((await request.get(`${SITE}/${asset}`)).status(), asset).toBe(200);
  }
});

test('a static page works as the docs app: links, history and old ?page= links', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${SITE}/docs/buttons.html`);
  await page.locator('body[data-page="buttons"]').waitFor();
  await expect(page).toHaveTitle('Buttons — Webzicon UI');

  await page.locator('.doc-sidebar-nav .doc-nav-link[data-slug="alerts"]').first().click();
  await page.locator('body[data-page="alerts"]').waitFor();
  expect(new URL(page.url()).pathname).toMatch(/\/docs\/alerts(\.html)?$/);
  await expect(page.locator('.doc-nav-link[aria-current="page"][data-slug="alerts"]').first()).toBeVisible();

  await page.goBack();
  await page.locator('body[data-page="buttons"]').waitFor();

  /* a bookmark from before the static pages still opens the right page */
  await page.goto(`${SITE}/docs/?page=tooltip`);
  await page.locator('body[data-page="tooltip"]').waitFor();
  expect(errors).toEqual([]);
});

test('Ctrl+K opens a search palette that reaches pages and sections', async ({ page }) => {
  await page.goto('/docs/index.html?page=buttons');
  await page.locator('body[data-page="buttons"]').waitFor();
  const backdrop = page.locator('.command-palette-backdrop');

  await page.keyboard.press('Control+k');
  await expect(backdrop).not.toHaveClass(/hidden/);
  await page.keyboard.type('Toolt');
  await expect(page.locator('.command-palette-item', { hasText: 'Tooltip' }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(backdrop).toHaveClass(/hidden/);

  /* the header button opens the same palette; a section result jumps there */
  await page.locator('[data-doc-search]').click();
  await expect(backdrop).not.toHaveClass(/hidden/);
  await page.keyboard.type('reduced motion');
  await expect(page.locator('.command-palette-group-label', { hasText: 'In the pages' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(backdrop).toHaveClass(/hidden/);
  await expect(page.locator('body')).not.toHaveAttribute('data-page', 'buttons');
});

test('the Command Palette page keeps its own demo, and the search returns afterwards', async ({ page }) => {
  await page.goto('/docs/index.html?page=command-palette');
  await page.locator('body[data-page="command-palette"]').waitFor();
  await page.keyboard.press('Control+k');
  /* the demo's commands, not the docs pages */
  await expect(page.locator('.command-palette-input')).not.toHaveAttribute('placeholder', 'Search pages and sections…');
  await page.keyboard.press('Escape');

  await page.locator('.doc-sidebar-nav .doc-nav-link[data-slug="buttons"]').first().click();
  await page.locator('body[data-page="buttons"]').waitFor();
  await page.keyboard.press('Control+k');
  await expect(page.locator('.command-palette-input')).toHaveAttribute('placeholder', 'Search pages and sections…');
});

test('the docs open styled and working at the folder address without its trailing slash', async ({ page }) => {
  /* At ".../docs" the relative docs.css and docs.js would resolve one folder
     up and 404; the shell adds the slash before anything loads. */
  await page.goto(`${SITE}/docs?page=buttons`);
  await page.locator('body[data-page="buttons"]').waitFor();
  expect(new URL(page.url()).pathname).toMatch(/\/docs\//);
  expect(await page.locator('.doc-sidebar').evaluate((el) => getComputedStyle(el).display)).toBe('flex');
  const az = page.locator('[data-nav-view="flat"]');
  await az.click();
  await expect(az).toHaveAttribute('aria-pressed', 'true');
});

test('the site sends its security headers, and no page breaks the content policy', async ({ page, request }) => {
  /* about 130 pages, one after another */
  test.setTimeout(180000);
  /* build/stage.mjs writes _site/_headers for Cloudflare Pages and the same
     headers for this test server, so a page the policy would block in
     production reports a violation here first. */
  const res = await request.get(`${SITE}/`);
  const csp = res.headers()['content-security-policy'];
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
  expect((await request.get(`${SITE}/_headers`)).status()).toBe(200);

  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const { TEMPLATES } = await import('../build/templates.mjs');
  const paths = [
    'index.html', 'showcase.html', 'templates/index.html', 'templates/starter.html',
    ...TEMPLATES.map((t) => `templates/${t.slug}.html`),
    ...slugs.map((s) => `docs/${s === 'index' ? 'index' : s}.html`),
  ];
  for (const p of paths) {
    await page.goto(`${SITE}/${p}`, { waitUntil: 'load' });
    expect(await page.evaluate(() => window.__cspViolations), p).toEqual([]);
  }
});

test('an unknown address gets the not-found page with a 404 status', async ({ request, page }) => {
  for (const p of ['/nope', '/docs/nope', '/templates/nope/deeper']) {
    const res = await request.get(`${SITE}${p}`);
    expect(res.status(), p).toBe(404);
    const html = await res.text();
    expect(html).toContain('Page not found');
    expect(html).toContain('<meta name="robots" content="noindex">');
  }
  /* served at any depth, so its files load from the root */
  const errors = [];
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/nope')) errors.push(r.url()); });
  await page.goto(`${SITE}/templates/nope/deeper`);
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('font-family', /./);
  expect(errors).toEqual([]);
});

test('the published pages link clean addresses, and each says where it lives and how it previews', async ({ request }) => {
  const { TEMPLATES } = await import('../build/templates.mjs');
  const base = pkg.homepage.replace(/[/]$/, '');
  const pages = [
    ['', ''], ['showcase.html', 'showcase'], ['templates/index.html', 'templates/'],
    ...TEMPLATES.map((t) => [`templates/${t.slug}.html`, `templates/${t.slug}`]),
    ['docs/index.html', 'docs/'], ['docs/buttons.html', 'docs/buttons'],
  ];
  for (const [file, clean] of pages) {
    const html = await (await request.get(`${SITE}/${file}`, { maxRedirects: 5 })).text();
    const own = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1])
      .filter((u) => !/^([a-z][\w+.-]*:|\/\/|#)/i.test(u));
    expect(own.filter((u) => /\.html(?:[?#]|$)/.test(u)), `${file} links .html`).toEqual([]);
    expect(html, `${file} canonical`).toContain(`<link rel="canonical" href="${base}/${clean}">`);
    expect(html, `${file} og:image`).toContain(`<meta property="og:image" content="${base}/social-preview.png">`);
    expect(html).toContain('<meta property="og:title"');
  }
  const starter = await (await request.get(`${SITE}/templates/starter.html`, { maxRedirects: 5 })).text();
  expect(starter).toContain('<meta name="robots" content="noindex">');
  expect(starter).not.toContain('rel="canonical"');
});

test('the docs move between pages on clean addresses without redirects', async ({ page }) => {
  const redirects = [];
  page.on('response', (r) => { if (r.status() >= 300 && r.status() < 400) redirects.push(r.url()); });
  await page.goto(`${SITE}/docs/buttons`);
  await page.locator('body[data-page="buttons"]').waitFor();
  await page.locator('.doc-sidebar-nav .doc-nav-link[data-slug="alerts"]').first().click();
  await page.locator('body[data-page="alerts"]').waitFor();
  expect(new URL(page.url()).pathname).toBe('/docs/alerts');
  /* the introduction is the folder itself */
  await page.locator('.doc-sidebar-nav .doc-nav-link[data-slug="index"]').first().click();
  await page.locator('body[data-page="index"]').waitFor();
  expect(new URL(page.url()).pathname).toBe('/docs/');
  expect(redirects).toEqual([]);
});
