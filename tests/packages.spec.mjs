/*  The split build (build/packages.mjs): core plus optional packages must
 *  behave and look exactly like the all-in-one bundle, minified or not, and a
 *  package loaded after the page has initialized must still pick up the
 *  markup already there. */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const FIXTURE = '/tests/fixtures/packages.html';
const manifest = JSON.parse(readFileSync(new URL('../build/packages.json', import.meta.url), 'utf8'));

async function open(page, mode) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${FIXTURE}?mode=${mode}`);
  await expect(page.locator('h1')).toHaveText('Packages fixture');
  await page.evaluate(() => window.__scriptsReady);
  await page.waitForFunction(() => window.WebziconUI && document.querySelector('#s-dd[data-wz-ready]'));
  return errors;
}

/* what each package's component looks like once its script has run */
const initialized = () => ({
  dropdown: document.querySelector('#s-dd').hasAttribute('data-wz-ready'),
  autocomplete: !!document.querySelector('#s-auto input[role="combobox"]'),
  menu: document.querySelector('#s-menu .menu-trigger').getAttribute('aria-haspopup') !== null,
  sortable: !!document.querySelector('#s-table th button'),
  code: !!document.querySelector('#s-code .hl-keyword'),
  splitter: !!document.querySelector('#s-split [role="separator"]'),
  colorPicker: !!document.querySelector('.color-picker, [data-color-picker][data-wz-ready]'),
  flip: document.querySelector('#s-flip').hasAttribute('data-wz-ready'),
  themeSwitch: document.querySelector('#s-theme').hasAttribute('data-wz-ready'),
  api: ['modal', 'dropdown', 'autocomplete', 'menu', 'table', 'codeBlock', 'splitter', 'colorPicker', 'chart', 'propertyGrid', 'toc', 'iconPicker', 'flipCard']
    .filter((k) => !window.WebziconUI[k]),
});

for (const mode of ['packages', 'min']) {
  test(`core plus every package (${mode}) initializes every component, with no errors`, async ({ page }) => {
    const errors = await open(page, mode);
    const state = await page.evaluate(initialized);
    expect(state).toEqual({
      dropdown: true, autocomplete: true, menu: true, sortable: true, code: true,
      splitter: true, colorPicker: true, flip: true, themeSwitch: true, api: [],
    });
    /* the patterns package's expander works */
    await page.locator('#s-exp .expander-toggle').click();
    await expect(page.locator('#s-exp-body')).toBeVisible();
    /* the splitter package settles into two equal panes */
    await expect.poll(() => page.evaluate(() => {
      const [a, b] = document.querySelectorAll('#s-split > .splitter-pane');
      return Math.abs(a.getBoundingClientRect().width - b.getBoundingClientRect().width);
    })).toBeLessThan(2);
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('the packages look exactly like the bundle', async ({ page }) => {
  const props = ['color', 'backgroundColor', 'borderTopColor', 'borderTopWidth', 'borderRadius', 'paddingTop', 'paddingLeft', 'fontSize', 'fontWeight', 'lineHeight', 'display', 'width', 'height', 'boxShadow'];
  const snapshot = (p) => [...document.querySelectorAll('#sample, #sample *')]
    .filter((n) => !n.closest('[data-wz-ready] .color-picker-panel'))
    /* generated ids (wz-…) number in initialization order, which differs;
       the splitter's pane sizes are measured by its script, so they are
       checked separately below rather than pixel for pixel */
    .map((n) => {
      const cs = getComputedStyle(n);
      const id = n.id.startsWith('wz-') ? '' : n.id;
      const keys = n.closest('[data-splitter]') ? p.filter((k) => k !== 'width' && k !== 'height') : p;
      return `${n.tagName}#${id}.${n.className}|` + keys.map((k) => cs[k]).join('|');
    });
  /* compare resting styles: with motion on, colours are caught mid-fade as
     the stylesheets attach */
  await page.emulateMedia({ reducedMotion: 'reduce' });
  /* The fixture adds its stylesheets from script, so an element styled
     before they arrive transitions from the browser's defaults (reduced
     motion keeps a 0.01 ms transition on everything). Headless Chromium on a
     busy machine may not produce a frame for a long time, leaving those
     transitions at their start; finishing them gives the resting styles. */
  const settle = () => page.evaluate(() => document.getAnimations().forEach((a) => {
    try { a.finish(); } catch { /* an endless animation cannot finish */ }
  }));
  await open(page, 'bundle');
  await settle();
  const bundle = await page.evaluate(snapshot, props);
  await open(page, 'packages');
  await settle();
  const split = await page.evaluate(snapshot, props);
  const diff = bundle.map((b, i) => (b === split[i] ? null : `bundle: ${b}\n split: ${split[i]}`)).filter(Boolean);
  expect(diff.slice(0, 5).join('\n\n')).toBe('');
  expect(split.length).toBe(bundle.length);
});

test('core runs alone, and a package loaded later initializes existing markup', async ({ page }) => {
  const errors = await open(page, 'core');
  expect(await page.evaluate(() => !!document.querySelector('#s-auto input[role="combobox"]'))).toBe(false);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '../../packages/webzicon-forms.js';
    s.onload = resolve;
    s.onerror = reject;
    document.body.appendChild(s);
  }));
  await expect(page.locator('#s-auto input[role="combobox"]')).toHaveCount(1);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('a package that requires another refuses to load without it', async ({ page }) => {
  await open(page, 'core');
  const message = await page.evaluate(() => new Promise((resolve) => {
    window.addEventListener('error', (e) => resolve(e.message), { once: true });
    const s = document.createElement('script');
    s.src = '../../packages/webzicon-property-grid.js';
    document.body.appendChild(s);
  }));
  expect(message).toContain('needs webzicon-forms.js');
});

test('every package in packages.json has its files', async ({ request }) => {
  for (const id of ['core', ...manifest.packages.map((p) => p.id)]) {
    const pkg = manifest.packages.find((p) => p.id === id);
    const kinds = id === 'core' ? ['css', 'js'] : [...((pkg.css.length || (pkg.tokens || []).length) ? ['css'] : []), ...(pkg.js.length ? ['js'] : [])];
    for (const kind of kinds) {
      for (const min of ['', '.min']) {
        const res = await request.get(`/packages/webzicon-${id}${min}.${kind}`);
        expect(res.status(), `webzicon-${id}${min}.${kind}`).toBe(200);
      }
    }
  }
});

test('the everyday and extra chart packages add to one WebziconUI.chart, and the extra needs the everyday first', async ({ page }) => {
  for (const mode of ['packages', 'min']) {
    const errors = await open(page, mode);
    const names = await page.evaluate(() => Object.keys(window.WebziconUI.chart).sort());
    expect(names, mode).toEqual(['area', 'bar', 'column', 'donut', 'gauge', 'heatmap', 'line', 'radar', 'scatter', 'spark', 'treemap']);
    /* a chart from each package draws */
    const drawn = await page.evaluate(() => {
      const a = document.createElement('div');
      const b = document.createElement('div');
      document.body.append(a, b);
      WebziconUI.chart.bar(a, { data: [{ label: 'A', value: 1 }] });
      WebziconUI.chart.radar(b, { labels: ['A', 'B', 'C'], data: [1, 2, 3] });
      return [a.querySelectorAll('.chart-row').length, b.querySelectorAll('.chart-radar-label').length];
    });
    expect(drawn).toEqual([1, 3]);
    expect(errors, errors.join('\n')).toEqual([]);
  }
  /* loaded as if data-viz were missing, the extra package says what it needs */
  const message = await page.evaluate(() => new Promise((resolve) => {
    window.WebziconUI._.packages['data-viz'] = false;
    window.addEventListener('error', (e) => resolve(e.message), { once: true });
    const s = document.createElement('script');
    s.src = '/packages/webzicon-data-viz-extra.js';
    s.onload = () => setTimeout(() => resolve('no error'), 50);
    document.body.appendChild(s);
  }));
  expect(message).toContain('needs webzicon-data-viz.js');
});

/* the Packages docs page: built from build/packages.json and the
   files the build ships, with a picker that works out what a page needs */
const gzKb = (rel) => {
  const kb = gzipSync(readFileSync(new URL(`../${rel}`, import.meta.url))).length / 1024;
  return (kb < 10 ? kb.toFixed(1) : kb.toFixed(0)) + ' KB';
};

async function gotoPackagesPage(page) {
  await page.goto('/docs/index.html?page=packages');
  await page.locator('body[data-page="packages"]').waitFor();
}

test('the Packages page lists every package with the sizes of the files the build ships', async ({ page }) => {
  await gotoPackagesPage(page);
  const rows = page.locator('.doc-pkg-summary tbody tr');
  await expect(rows).toHaveCount(manifest.packages.length + 1);
  await expect(rows.first().locator('th code')).toHaveText('webzicon-core');
  await expect(rows.first().locator('td[data-label="Stylesheet"]')).toHaveText(gzKb('packages/webzicon-core.min.css'));
  await expect(rows.first().locator('td[data-label="Script"]')).toHaveText(gzKb('packages/webzicon-core.min.js'));
  for (const p of manifest.packages) {
    const section = page.locator(`#pkg-${p.id}`);
    /* the heading is the title alone (the On this page list reads it); the
       file names are download links in the text beneath it */
    await expect(section.locator('h2 code')).toHaveCount(0);
    await expect(section.locator('a.link-download code').first()).toContainText(`webzicon-${p.id}.min.`);
    /* every package lists its parts, with core's tokens among them */
    expect(await section.locator('.doc-pkg-parts tbody tr').count(), p.id).toBeGreaterThan(0);
  }
  await expect(page.locator('#pkg-core .doc-pkg-parts')).toContainText('Design tokens for the three themes');
  await expect(page.locator('#pkg-forms .doc-pkg-components a', { hasText: 'Date Picker' })).toHaveCount(1);
  await expect(page.locator('#pkg-data-viz-extra .doc-pkg-also a')).toHaveText(['Charts']);
  /* a component page's Package line links to its package here */
  await page.goto('/docs/index.html?page=charts');
  await page.locator('body[data-page="charts"]').waitFor();
  await expect(page.locator('.doc-package a').first()).toHaveAttribute('href', '?page=packages#pkg-data-viz');
});

test('the Packages picker adds the packages ticked components need, in order, with the tags and the total', async ({ page }) => {
  await gotoPackagesPage(page);
  const total = page.locator('#doc-pkg-total');
  await expect(total).toContainText('Core alone: 1 package');
  const tick = (name) => page.locator('#doc-pkg-list label', { hasText: new RegExp(`^ ?${name} `) }).locator('input').check();
  /* the property grid needs forms, which loads before it */
  await tick('Property Grid');
  await expect(page.locator('#doc-pkg-needed a')).toHaveText(['Core', 'Advanced form controls', 'Property grid']);
  /* charts take their extra package too, whose page shares them */
  await tick('Charts');
  await expect(page.locator('#doc-pkg-needed a')).toHaveText(['Core', 'Advanced form controls', 'Property grid', 'Charts and figures', 'More charts']);
  const tags = await page.locator('#doc-pkg-tags').textContent();
  const lines = tags.split('\n');
  expect(lines[0]).toBe('<link rel="stylesheet" href="css/webzicon-core.min.css">');
  expect(lines.indexOf('<script src="js/webzicon-forms.min.js"></script>')).toBeLessThan(lines.indexOf('<script src="js/webzicon-property-grid.min.js"></script>'));
  expect(lines.indexOf('<script src="js/webzicon-data-viz.min.js"></script>')).toBeLessThan(lines.indexOf('<script src="js/webzicon-data-viz-extra.min.js"></script>'));
  await expect(total).toContainText('2 components: 5 packages');
  /* the filter narrows the list, hiding the groups with nothing left */
  await page.locator('#doc-pkg-filter').fill('tag input');
  await expect(page.locator('#doc-pkg-list label:visible')).toHaveCount(1);
  await expect(page.locator('#doc-pkg-list fieldset:visible legend')).toHaveText(['Pickers & Rich Inputs']);
  await page.locator('#doc-pkg-clear').click();
  await expect(total).toContainText('Core alone: 1 package');
  await expect(page.locator('#doc-pkg-needed a')).toHaveText(['Core']);
});
