/*  Webzicon UI — structural checks on the generated docs
 *  ---------------------------------------------------------------
 *  Some parts of a component only behave inside a particular container:
 *  .toolbar-separator draws nothing outside a .toolbar, and .page-header
 *  lays its children out in a row, so a breadcrumb dropped in beside the
 *  title lands beside it rather than above it. That last one shipped, and
 *  looked plausible enough in the markup to survive review.
 *
 *  These are containment rules only — deliberately narrow, because a check
 *  that cries wolf on a clean codebase is worse than no check. Everything
 *  here has to hold for every example on every page.
 */

import { parseMarkup } from './anatomy.mjs';

/* A part that only means something inside a particular container. The
   container may be named by a class or by the data attribute that creates
   it, and it may sit on the same element (.stat-card.card-body). */
const CONTAINED = {
  'card-body': ['card', 'stat-card'], 'card-header': ['card'], 'card-footer': ['card'],
  'card-title': ['card', 'flip-card-face'], 'card-subtitle': ['card', 'flip-card-face'],
  'toolbar-group': ['toolbar'], 'toolbar-separator': ['toolbar'], 'toolbar-spacer': ['toolbar'],
  'menu-item': ['menu-list'], 'menu-separator': ['menu-list'],
  'mega-col': ['mega-panel'], 'mega-link': ['mega-panel'], 'mega-heading': ['mega-panel'],
  'page-header-title': ['page-header'], 'page-header-meta': ['page-header'],
  'page-header-actions': ['page-header'],
  'list-group-item': ['list-group'], 'timeline-item': ['timeline'],
  'stepper-step': ['stepper'], 'summary-row': ['summary-list'],
  'tab-btn': ['tab-nav', 'pill-nav'], 'pill-btn': ['pill-nav', 'tab-nav'],
  'rating-star': ['rating'], 'rating-item': ['rating'],
  'splitter-pane': ['splitter', 'data-splitter'],
  'accordion-item': ['accordion'],
  'file-drop-input': ['file-drop'], 'chip-remove': ['chip'],
  'flip-card-face': ['flip-card'],
};

const tokensOf = (n) => [
  ...(n.attrs.class || '').split(/\s+/).filter(Boolean),
  ...Object.keys(n.attrs).filter((a) => a.startsWith('data-')),
];
const classesOf = (n) => (n.attrs.class || '').split(/\s+/).filter(Boolean);

export function structuralProblems(pages) {
  const problems = [];
  for (const [slug, html] of pages) {
    const tree = parseMarkup(html);
    const walk = (node, ancestors) => {
      for (const child of node.children) {
        const own = tokensOf(child);
        const scope = ancestors.concat(own); /* the container may be this element */
        for (const c of classesOf(child)) {
          const need = CONTAINED[c];
          if (need && !need.some((n) => scope.includes(n))) {
            problems.push(`${slug}: .${c} outside ${need.map((n) => (n.startsWith('data-') ? `[${n}]` : '.' + n)).join(' / ')}`);
          }
        }
        if (own.includes('page-header')) {
          const kids = child.children.filter((k) => k.tag !== 'script');
          const extra = kids.filter((k) => !classesOf(k).includes('page-header-actions'));
          if (extra.length > 1) {
            problems.push(`${slug}: .page-header has ${extra.length} children beside its actions `
              + `(${extra.map((k) => k.tag + (classesOf(k)[0] ? '.' + classesOf(k)[0] : '')).join(', ')}) `
              + '— wrap the title, meta and any breadcrumb in one block');
          }
        }
        walk(child, scope);
      }
    };
    walk(tree, []);
  }
  return [...new Set(problems)];
}
