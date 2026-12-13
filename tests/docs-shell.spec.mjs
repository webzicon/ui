/*  The documentation site's own shell, held to the root UI defaults it
 *  documents: a System / Light / Dark theme switch, library tooltips rather
 *  than native title tooltips, no inline event handlers (a strict Content
 *  Security Policy blocks them), and a layout that scales up for large
 *  screens as deliberately as it scales down for phones. */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function gotoDoc(page, slug) {
  await page.goto(`/docs/index.html?page=${slug}`);
  await page.locator(`body[data-page="${slug}"]`).waitFor();
}

test('the shell has no inline handlers and no native title tooltips', async ({ page }) => {
  const shell = readFileSync(new URL('../docs/src/shell.html', import.meta.url), 'utf8');
  expect(shell).not.toMatch(/\sonclick=/);
  expect(shell).not.toMatch(/\stitle="/);
  await gotoDoc(page, 'index');
  const chrome = await page.evaluate(() => {
    const parts = [...document.querySelectorAll('.doc-header, .doc-sidebar, .doc-sidebar-overlay')];
    return {
      inline: parts.flatMap((p) => [p, ...p.querySelectorAll('*')]).filter((el) => el.hasAttribute('onclick')).length,
      titles: parts.flatMap((p) => [...p.querySelectorAll('[title]')]).length,
    };
  });
  expect(chrome).toEqual({ inline: 0, titles: 0 });
});

test('the header theme switch sets System, Light and Dark, and marks the choice', async ({ page }) => {
  await gotoDoc(page, 'index');
  const sw = page.locator('.doc-header [data-theme-switch]');
  await expect(sw).toHaveAttribute('role', 'radiogroup');
  await sw.locator('input[value="dark"]').check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(sw.locator('input[value="dark"]')).toBeChecked();
  await sw.locator('input[value="light"]').check();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  await sw.locator('input[value="system"]').check();
  expect(await page.evaluate(() => window.WebziconTheme.preference())).toBe('system');
});

test('header controls carry library tooltips with a title', async ({ page }) => {
  await gotoDoc(page, 'index');
  const accent = page.locator('.doc-header .menu-trigger[aria-label="Accent color"]');
  await accent.focus();
  const tip = page.locator('[role="tooltip"]');
  await expect(tip.locator('.tooltip-title')).toHaveText('Accent color');
  await expect(accent).toHaveAttribute('aria-describedby', /wz-tooltip/);
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
});

test('the accent and button-style menus still work without inline handlers', async ({ page }) => {
  await gotoDoc(page, 'index');
  await page.locator('.doc-header .menu-trigger[aria-label="Accent color"]').click();
  await page.locator('.doc-header [data-doc-accent="teal"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'teal');
  await page.locator('.doc-header .menu-trigger[aria-label="Button style"]').click();
  await page.locator('.doc-header [data-doc-recipe="raised"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-recipe', 'raised');
});

test('the search sits centered on the header bar, between the breadcrumb and the display controls', async ({ page }) => {
  for (const width of [1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await gotoDoc(page, 'buttons');
    const [bar, search, crumb, tools] = await Promise.all(['.doc-header', '.doc-search-btn', '.doc-breadcrumb', '.doc-header-right']
      .map((s) => page.locator(s).boundingBox()));
    expect(Math.abs((search.x + search.width / 2) - (bar.x + bar.width / 2)), `${width}`).toBeLessThan(2);
    expect(search.x, `${width}`).toBeGreaterThan(crumb.x + crumb.width);
    expect(search.x + search.width, `${width}`).toBeLessThan(tools.x);
  }
  /* on a phone it is an icon between the page name, which still shows in
     full, and the controls */
  await page.setViewportSize({ width: 375, height: 812 });
  await gotoDoc(page, 'themes');
  const name = page.locator('.doc-breadcrumb .current');
  expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('the requirement filters match the page badges: Without JS keeps CSS only and JS optional pages', async ({ page }) => {
  await gotoDoc(page, 'buttons');
  await expect(page.locator('.doc-nav-tier [data-tier-filter="css"]')).toHaveText('Without JS');
  await page.locator('.doc-nav-tier [data-tier-filter="css"]').click();
  const shown = page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link:not(.hidden)');
  /* none carries the filled JS mark; the JS optional ones carry the
     outlined one, and each is CSS only or JS optional */
  await expect(shown.locator('.nav-badge:not(.nav-badge-optional)')).toHaveCount(0);
  expect(await shown.evaluateAll((as) => as.every((a) => (a.dataset.tier === 'optional') === !!a.querySelector('.nav-badge-optional')))).toBe(true);
  const tiers = new Set(await shown.evaluateAll((as) => as.map((a) => a.dataset.tier)));
  expect([...tiers].sort()).toEqual(['css', 'optional']);
  await page.locator('.doc-nav-tier [data-tier-filter="js"]').click();
  const js = await page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link:not(.hidden)').evaluateAll((as) => as.map((a) => !!a.querySelector('.nav-badge:not(.nav-badge-optional)')));
  expect(js.length).toBeGreaterThan(20);
  expect(js.every(Boolean)).toBe(true);
  await page.locator('.doc-nav-tier [data-tier-filter="all"]').click();
});

test('the phone sidebar opens from the menu button and closes from the overlay', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await gotoDoc(page, 'index');
  await page.locator('[data-doc-open-sidebar]').click();
  await expect(page.locator('.doc-sidebar')).toHaveClass(/open/);
  await page.locator('[data-doc-close-sidebar]').click({ position: { x: 360, y: 400 } });
  await expect(page.locator('.doc-sidebar')).not.toHaveClass(/open/);
});

test('large screens: the content uses the width, prose keeps a reading measure, an example shows one view', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await gotoDoc(page, 'buttons');
  /* no side-by-side split even on a wide screen: the code replaces the
     preview */
  await page.locator('.doc-example .doc-example-view .tab-btn', { hasText: 'HTML' }).first().click();
  const m = await page.evaluate(() => {
    const ws = document.querySelector('.shell-workspace').getBoundingClientRect().width;
    const toc = document.querySelector('.doc-toc').getBoundingClientRect().width;
    const content = document.querySelector('.doc-content').getBoundingClientRect().width;
    const prose = document.querySelector('.doc-section-desc');
    const ch = parseFloat(getComputedStyle(prose).fontSize) * 0.5;
    const ex = document.querySelector('.doc-example');
    return {
      share: content / (ws - toc),
      proseChars: prose.getBoundingClientRect().width / ch,
      previewDisplay: getComputedStyle(ex.querySelector('.doc-example-preview')).display,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  expect(m.share, 'the content column leaves the workspace empty').toBeGreaterThan(0.95);
  /* the measure is about 120 characters, the ruler developers keep in their
     editor; half an em per character overestimates a little */
  expect(m.proseChars, 'prose runs past a reading measure').toBeLessThan(125);
  expect(m.previewDisplay).toBe('none');
  expect(m.overflow).toBe(false);
});

test('fluid type grows on very large screens and gives way to the reader\'s chosen size', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 });
  await gotoDoc(page, 'index');
  const root = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(await root()).toBeGreaterThan(18);
  await page.evaluate(() => window.WebziconTheme.setFontSize('large'));
  expect(await root()).toBeCloseTo(18, 0);   /* 112.5% of 16px, exactly as chosen */
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => window.WebziconTheme.setFontSize('normal'));
  expect(await root()).toBe(16);
});

test('the shell fits at every width from 375px to 3840px and on a short landscape screen', async ({ page }) => {
  for (const [w, h] of [[375, 812], [768, 1024], [1280, 900], [1920, 1080], [2560, 1440], [3840, 2160], [812, 375]]) {
    await page.setViewportSize({ width: w, height: h });
    await gotoDoc(page, 'buttons');
    const m = await page.evaluate(() => {
      const hdr = document.querySelector('.doc-header').getBoundingClientRect();
      const sw = document.querySelector('.doc-header .theme-switch').getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        switchVisible: sw.width > 0 && sw.right <= hdr.right + 1 && sw.left >= hdr.left,
      };
    });
    expect(m, `${w}x${h}`).toEqual({ overflow: false, switchVisible: true });
  }
});

test('the landing page and the page templates use the theme switch too', async ({ page }) => {
  for (const path of ['/index.html', '/showcase.html', '/templates/index.html', '/templates/dashboard.html']) {
    await page.goto(path);
    /* the landing page's demo is a second switch, beside its accent swatches */
    await expect(page.locator('[data-theme-switch]'), path).toHaveCount(path === '/index.html' ? 2 : 1);
    await expect(page.locator('[data-theme-toggle]'), path).toHaveCount(0);
    await page.locator('[data-theme-switch] input[value="dark"]').first().check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  }
});
