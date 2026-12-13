/*  Brand logos (webzicon-brands.css). The stylesheet ships exactly the
 *  manifest's brands with the trademark notice and the credits their licences
 *  require; every logo draws Simple Icons' own picture; and .brand-color
 *  keeps at least 3:1 against the page in every theme, falling back to the
 *  text colour where a brand's official colour would not. */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../icons/brands.json', import.meta.url), 'utf8'));
const names = manifest.groups.flatMap((g) => g.brands.map((b) => b.name));
const css = readFileSync(new URL('../webzicon-brands.css', import.meta.url), 'utf8');

async function gotoBrands(page) {
  await page.goto('/docs/index.html?page=brand-logos');
  await page.locator('body[data-page="brand-logos"]').waitFor();
  await expect(page.locator('.doc-icon-tile[data-brand]')).toHaveCount(names.length);
}

test('the stylesheet ships exactly the manifest\'s brands, with the trademark notice and the required credits', async () => {
  const shipped = [...css.matchAll(/^\.brand-([a-z0-9-]+) \{ --icon-image:/gm)].map((m) => m[1]);
  expect(shipped).toEqual(names);
  expect(css).toContain('TRADEMARKS');
  const si = await import(new URL('../node_modules/simple-icons/index.mjs', import.meta.url).href);
  const bySlug = new Map(Object.values(si).filter((x) => x && x.slug).map((x) => [x.slug, x]));
  for (const b of manifest.groups.flatMap((g) => g.brands)) {
    const icon = bySlug.get(b.from);
    const licence = icon.license ? icon.license.type : 'CC0-1.0';
    expect(manifest.allowedLicenses, `${b.name} is ${licence}`).toContain(licence);
    if (licence !== 'CC0-1.0') expect(css, `${icon.title} needs a credit`).toContain(`${icon.title} logo: ${icon.source}, licensed ${licence}`);
  }
  for (const ex of manifest.excluded.brands) expect(manifest.groups.flatMap((g) => g.brands.map((b) => b.from))).not.toContain(ex.slug);
});

test('every logo draws the same picture as the Simple Icons original', async ({ page }) => {
  await gotoBrands(page);
  const si = await import(new URL('../node_modules/simple-icons/index.mjs', import.meta.url).href);
  const bySlug = new Map(Object.values(si).filter((x) => x && x.slug).map((x) => [x.slug, x]));
  const originals = manifest.groups.flatMap((g) => g.brands).map((b) => ({
    name: b.name,
    url: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24"><path d="${bySlug.get(b.from).path}"/></svg>`),
  }));
  const results = await page.evaluate(async (list) => {
    const draw = async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 48;
      c.getContext('2d').drawImage(img, 0, 0, 48, 48);
      const a = c.getContext('2d').getImageData(0, 0, 48, 48).data;
      const on = new Uint8Array(48 * 48);
      for (let i = 0; i < on.length; i++) on[i] = a[i * 4 + 3] > 64 ? 1 : 0;
      return on;
    };
    const out = [];
    for (const { name, url } of list) {
      const el = document.querySelector(`.doc-icon-tile[data-brand="${name}"] .icon`);
      const mask = getComputedStyle(el).maskImage.match(/^url\("(.*)"\)$/)[1];
      const [a, b] = [await draw(url), await draw(mask)];
      let both = 0, either = 0;
      for (let i = 0; i < a.length; i++) { both += a[i] & b[i]; either += a[i] | b[i]; }
      out.push({ name, overlap: either ? both / either : 0 });
    }
    return out;
  }, originals);
  for (const r of results) expect(r.overlap, `${r.name} does not match Simple Icons`).toBeGreaterThan(0.95);
});

test('brand-color keeps at least 3:1 against the page in light, dark and high contrast', async ({ page }) => {
  await gotoBrands(page);
  for (const theme of ['light', 'dark', 'high-contrast']) {
    await page.evaluate((t) => window.WebziconTheme.set(t), theme);
    await page.waitForTimeout(100);
    const results = await page.evaluate(() => {
      const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => [r, g, b].map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      /* the colour actually behind the logo: the nearest ancestor with an
         opaque background (a transparent one would parse as black) */
      const behind = (el) => {
        for (let n = el.parentElement; n; n = n.parentElement) {
          const c = getComputedStyle(n).backgroundColor;
          const parts = c.match(/[\d.]+/g);
          if (parts && (parts.length < 4 || Number(parts[3]) > 0.95)) return rgb(c);
        }
        return [255, 255, 255];
      };
      return [...document.querySelectorAll('.doc-icon-tile[data-brand] .brand-color')].map((el) => ({
        name: el.closest('[data-brand]').dataset.brand,
        ratio: ratio(rgb(getComputedStyle(el).backgroundColor), behind(el)),
        usesText: getComputedStyle(el).backgroundColor === getComputedStyle(el).color,
      }));
    });
    for (const r of results) expect(r.ratio, `${theme}: ${r.name} at ${r.ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
    if (theme === 'high-contrast') expect(results.every((r) => r.usesText), 'high contrast must use the text colour').toBe(true);
    else expect(results.some((r) => !r.usesText), `${theme}: no brand showed its official colour`).toBe(true);
  }
});

/* ---------- the Brand Logos page ---------- */

test('brand page: connected services name each brand in words, and icon-only links have a label and a tooltip', async ({ page }) => {
  await gotoBrands(page);
  for (const icon of await page.locator('#brand-use .doc-bl-services .icon').all()) {
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
  }
  for (const btn of await page.locator('#brand-use .doc-bl-services .btn').all()) {
    const label = await btn.getAttribute('aria-label');
    const text = (await btn.textContent()).trim();
    expect(label, 'the label starts with the visible word').toMatch(new RegExp(`^${text} `));
  }
  const social = page.locator('#brand-use .btn-icon');
  await expect(social).toHaveCount(4);
  for (const link of await social.all()) {
    expect(await link.getAttribute('aria-label')).toMatch(/^Order Desk on /);
    expect(await link.getAttribute('data-tooltip-title')).toBeTruthy();
  }
  await social.first().hover();
  await expect(page.locator('.tooltip .tooltip-title')).toHaveText('YouTube');
});

test('brand page: the color table matches what brand-color actually draws in each theme', async ({ page }) => {
  await gotoBrands(page);
  const rows = page.locator('.doc-brand-colors tbody tr');
  await expect(rows).toHaveCount(5);
  /* the table says GitHub keeps its color in light and falls back in dark, and Claude falls back in light */
  await expect(rows.nth(0).locator('td').nth(0)).toContainText('#181717');
  await expect(rows.nth(0).locator('td').nth(1)).toContainText('Text color');
  await expect(rows.nth(2).locator('td').nth(0)).toContainText('Text color');
  await expect(rows.nth(2).locator('td').nth(1)).toContainText('#D97757');
  for (const theme of ['light', 'dark']) {
    const r = await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      const paint = (name) => getComputedStyle(document.querySelector(`#brand-color .brand-${name}.brand-color`)).backgroundColor;
      const text = getComputedStyle(document.querySelector('#brand-color .brand-github:not(.brand-color)')).backgroundColor;
      return { github: paint('github'), claude: paint('claude'), youtube: paint('youtube'), text };
    }, theme);
    if (theme === 'light') expect(r.claude, 'light: Claude falls back').toBe(r.text);
    else expect(r.claude, 'dark: Claude keeps its orange').toBe('rgb(217, 119, 87)');
    expect(r.youtube, `${theme}: YouTube keeps its red`).toBe('rgb(255, 0, 0)');
    if (theme === 'light') expect(r.github).toBe('rgb(24, 23, 23)');
    else expect(r.github, 'dark: GitHub falls back').toBe(r.text);
  }
});

test('brand page: the set searches, copies a logo\'s markup, flags wordmarks and marks links that leave the site', async ({ page, browserName }) => {
  await gotoBrands(page);
  await expect(page.locator('#doc-bl-count')).toHaveText(`${names.length} logos`);
  await page.locator('#doc-bl-search').fill('stripe');
  await expect(page.locator('#doc-bl-count')).toHaveText(`1 of ${names.length} logos`);
  await expect(page.locator('.doc-icon-tile[data-brand]:visible')).toHaveCount(1);
  await expect(page.locator('#brand-set .doc-ic-jump li:visible')).toHaveText(['Cloud, storage and payments']);
  await page.locator('#doc-bl-search').fill('');
  await expect(page.locator('.doc-icon-tile[data-brand]:visible')).toHaveCount(names.length);
  /* each class name is a copy button whose label carries the visible name */
  const copy = page.locator('.doc-icon-tile[data-brand="zoom"] .doc-brand-copy');
  await expect(copy).toHaveAttribute('aria-label', 'Copy the markup for brand-zoom');
  await expect(copy).toHaveAttribute('data-copy', '<span class="icon brand-zoom" aria-hidden="true"></span>');
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await copy.click();
    await expect(page.locator('.toast').first()).toContainText('Copied the markup for brand-zoom');
  }
  /* wordmarks are flagged, and only those */
  const flagged = await page.locator('.doc-brand-wordmark').evaluateAll((els) => els.map((e) => e.closest('[data-brand]').dataset.brand));
  expect(flagged).toEqual(manifest.groups.flatMap((g) => g.brands).filter((b) => b.wordmark).map((b) => b.name));
  expect(flagged).toContain('zoom');
  /* every guidelines link goes off the site and says so */
  const guides = await page.locator('.doc-brand-guide').evaluateAll((as) => as.map((a) => ({
    external: new URL(a.href).origin !== location.origin,
    icon: !!a.querySelector('.icon-external[aria-hidden="true"]'),
    said: /on .+'s site/.test(a.querySelector('.sr-only').textContent),
  })));
  expect(guides.length).toBeGreaterThan(40);
  for (const g of guides) expect(g).toEqual({ external: true, icon: true, said: true });
});

test('brand page: one table lists every brand that is missing, left out or needs credit', async ({ page }) => {
  await gotoBrands(page);
  const table = page.locator('#brand-missing table');
  for (const b of manifest.notAvailable.brands) await expect(table).toContainText(b);
  for (const name of ['Vue.js', 'JavaScript', 'GitHub Copilot', 'Git', 'Android', 'Angular']) await expect(table).toContainText(name);
  await expect(table.locator('tbody tr')).toHaveCount(2 + manifest.excluded.brands.length);
});

test('brand page: the trademark callout closes its section with the usual gap before the next heading', async ({ page }) => {
  await gotoBrands(page);
  const gap = await page.evaluate(() => {
    const c = document.querySelector('#brand-logos-when > .callout');
    return Math.round(document.querySelector('#brand-use').getBoundingClientRect().top - c.getBoundingClientRect().bottom);
  });
  expect(gap).toBeGreaterThanOrEqual(24);
});
