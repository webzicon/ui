/*  Colour coverage. Every palette hue has a tint and a badge, and each
 *  badge's text keeps WCAG contrast against what it actually sits on: its own
 *  tint, composited over every surface a badge can land on, in all three
 *  themes, and the bare surface under the tinted recipe, which drops the
 *  fill. High contrast asks for 7:1. The highlight used for matched text
 *  (mark) is measured the same way. */

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/fixtures/colours.html';
const HUES = ['gray', 'slate', 'zinc', 'stone', 'red', 'rose', 'pink', 'fuchsia', 'purple', 'violet',
  'indigo', 'blue', 'sky', 'cyan', 'teal', 'emerald', 'green', 'lime', 'yellow', 'amber', 'orange'];
const SURFACES = ['--surface', '--surface-raised', '--surface-sunken'];

/* runs in the page: paint every badge on every surface and return the ratios */
function measure([hues, surfaces]) {
  const parse = (css) => { const n = css.match(/[\d.]+/g).map(Number); return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1]; };
  const over = (top, base) => [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3]));
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const stage = document.getElementById('stage');
  const out = [];
  for (const surface of surfaces) {
    const box = document.createElement('div');
    box.style.background = `var(${surface})`;
    stage.appendChild(box);
    const base = parse(getComputedStyle(box).backgroundColor);
    for (const hue of hues) {
      const badge = document.createElement('span');
      badge.className = `badge badge-${hue}`;
      badge.textContent = hue;
      box.appendChild(badge);
      const s = getComputedStyle(badge);
      const fill = over(parse(s.backgroundColor), base);
      out.push({ hue, surface, value: ratio(over(parse(s.color), fill), fill) });
    }
    box.remove();
  }
  return out;
}

for (const theme of ['light', 'dark', 'high-contrast']) {
  for (const recipe of ['flat', 'tinted']) {
    test(`every badge colour keeps its contrast in ${theme} under the ${recipe} recipe`, async ({ page }) => {
      await page.goto(FIXTURE);
      await page.evaluate(([t, r]) => {
        if (t !== 'light') document.documentElement.setAttribute('data-theme', t);
        document.documentElement.setAttribute('data-recipe', r);
      }, [theme, recipe]);
      const target = theme === 'high-contrast' ? 7 : 4.5;
      const results = await page.evaluate(measure, [HUES, SURFACES]);
      expect(results).toHaveLength(HUES.length * SURFACES.length);
      const failing = results.filter((r) => r.value < target).map((r) => `${r.hue} on ${r.surface}: ${r.value.toFixed(2)}:1`);
      expect(failing, `below ${target}:1`).toEqual([]);
    });
  }
}

test('recipes reach every badge colour through the shared knobs', async ({ page }) => {
  await page.goto(FIXTURE);
  const read = await page.evaluate(() => {
    const b = document.createElement('span');
    b.className = 'badge badge-teal';
    document.body.appendChild(b);
    const o = document.createElement('span');
    o.className = 'badge badge-orange badge-outline';
    document.body.appendChild(o);
    const at = (r) => {
      document.documentElement.setAttribute('data-recipe', r);
      const s = getComputedStyle(b);
      return { bg: s.backgroundColor, border: s.borderTopColor, text: s.color, outline: getComputedStyle(o).borderTopColor };
    };
    return { flat: at('flat'), raised: at('raised'), tinted: at('tinted') };
  });
  const alpha = (c) => { const n = c.match(/[\d.]+/g).map(Number); return n.length > 3 ? n[3] : 1; };
  /* flat: filled, no visible edge; an outlined badge gets a full-strength edge */
  expect(alpha(read.flat.bg)).toBe(1);
  expect(alpha(read.flat.border)).toBe(0);
  expect(alpha(read.flat.outline)).toBe(1);
  /* raised: a faint edge in the badge's own colour (22% of the tint text) */
  expect(alpha(read.raised.border)).toBeCloseTo(0.22, 2);
  /* tinted: the fill goes and the edge carries 45% of the colour */
  expect(alpha(read.tinted.bg)).toBe(0);
  expect(alpha(read.tinted.border)).toBeCloseTo(0.45, 2);
  /* the text colour never changes with the recipe */
  expect(read.raised.text).toBe(read.flat.text);
  expect(read.tinted.text).toBe(read.flat.text);
});

test('every hue has a tint pair defined in every theme', async ({ page }) => {
  await page.goto(FIXTURE);
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const missing = await page.evaluate(([t, hues]) => {
      if (t === 'light') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', t);
      const cs = getComputedStyle(document.documentElement);
      return hues.filter((h) => !cs.getPropertyValue(`--tint-${h}-bg`).trim() || !cs.getPropertyValue(`--tint-${h}-text`).trim());
    }, [theme, HUES]);
    expect(missing, theme).toEqual([]);
  }
});

test('matched text (mark) uses the highlight token and stays readable in every theme', async ({ page }) => {
  await page.goto(FIXTURE);
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const value = await page.evaluate((t) => {
      if (t === 'light') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', t);
      const parse = (css) => css.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const s = getComputedStyle(document.getElementById('hit'));
      const [a, b] = [lum(parse(s.color)), lum(parse(s.backgroundColor))].sort((p, q) => q - p);
      return (a + 0.05) / (b + 0.05);
    }, theme);
    expect(value, theme).toBeGreaterThanOrEqual(theme === 'high-contrast' ? 7 : 4.5);
  }
});
