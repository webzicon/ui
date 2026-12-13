/*  ============================================================
 *  Webzicon UI — size-scale extraction
 *  ============================================================
 *  Reads the size modifier classes out of src/components.css and
 *  renders the reference table on the Sizing page, so the table
 *  cannot drift from the stylesheet the way a hand-written one
 *  would. The coverage gate in docs.mjs then fails the build if a
 *  modifier exists with no note, or a note names a modifier that
 *  does not exist.
 *
 *  The scale is sm / (default) / lg. A component that carries only
 *  one side, or a size outside the scale, is a deliberate exception
 *  and has to say why in docs/src/size-notes.json — the point of
 *  the gate is that "I happened to need it here" stops being an
 *  invisible decision.
 *  ============================================================ */

/* Scale order, smallest first. Exported so messages about a mismatch read
   in the order a person thinks about sizes rather than alphabetically. */
export const SIZES = ['xs', 'sm', 'lg', 'xl'];

export const inScaleOrder = (sizes) =>
  [...sizes].sort((a, b) => SIZES.indexOf(a) - SIZES.indexOf(b)).join(' ');

/* A size modifier is a class whose last segment is one of the scale
   suffixes. Matching on the selector text alone would also pick up
   token names like --text-sm, so only class selectors are scanned. */
export function sizeModifiers(css) {
  /* strip comments first: prose about `.btn-sm` is not a declaration */
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found = new Map();
  for (const m of code.matchAll(/\.([a-z][a-z0-9-]*)-(xs|sm|lg|xl)\b/g)) {
    const base = m[1];
    const size = m[2];
    /* `.form-select-rich` is not a size; `.btn-sm` is. The suffix has to
       be the whole last segment, which the regex guarantees, but a base
       ending in a size word (there are none today) would be a false
       positive worth catching early. */
    if (SIZES.includes(base.split('-').pop())) continue;
    if (!found.has(base)) found.set(base, new Set());
    found.get(base).add(size);
  }
  return found;
}

/* Every modifier as a flat, sorted list of class names. */
export function modifierNames(css) {
  const out = [];
  for (const [base, sizes] of sizeModifiers(css)) {
    for (const size of sizes) out.push(`${base}-${size}`);
  }
  return out.sort();
}

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* Same attributes docs.js puts on the wrappers it creates at runtime.
   It skips a table that is already inside a .doc-table-scroll, so a
   generated wrapper has to carry them itself: the container scrolls
   horizontally, and a region only a pointer can scroll is unreachable
   by keyboard. */

/* The groups the table is read in. Every component that takes a size must
   be placed in one, so a new one is a decision, like its note. */
export const SIZE_GROUPS = [
  ['Controls', ['btn', 'form-input', 'form-select', 'form-textarea', 'form-checkbox', 'form-radio', 'switch',
    'multi-select', 'tag-input', 'pin-input', 'rating', 'file-drop', 'pagination', 'menu-list', 'form-legend']],
  ['Content and status', ['avatar', 'badge', 'icon-tile', 'meter', 'progress', 'progress-ring', 'spinner',
    'timeline', 'empty-state', 'prose']],
  ['Dialogs and panels', ['modal', 'drawer', 'popover-panel']],
  ['Layout', ['auto-grid', 'auto-columns', 'cluster', 'stack']],
];

/* One row per component: its name, the sizes it takes in scale order with
   the default in its place, and what the sizes mean. Absent sizes are simply
   not listed, so a one-sided scale reads at a glance without a grid of
   empty cells. */
export function sizeTable(css, notes) {
  const mods = sizeModifiers(css);
  const placed = new Set(SIZE_GROUPS.flatMap(([, list]) => list));
  const unplaced = [...mods.keys()].filter((b) => !placed.has(b));
  if (unplaced.length) throw new Error('sizes: place ' + unplaced.join(', ') + ' in a group in build/sizes.mjs (SIZE_GROUPS)');
  const row = (base) => {
    const sizes = mods.get(base);
    const order = ['xs', 'sm', '', 'lg', 'xl'].filter((size) => size === '' || sizes.has(size));
    const chips = order.map((size) => size
      ? `<code>.${escapeHtml(base)}-${size}</code>`
      : `<span class="doc-size-pair"><code>.${escapeHtml(base)}</code><span class="doc-size-default">default</span></span>`);
    return `        <tr>
          <th scope="row"><code>.${escapeHtml(base)}</code></th>
`
      + `          <td><span class="doc-size-chips">${chips.join(' ')}</span></td>
`
      + `          <td>${escapeHtml(notes[base] || '')}</td>
        </tr>`;
  };
  const groups = SIZE_GROUPS.map(([title, list]) => {
    const bases = list.filter((b) => mods.has(b));
    if (!bases.length) return '';
    return [
      '      <tbody>',
      `        <tr class="doc-size-group"><th colspan="3" scope="colgroup">${escapeHtml(title)}</th></tr>`,
      ...bases.map(row),
      '      </tbody>',
    ].join('\n');
  }).filter(Boolean);

  return [
    '  <div class="doc-table-scroll" tabindex="0" role="region" aria-label="Size scale by component">',
    '    <table class="doc-prop-table doc-size-table">',
    '      <thead>',
    '        <tr>',
    '          <th scope="col">Component</th>',
    '          <th scope="col">Sizes</th>',
    '          <th scope="col">What the sizes mean</th>',
    '        </tr>',
    '      </thead>',
    ...groups,
    '    </table>',
    '  </div>',
  ].join('\n');
}
