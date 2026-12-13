/*  ============================================================
 *  build/prefix.mjs: vendor prefixes for the browser floor.
 *  ============================================================
 *  The sources are written in standard CSS only. A few properties still
 *  need a -webkit- twin at the stated floor (Chrome and Edge 111, Firefox
 *  121, Safari 16.4): mask before Chrome 120, user-select in Safari,
 *  backdrop-filter before Safari 18, and a handful more. Autoprefixer adds
 *  exactly those, from the "browserslist" field in package.json, and keeps
 *  every comment and the formatting of the readable files.
 *  ============================================================ */

import postcss from 'postcss';
import autoprefixer from 'autoprefixer';

const processor = postcss([autoprefixer({ cascade: false })]);

/* Synchronous: autoprefixer has no async work, so .css resolves at once. */
export function prefixCss(css, from = 'file.css') {
  const result = processor.process(css, { from, map: false });
  const out = result.css;
  const warnings = result.warnings();
  if (warnings.length) {
    throw new Error(`${from}: autoprefixer warnings:\n${warnings.map((w) => `  ${w.text}`).join('\n')}`);
  }
  return out;
}
