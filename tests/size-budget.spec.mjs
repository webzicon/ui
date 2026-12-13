/*  Size budget. Every shipped file has a gzipped-size limit, set a little
 *  above its size at 1.0.0, so
 *  growth is a decision someone makes by raising a number here, with a reason,
 *  rather than something that creeps in. Sizes are of the minified files,
 *  which is what a production page loads.
 *
 *  When to raise one: only when this test fails. A limit is not a cap on
 *  features; when new functionality pushes a file over, raise its limit by
 *  about half a kilobyte and note the reason beside it. If one
 *  file needs raising every release, look for something to trim or move to
 *  an optional package first. */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const manifest = JSON.parse(readFileSync(new URL('../build/packages.json', import.meta.url), 'utf8'));
const gzKB = (rel) => gzipSync(readFileSync(new URL(`../${rel}`, import.meta.url))).length / 1024;

/* limits in KB, gzipped */
const BUDGET = {
  'packages/webzicon-core.min.css': 32, /* 31.6 KB at 1.0.0 */
  'packages/webzicon-core.min.js': 22, /* 21.4 KB at 1.0.0 */
  'webzicon-ui.min.css': 59, /* 58.0 KB at 1.0.0 */
  'webzicon-ui.min.js': 76.5, /* 75.7 KB at 1.0.0 */
  'theme.min.js': 3, /* 2.6 KB at 1.0.0 */
  'webzicon-icons.min.css': 29, /* 28.8 KB at 1.0.0, 307 icons */
  'webzicon-brands.min.css': 41.5,
};
const PACKAGE_LIMIT = 13; /* any one optional package, CSS or JS; the largest at 1.0.0 is webzicon-forms.min.js, 12.9 KB */

test('core and the bundle stay within their size budgets', () => {
  const over = Object.entries(BUDGET)
    .map(([file, limit]) => ({ file, size: gzKB(file), limit }))
    .filter((r) => r.size > r.limit)
    .map((r) => `${r.file}: ${r.size.toFixed(1)} KB gzipped, budget ${r.limit} KB`);
  expect(over).toEqual([]);
});

test(`no optional package is larger than ${PACKAGE_LIMIT} KB gzipped`, () => {
  const over = [];
  for (const pkg of manifest.packages) {
    for (const kind of ['css', 'js']) {
      const has = kind === 'css' ? pkg.css.length || (pkg.tokens || []).length : pkg.js.length;
      if (!has) continue;
      const size = gzKB(`packages/webzicon-${pkg.id}.min.${kind}`);
      if (size > PACKAGE_LIMIT) over.push(`webzicon-${pkg.id}.min.${kind}: ${size.toFixed(1)} KB`);
    }
  }
  expect(over).toEqual([]);
});

test('a typical application (core only) loads well under a third of the old bundle', () => {
  const typical = gzKB('packages/webzicon-core.min.css') + gzKB('packages/webzicon-core.min.js') + gzKB('theme.min.js');
  expect(typical).toBeLessThan(56.5); /* 55.5 KB at 1.0.0 */
});
