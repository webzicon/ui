/*  Doubled lines at the edge of a docs example. An example card draws a line
 *  on every side of its preview: the header's rule above it and the card's
 *  border around it. A demo that runs edge to edge (a footer, a top bar, a
 *  table) and keeps its own border on one of those sides doubles the line
 *  into a 2px one, which is easy to miss in review. This walks every docs
 *  page at a phone and a desktop width and fails on any visible border that
 *  lands on one of the card's lines.
 */
import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../docs/pages/', import.meta.url);
const slugs = readdirSync(dir)
  .filter((f) => f.endsWith('.html') && readFileSync(new URL(f, dir), 'utf8').includes('class="doc-example-preview'))
  .map((f) => f.slice(0, -5));

for (const slug of slugs) {
  test(`no border doubles an example card's lines: ${slug}`, async ({ page }) => {
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/docs/index.html?page=${slug}`);
      await page.locator(`body[data-page="${slug}"]`).waitFor();
      const doubled = await page.evaluate(() => {
        const out = [];
        const drawn = (cs, side) => parseFloat(cs[`border${side}Width`]) > 0
          && cs[`border${side}Style`] !== 'none'
          && !/rgba\(.*, 0\)$/.test(cs[`border${side}Color`]);
        for (const ex of document.querySelectorAll('.doc-example')) {
          const header = ex.querySelector(':scope > .doc-example-header');
          const preview = ex.querySelector(':scope > .doc-example-preview');
          if (!header || !preview || !preview.offsetParent) continue;
          const h = header.getBoundingClientRect();
          const c = ex.getBoundingClientRect();
          const title = header.querySelector('.doc-example-title')?.textContent.trim();
          for (const el of preview.querySelectorAll('*')) {
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) continue;
            const cs = getComputedStyle(el);
            if (cs.visibility === 'hidden') continue;
            const name = `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : ''}`;
            const near = (a, b) => Math.abs(a - b) < 1.5;
            if (drawn(cs, 'Top') && near(r.top, h.bottom)) out.push(`"${title}": ${name} top, under the header's rule`);
            if (drawn(cs, 'Bottom') && near(r.bottom, c.bottom - 1)) out.push(`"${title}": ${name} bottom, on the card's border`);
            if (drawn(cs, 'Left') && near(r.left, c.left + 1)) out.push(`"${title}": ${name} left, on the card's border`);
            if (drawn(cs, 'Right') && near(r.right, c.right - 1)) out.push(`"${title}": ${name} right, on the card's border`);
          }
        }
        return out;
      });
      expect(doubled, `at ${width}px`).toEqual([]);
    }
  });
}
