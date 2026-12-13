import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { TEMPLATES } from '../build/templates.mjs';

/* The three pages outside the docs share one header (build/templates.mjs):
   the landing page, the templates gallery and the showcase. These tests cover
   what they add beyond the docs: the header and its phone menu, the landing
   page's live mock-up and scroll reveal, and the gallery's previews. */

const SITE_PAGES = ['/index.html', '/templates/index.html', '/showcase.html'];

/* The landing page and the gallery carry a live preview of every template,
   each loading its people photos. The header and footer tests below do not
   look at the previews, so they skip loading them: repeated loads of every
   template's photos ran the local file server out of open files. */
const skipPreviews = (page) => page.route(
  (url) => /\/templates\/(?!index\.html)[\w-]+\.html$/.test(url.pathname),
  (route) => route.abort(),
);

test('the site pages share one header with the wordmark and every section', async ({ page }) => {
  for (const path of SITE_PAGES) {
    await page.goto(path);
    const header = page.locator('.site-header');
    await expect(header, path).toHaveCount(1);
    await expect(header.locator('.site-mark'), path).toBeVisible();
    for (const label of ['Documentation', 'Templates', 'Showcase']) {
      await expect(header.locator('.navbar-link', { hasText: label }), `${path} ${label}`).toHaveCount(1);
    }
  }
  /* the current section is marked */
  await page.goto('/templates/index.html');
  await expect(page.locator('.site-header .navbar-link[aria-current="page"]')).toHaveText('Templates');
});

test('on a phone the header links open from the menu button, on one row with the controls', async ({ page }) => {
  await skipPreviews(page);
  /* 360 is the narrowest common phone: the wordmark steps aside for the mark */
  for (const [width, path] of [...SITE_PAGES.map((p) => [375, p]), [360, '/index.html']]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto(path);
    const toggle = page.locator('.site-header [data-navbar-toggle]');
    const brand = page.locator('.site-header .site-brand');
    const [t, b] = [await toggle.boundingBox(), await brand.boundingBox()];
    expect(Math.abs(t.y - b.y), `${path}: the menu button shares the brand's row`).toBeLessThan(16);
    await expect(page.locator('.site-header .navbar-nav')).toBeHidden();
    await toggle.click();
    await expect(page.locator('.site-header .navbar-nav')).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width);
  }
});

test('every site page offers the same display choices as the docs, and GitHub opens in a new tab with the external mark', async ({ page }) => {
  await skipPreviews(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of SITE_PAGES) {
    await page.goto(path);
    const header = page.locator('.site-header');
    for (const name of ['Button style', 'Text size', 'Accent color']) {
      await expect(header.getByRole('button', { name, exact: true }), `${path} ${name}`).toBeVisible();
    }
    await expect(header.locator('[data-theme-switch]'), path).toBeVisible();
    const gh = header.locator('.navbar-link', { hasText: 'GitHub' });
    await expect(gh, path).toHaveAttribute('target', '_blank');
    await expect(gh, path).toHaveAttribute('rel', /noopener/);
    await expect(gh, path).toHaveClass(/link-external/);
    await expect(gh, path).toHaveAccessibleName('GitHub (opens in new tab)');
    /* the mark is drawn, and the link keeps the navbar's color rather than
       taking the link color */
    expect(await gh.evaluate((a) => getComputedStyle(a, '::after').maskImage), path).toContain('svg');
    expect(await gh.evaluate((a) => getComputedStyle(a).color), path).toBe(
      await header.locator('.navbar-link', { hasText: 'Documentation' }).evaluate((a) => getComputedStyle(a).color));
  }
  /* the text size choice applies on the landing page and is remembered */
  await page.goto('/index.html');
  await page.locator('.site-header').getByRole('button', { name: 'Text size', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Large', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
  await page.evaluate(() => window.WebziconTheme.setFontSize('normal'));
});

test('the landing and gallery footers space their links apart and mark the ones that leave the site', async ({ page }) => {
  await skipPreviews(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const path of ['/index.html', '/templates/index.html']) {
    await page.goto(path);
    const links = page.locator('footer .footer-legal-links a');
    await expect(links, path).toHaveText(['Documentation', 'Changelog', 'Privacy', /^Source/, /^Contributing/, /^Security/]);
    const boxes = await links.evaluateAll((as) => as.map((a) => a.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right, top: Math.round(r.top) })));
    expect(new Set(boxes.map((b) => b.top)).size, path).toBe(1);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].left - boxes[i - 1].right, path).toBeGreaterThanOrEqual(15);
    for (const a of await page.locator('footer a[href^="https://"]').all()) {
      await expect(a, path).toHaveAttribute('target', '_blank');
      await expect(a, path).toHaveClass(/link-external/);
    }
  }
});

test('the landing page mock-up is a picture made of the real stylesheet', async ({ page }) => {
  await page.goto('/index.html');
  const window = page.locator('.lp-window');
  await expect(window).toBeVisible();
  /* inert and hidden from assistive technology: no tab stops, no reading order */
  await expect(window).toHaveAttribute('aria-hidden', 'true');
  expect(await window.evaluate((el) => el.inert)).toBe(true);
  /* it follows the accent, because it is library components on tokens */
  const fill = () => page.locator('.lp-window .btn-primary').evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.locator('.lp-demo [data-set-accent="blue"]').click();
  const blue = await fill();
  await page.locator('.lp-demo [data-set-accent="rose"]').click();
  await expect.poll(fill).not.toBe(blue);
  /* the templates are one click away */
  await expect(page.locator('a[href="templates/index.html"]').first()).toBeVisible();
  expect(await page.locator('.lp-tpl-card .card-title a[href^="templates/"]').count()).toBe(TEMPLATES.length + 1);
  /* each template card shows a small live preview that holds no focus and
     follows the page's theme, like the gallery's */
  const previews = page.locator('.lp-tpl-preview');
  await expect(previews).toHaveCount(TEMPLATES.length + 1);
  expect(await previews.first().evaluate((el) => el.inert)).toBe(true);
  await previews.first().scrollIntoViewIfNeeded();
  const frame = page.frameLocator('.lp-tpl-preview iframe').first();
  await expect(frame.locator('body')).toBeVisible();
  await page.locator('.lp-demo [data-theme-switch] label:has(input[value="dark"])').click();
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the landing install sample fits its panel without a sideways scroll', async ({ page }) => {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/index.html');
    const pre = page.locator('.lp-install pre');
    const fits = await pre.evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(fits, `the install sample should fit at ${width} px`).toBe(true);
  }
});

test('landing sections reveal as they scroll in, and all show at once with reduced motion', async ({ page }) => {
  await page.goto('/index.html');
  const last = page.locator('[data-reveal]').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveClass(/is-revealed/);
  await expect.poll(() => last.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/index.html');
  /* the duration tokens are zero, so nothing in the hero is left mid-fade */
  const hero = page.locator('.lp-hero h1');
  expect(await hero.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  const durations = await page.evaluate(() =>
    [...document.querySelectorAll('[data-reveal]')].map((el) => getComputedStyle(el).transitionDuration));
  /* the library's reduced-motion rule leaves 0.01 ms, which is instant */
  for (const d of durations) expect(d.split(',').every((v) => parseFloat(v) < 0.001)).toBe(true);
});

test('the templates gallery previews every template and follows the page theme', async ({ page }) => {
  await page.goto('/templates/index.html');
  const cards = page.locator('.tpl-card');
  await expect(cards).toHaveCount(TEMPLATES.length + 1);
  for (const t of [...TEMPLATES, { slug: 'starter' }]) {
    await expect(page.locator(`.tpl-card-title a[href="${t.slug}.html"]`), t.slug).toHaveCount(1);
  }
  /* each preview is scaled to its card and loads the real page; it is
     inert, so it holds no focus and the browser's Find skips its text */
  expect(await page.locator('.tpl-preview').first().evaluate((el) => el.inert)).toBe(true);
  const frame = page.frameLocator('.tpl-preview iframe').first();
  await expect(frame.locator('body')).toBeVisible();
  const scale = await page.locator('[data-preview-frame]').first()
    .evaluate((el) => parseFloat(el.style.getPropertyValue('--preview-scale')));
  expect(scale).toBeGreaterThan(0.1);
  expect(scale).toBeLessThan(1);

  /* switching this page's theme switches the previews too; light is the
     default, which theme.js marks by removing the attribute */
  await page.locator('.site-header [data-theme-switch] input[value="dark"]').check();
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('.site-header [data-theme-switch] input[value="light"]').check();
  /* a picked theme cross-fades; read it once it has landed */
  await expect(page.locator('html')).not.toHaveAttribute('data-theme-changing', /.*/);
  const parentTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await expect.poll(() => frame.locator('html').evaluate((el) => el.getAttribute('data-theme'))).toBe(parentTheme);
});

for (const theme of ['light', 'dark']) {
  test(`the templates gallery passes axe — ${theme}`, async ({ page }) => {
    await page.goto('/templates/index.html');
    await page.evaluate((t) => window.WebziconTheme.set(t), theme);
    const results = await new AxeBuilder({ page }).exclude('.tpl-preview').analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

/* Every page that scrolls carries Back to Top. On the window-scrolling pages
   it watches the window; in an App Shell (the docs and the templates) it
   watches the workspace and sticks to the bottom center of the workspace,
   clear of the drawers. Each one appears after 200 px and returns focus to
   #main. */
test('back to top appears on every scrolling page and returns to the start', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const path of ['/index.html', '/templates/index.html', '/showcase.html']) {
    await page.goto(path);
    const btt = page.locator('[data-back-to-top]');
    await expect(btt, path).toHaveClass(/hidden/);
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(btt, path).not.toHaveClass(/hidden/);
    await btt.click();
    await expect.poll(() => page.evaluate(() => window.scrollY), path).toBe(0);
    await expect(page.locator('#main'), path).toBeFocused();
  }

  const shells = ['/docs/index.html?page=buttons', ...TEMPLATES.map((t) => `/templates/${t.slug}.html`)];
  for (const path of shells) {
    await page.goto(path);
    if (path.startsWith('/docs/')) await page.locator('body[data-page="buttons"]').waitFor();
    const ws = page.locator('.shell-workspace');
    const btt = ws.locator('> [data-back-to-top]');
    await expect(btt, path).toHaveCount(1);
    const room = await ws.evaluate((el) => el.scrollHeight - el.clientHeight);
    if (room <= 200) continue; /* this page does not scroll far enough at this size */
    await ws.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect(btt, path).not.toHaveClass(/hidden/);
    /* inside the workspace's visible area, not over the left drawer */
    const [b, w] = await Promise.all([btt.boundingBox(), ws.boundingBox()]);
    expect(b.x, path).toBeGreaterThanOrEqual(w.x);
    expect(b.y + b.height, path).toBeLessThanOrEqual(w.y + w.height);
    await btt.click();
    await expect.poll(() => ws.evaluate((el) => el.scrollTop), path).toBe(0);
    await expect(page.locator('#main'), path).toBeFocused();
  }
});

/* A template opens by zooming out of its card: a cross-document view
   transition between the card's preview and the template page, both named
   tpl-zoom (site.css and site.js), and Back plays it in reverse. The names
   are recorded the moment each transition is ready, after site.js has run. */
test('opening a template zooms out of its card, and Back zooms back into it', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'cross-document view transitions are Chromium and Safari 18.2+');
  await page.addInitScript(() => {
    if (window.top !== window) return; /* not the gallery's preview frames */
    const log = (entry) => {
      const all = JSON.parse(sessionStorage.getItem('zoom-log') || '[]');
      all.push(entry);
      sessionStorage.setItem('zoom-log', JSON.stringify(all));
    };
    const named = () => [...document.querySelectorAll('[style*="view-transition-name"]')]
      .map((el) => (el.closest('.tpl-card') ? el.closest('.tpl-card').querySelector('.tpl-card-title').textContent.trim() : el.tagName));
    const record = (type, e) => log({
      type, page: location.pathname, transition: !!e.viewTransition, named: named(),
      root: getComputedStyle(document.documentElement).viewTransitionName,
    });
    /* the old page is gone before its transition is ready, so a page being
       left is recorded as it fires, by a listener added after site.js's */
    addEventListener('load', () => addEventListener('pageswap', (e) => record('pageswap', e)));
    /* a page arriving is recorded once its transition is ready */
    addEventListener('pagereveal', (e) => {
      if (!e.viewTransition) { record('pagereveal', e); return; }
      e.viewTransition.ready.then(() => record('pagereveal', e), () => {});
    });
  });
  await page.goto('/templates/index.html');
  await page.locator('.tpl-card-title a', { hasText: 'Record list' }).click();
  await page.waitForURL(/records/);
  /* the arrival is recorded once its transition is ready; going Back before
     then (a loaded machine) would cancel it, so wait for the record */
  const revealed = (re) => page.evaluate((src) => JSON.parse(sessionStorage.getItem('zoom-log') || '[]')
    .filter((l) => l.type === 'pagereveal' && new RegExp(src).test(l.page)).length, re.source);
  await expect.poll(() => revealed(/records/)).toBeGreaterThanOrEqual(1);
  await page.goBack();
  await page.waitForURL(/templates\/(index\.html)?$/);
  /* the gallery's first load and its return */
  await expect.poll(() => revealed(/templates\/(index\.html)?$/)).toBeGreaterThanOrEqual(2);
  const log = await page.evaluate(() => JSON.parse(sessionStorage.getItem('zoom-log')));
  const swapOut = log.find((l) => l.type === 'pageswap' && /templates\/(index\.html)?$/.test(l.page));
  const revealIn = log.find((l) => l.type === 'pagereveal' && /records/.test(l.page));
  const revealBack = log.filter((l) => l.type === 'pagereveal' && /templates\/(index\.html)?$/.test(l.page)).pop();
  /* leaving the gallery, only the clicked card is named */
  expect(swapOut).toMatchObject({ transition: true, named: ['Record list'] });
  /* the template page as a whole carries the name */
  expect(revealIn).toMatchObject({ transition: true, root: 'tpl-zoom' });
  /* back in the gallery, the same card takes it again */
  expect(revealBack).toMatchObject({ transition: true, named: ['Record list'] });
});

test('with reduced motion a template opens without the zoom', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'cross-document view transitions are Chromium and Safari 18.2+');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    addEventListener('pageswap', () => {
      sessionStorage.setItem('zoom-named', String(document.querySelectorAll('[data-preview-frame][style*="view-transition-name"]').length));
    });
  });
  await page.goto('/templates/index.html');
  await page.locator('.tpl-card-title a', { hasText: 'Record list' }).click();
  await page.waitForURL(/records/);
  expect(await page.evaluate(() => sessionStorage.getItem('zoom-named'))).toBe('0');
});
