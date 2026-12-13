/*  ============================================================
 *  build/system-dark.mjs: the dark theme from the system, with no script.
 *  ============================================================
 *  theme.js always writes data-theme on <html> (light included), so a page
 *  whose <html> has no data-theme at all is one without theme.js. For that
 *  page, every rule written for [data-theme="dark"] gets a twin inside
 *  @media (prefers-color-scheme: dark) that matches the bare root instead,
 *  so the stylesheet alone follows the system's dark setting.
 *
 *  The twin keeps the original's specificity, cascade layer and position:
 *  [data-theme="dark"] is (0,1,0), and so is :where(:root):not([data-theme]),
 *  and the twin is inserted right after its original. Whatever beat the
 *  dark rule when theme.js set the attribute beats the twin too.
 *  ============================================================ */

import postcss from 'postcss';

const DARK = '[data-theme="dark"]';
const BARE_ROOT = ':where(:root):not([data-theme])';
const QUERY = '(prefers-color-scheme: dark)';

function insideSystemQuery(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (p.type === 'atrule' && p.name === 'media' && p.params.includes('prefers-color-scheme')) return true;
  }
  return false;
}

export function addSystemDark(css, from = 'file.css') {
  const root = postcss.parse(css, { from });
  let twins = 0;
  root.walkRules((rule) => {
    if (!rule.selector.includes(DARK) || insideSystemQuery(rule)) return;
    /* only selectors that start at the root: a dark region nested inside a
       page is set by its own attribute, not by the system */
    const picked = rule.selectors.filter((s) => s.trim().startsWith(DARK));
    if (!picked.length) return;
    const twin = rule.clone({ selectors: picked.map((s) => BARE_ROOT + s.trim().slice(DARK.length)) });
    twin.raws.before = '\n  ';
    const media = postcss.atRule({ name: 'media', params: QUERY, raws: { between: ' ', after: '\n' } });
    media.raws.before = rule.raws.before;
    media.append(twin);
    rule.after(media);
    twins++;
  });
  return { css: root.toString(), twins };
}
