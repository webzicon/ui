/*  Cascade layers. Every library rule sits in a
 *  named @layer, so an application's own unlayered rules win over it whatever
 *  their specificity: an app class customizes a component, an element rule
 *  beats a class rule, and an app can show an element the library hides. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/cascade-layers.html';
const ORDER = ['webzicon.tokens', 'webzicon.base', 'webzicon.components', 'webzicon.icons', 'webzicon.utilities'];

test.beforeEach(async ({ page }) => {
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('Cascade layers fixture');
});

test('every stylesheet puts all of its rules in the webzicon layers, in one declared order', async ({ page }) => {
  const sheets = await page.evaluate(() => [...document.styleSheets]
    .filter((s) => s.href)
    .map((s) => ({
      file: s.href.split('/').pop(),
      kinds: [...new Set([...s.cssRules].map((r) => r.constructor.name))],
      order: [...s.cssRules].find((r) => r.constructor.name === 'CSSLayerStatementRule')?.nameList ?? [],
      blocks: [...s.cssRules].filter((r) => r.constructor.name === 'CSSLayerBlockRule').map((r) => r.name),
    })));
  expect(sheets.map((s) => s.file)).toEqual(['webzicon-ui.css', 'webzicon-icons.css']);
  for (const s of sheets) {
    /* nothing outside a layer except the order statement and @property */
    expect(s.kinds.filter((k) => !['CSSLayerStatementRule', 'CSSLayerBlockRule', 'CSSPropertyRule'].includes(k)), s.file).toEqual([]);
    expect([...s.order], s.file).toEqual(ORDER);
  }
  expect(sheets[0].blocks).toEqual(['webzicon.tokens', 'webzicon.base', 'webzicon.components', 'webzicon.utilities']);
  expect(sheets[1].blocks).toEqual(['webzicon.icons']);
});

test('an app class customizes a component, and an element rule beats a library class rule', async ({ page }) => {
  const order = await page.locator('#order').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { radius: cs.borderTopLeftRadius, bg: cs.backgroundColor };
  });
  expect(order.bg).toBe('rgb(1, 2, 3)');     /* .btn-order over .btn-primary */
  expect(order.radius).toBe('7px');          /* `button` over `.btn` */
  await expect(page.locator('#glyph')).toHaveCSS('width', '40px'); /* `span` over the icon layer's `.icon` */
});

test('.hidden needs no !important: it hides by default and an app rule can show the element', async ({ page }) => {
  await expect(page.locator('#still-hidden')).toBeHidden();
  await expect(page.locator('#shown')).toBeVisible();
  const important = await page.evaluate(() => {
    const sheet = [...document.styleSheets].find((s) => s.href && s.href.endsWith('webzicon-ui.css'));
    const utilities = [...sheet.cssRules].find((r) => r.name === 'webzicon.utilities');
    const rule = [...utilities.cssRules].find((r) => r.selectorText === '.hidden');
    return rule.style.getPropertyPriority('display');
  });
  expect(important).toBe('');
});
