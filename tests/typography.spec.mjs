/*  Typography (the Typography docs page).
 *  --font-heading follows --font-sans until an app sets it, and the
 *  library's title classes and .prose headings read it; --text-body sets
 *  body text (14px by default). The reader's font choice (data-font, kept
 *  under webzicon-ui-font) beats the application's fonts, loads the
 *  Hyperlegible file only when picked, and is driven by a radio group or a
 *  select with data-font-control, like the text size control.
 */
import { test, expect } from '@playwright/test';

async function gotoDoc(page, slug) {
  await page.goto(`/docs/index.html?page=${slug}`);
  await page.locator(`body[data-page="${slug}"]`).waitFor();
}

const fontOf = (page, sel) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).fontFamily);

/* builds elements in the page from a small [tag, attributes, children] tree */
const build = (page, tree, parentSel) => page.evaluate(({ tree, parentSel }) => {
  const make = ([tag, attrs, kids]) => {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
    (kids || []).forEach((k) => el.append(typeof k === 'string' ? k : make(k)));
    return el;
  };
  const el = make(tree);
  document.querySelector(parentSel).appendChild(el);
  return el.id;
}, { tree, parentSel });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('--font-heading follows --font-sans, and titles and prose headings read it', async ({ page }) => {
  await gotoDoc(page, 'typography');
  const body = await fontOf(page, 'body');
  expect(await fontOf(page, '#doc-typ-specimen .card-title')).toBe(body);
  await build(page, ['div', { id: 'typ-probe', style: '--font-heading: Georgia, serif' }, [
    ['div', { class: 'card' }, [['div', { class: 'card-body' }, [['h3', { class: 'card-title' }, ['T']]]]]],
    ['div', { class: 'prose' }, [['h2', {}, ['H']], ['p', {}, ['P']]]],
  ]], '.doc-content');
  expect(await fontOf(page, '#typ-probe .card-title')).toBe('Georgia, serif');
  expect(await fontOf(page, '#typ-probe .prose h2')).toBe('Georgia, serif');
  expect(await fontOf(page, '#typ-probe .prose p')).toBe(body);
});

test('--text-body sets body text, 16px unless an app lowers it', async ({ page }) => {
  await gotoDoc(page, 'typography');
  const size = () => page.evaluate(() => getComputedStyle(document.body).fontSize);
  expect(await size()).toBe('16px');
  await page.evaluate(() => document.documentElement.style.setProperty('--text-body', 'var(--text-sm)'));
  expect(await size()).toBe('14px');
});

test('fields never show text under --control-text-min, and larger fields keep their size', async ({ page }) => {
  await page.goto('/templates/settings.html');
  await build(page, ['div', { id: 'typ-fields' }, [
    ['input', { class: 'form-input', 'aria-label': 'a' }],
    ['input', { class: 'form-input form-input-sm', 'aria-label': 'b' }],
    ['input', { class: 'form-input form-input-lg', 'aria-label': 'c' }],
    ['select', { class: 'form-select', 'aria-label': 'd' }, [['option', {}, ['One']]]],
    ['textarea', { class: 'form-textarea', 'aria-label': 'e' }],
  ]], 'body');
  const sizes = () => page.locator('#typ-fields > *').evaluateAll((els) => els.map((e) => getComputedStyle(e).fontSize));
  /* with a mouse the fields keep their dense sizes */
  expect(await sizes()).toEqual(['14px', '12px', '16px', '14px', '14px']);
  /* the floor a touch screen sets */
  await page.addStyleTag({ content: ':root { --control-text-min: var(--text-base); }' });
  expect(await sizes()).toEqual(['16px', '16px', '16px', '16px', '16px']);
});

test('a touch screen raises fields to 16px, so iOS Safari does not zoom', async ({ browser, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox has no mobile emulation');
  const ctx = await browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto('/templates/settings.html');
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  const field = page.locator('.form-input, .form-select').first();
  expect(parseFloat(await field.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  await ctx.close();
});

test('setFont stores and applies the reader font, which beats the application font', async ({ page }) => {
  await gotoDoc(page, 'typography');
  /* the application's own font, set the way an app would: a :root rule */
  await page.addStyleTag({ content: ':root { --font-sans: "Brand Sans", sans-serif; }' });
  expect(await fontOf(page, 'body')).toContain('Brand Sans');
  await page.evaluate(() => WebziconTheme.setFont('serif'));
  await expect(page.locator('html')).toHaveAttribute('data-font', 'serif');
  expect(await page.evaluate(() => localStorage.getItem('webzicon-ui-font'))).toBe('serif');
  /* the reader's choice wins over a font the application set on :root */
  expect(await fontOf(page, 'body')).toContain('ui-serif');
  expect(await page.evaluate(() => WebziconTheme.currentFont())).toBe('serif');
  expect(await page.evaluate(() => WebziconTheme.fonts)).toEqual(['system', 'serif', 'hyperlegible']);

  /* a font of the application's own is accepted; a malformed name is not */
  await page.evaluate(() => WebziconTheme.setFont('book'));
  await expect(page.locator('html')).toHaveAttribute('data-font', 'book');
  await page.evaluate(() => WebziconTheme.setFont('Bad Name'));
  await expect(page.locator('html')).toHaveAttribute('data-font', 'book');

  await page.evaluate(() => WebziconTheme.setFont('system'));
  await expect(page.locator('html')).not.toHaveAttribute('data-font', /.*/);
  expect(await page.evaluate(() => localStorage.getItem('webzicon-ui-font'))).toBeNull();
});

test('the choice is applied before first paint on the next page', async ({ page }) => {
  await gotoDoc(page, 'typography');
  await page.evaluate(() => WebziconTheme.setFont('hyperlegible'));
  await page.goto('/templates/settings.html');
  await expect(page.locator('html')).toHaveAttribute('data-font', 'hyperlegible');
  expect(await fontOf(page, 'body')).toContain('Atkinson Hyperlegible Next');
  await page.evaluate(() => WebziconTheme.setFont('system'));
});

test('the Hyperlegible file downloads only when someone picks it', async ({ page }) => {
  const fetched = [];
  page.on('request', (r) => { if (/atkinson-hyperlegible-next/.test(r.url())) fetched.push(r.url()); });
  await page.goto('/templates/settings.html');
  await page.waitForLoadState('networkidle');
  expect(fetched).toEqual([]);
  await page.evaluate(() => WebziconTheme.setFont('hyperlegible'));
  await expect.poll(() => page.evaluate(() => document.fonts.check('16px "Atkinson Hyperlegible Next"'))).toBe(true);
  expect(fetched.some((u) => /\/fonts\/atkinson-hyperlegible-next\.woff2$/.test(u))).toBe(true);
  await page.evaluate(() => WebziconTheme.setFont('system'));
});

test('the reading font and text size radios drive and follow the preferences', async ({ page }) => {
  await gotoDoc(page, 'typography');
  const fontGroup = page.locator('#typ-choose [data-font-control]');
  const sizeGroup = page.locator('#typ-choose [data-font-size-control]');
  await expect(fontGroup.locator('input[value="system"]')).toBeChecked();
  await expect(sizeGroup.locator('input[value="normal"]')).toBeChecked();

  await fontGroup.locator('label:has(input[value="hyperlegible"])').click();
  await expect(page.locator('html')).toHaveAttribute('data-font', 'hyperlegible');
  await sizeGroup.locator('label:has(input[value="large"])').click();
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');

  /* a change made elsewhere moves the radios too */
  await page.evaluate(() => { WebziconTheme.setFont('serif'); WebziconTheme.setFontSize('normal'); });
  await expect(fontGroup.locator('input[value="serif"]')).toBeChecked();
  await expect(sizeGroup.locator('input[value="normal"]')).toBeChecked();
  await page.evaluate(() => WebziconTheme.setFont('system'));
});

test('a select still works as either control', async ({ page }) => {
  await gotoDoc(page, 'typography');
  await build(page, ['div', { id: 'typ-select-host' }, [
    ['select', { id: 'typ-font-select', 'data-font-control': '', 'aria-label': 'Reading font' }, [
      ['option', { value: 'system' }, ['System']],
      ['option', { value: 'serif' }, ['Serif']],
    ]],
  ]], '.doc-content');
  await page.evaluate(() => WebziconUI.init(document.getElementById('typ-select-host')));
  await page.locator('#typ-font-select').selectOption('serif');
  await expect(page.locator('html')).toHaveAttribute('data-font', 'serif');
  await page.evaluate(() => WebziconTheme.setFont('system'));
  await expect(page.locator('#typ-font-select')).toHaveValue('system');
});

test('the page names the font, measures the scale, and its demos respond', async ({ page }) => {
  await gotoDoc(page, 'typography');
  await expect(page.locator('#doc-typ-detect')).toContainText('your device');
  await expect(page.locator('#doc-typ-scale [data-typ-token="--text-sm"] .doc-typ-scale-px')).toHaveText('14px');

  /* the size sample */
  await page.locator('#doc-typ-size label', { hasText: '24px' }).click();
  expect(await page.locator('#doc-typ-size-sample').evaluate((e) => getComputedStyle(e).fontSize)).toBe('24px');
  await expect(page.locator('#doc-typ-size-note')).toContainText('24px');

  /* body and heading fonts on the specimen */
  await page.locator('#doc-typ-body label:has(input[value="legible"])').click();
  expect(await fontOf(page, '#doc-typ-specimen p')).toContain('Atkinson Hyperlegible Next');
  expect(await fontOf(page, '#doc-typ-specimen td')).toContain('Atkinson Hyperlegible Next');
  expect(await fontOf(page, '#doc-typ-specimen .card-title')).toContain('Atkinson Hyperlegible Next');
  await page.locator('#doc-typ-body label:has(input[value=""])').click();
  await page.locator('#doc-typ-head label', { hasText: 'Serif' }).click();
  expect(await fontOf(page, '#doc-typ-specimen .card-title')).toContain('ui-serif');
  expect(await fontOf(page, '#doc-typ-specimen p')).not.toContain('ui-serif');

  /* 16px body text by default, 14px for a dense application */
  const boxText = () => page.locator('#doc-typ-bodybox p').first().evaluate((e) => getComputedStyle(e).fontSize);
  expect(await boxText()).toBe('16px');
  await page.locator('#doc-typ-body-size label', { hasText: '14px' }).click();
  expect(await boxText()).toBe('14px');

  /* the text spacing test grows the card and clips nothing */
  const box = page.locator('#doc-typ-spacing-box');
  const before = (await box.boundingBox()).height;
  await page.locator('label:has(#doc-typ-spacing)').click();
  expect((await box.boundingBox()).height).toBeGreaterThan(before);
  expect(await box.evaluate((el) => [...el.querySelectorAll('p, .card-title, .btn, .badge')]
    .every((n) => n.scrollWidth <= n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 1))).toBe(true);
});

test('the reading test ranks the fonts from passages read with understanding', async ({ page }) => {
  await gotoDoc(page, 'typography');
  /* a fake clock: each passage takes 20 seconds */
  await page.evaluate(() => { const real = performance.now.bind(performance); window.__off = 0; performance.now = () => real() + window.__off; });
  /* only the start button shows until the test begins */
  await expect(page.locator('#doc-typ-test-run')).toBeHidden();
  await expect(page.locator('#doc-typ-test-out')).toBeHidden();
  const RIGHT = ['30 days', 'Someone over eighteen', 'Twice a year', 'With the receipt or order email', 'After three paid orders', 'Nothing'];
  await page.click('#doc-typ-test-go');
  await expect(page.locator('#doc-typ-test-out')).toBeHidden();
  await expect(page.locator('#doc-typ-test-q')).toBeHidden();
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => { window.__off += 20000; });
    await page.click('#doc-typ-test-done');
    const labels = page.locator('#doc-typ-test-answers label');
    const texts = (await labels.allTextContents()).map((t) => t.trim());
    await labels.nth(texts.findIndex((t) => RIGHT.includes(t))).locator('input').check();
    await page.click('#doc-typ-test-next');
  }
  await expect(page.locator('#doc-typ-test-rows tr')).toHaveCount(3);
  await expect(page.locator('#doc-typ-test-summary')).toContainText('was your fastest');
  const fastest = (await page.locator('#doc-typ-test-summary').textContent()).split(' was your fastest')[0];
  await page.click('#doc-typ-test-use');
  expect(await page.evaluate(() => WebziconTheme.currentFont())).toBe(fastest.toLowerCase());
  await page.evaluate(() => WebziconTheme.setFont('system'));
});
