/*  ============================================================
 *  Webzicon UI — token tier classification
 *  ============================================================
 *  Sorts every custom property the stylesheet carries into the
 *  tier that decides whether a consumer may set it, and renders
 *  the two tables on the Design Tokens page.
 *
 *  The first three tiers are decided by where a property comes
 *  from, so they need no bookkeeping:
 *
 *    primitive   defined by tokens/primitives/ and only in :root
 *    semantic    defined by tokens/semantic/*.json, so it is
 *                restated by every theme
 *    component   defined or read inside src/components.css
 *
 *  Only the component tier needs a judgment — some of those are
 *  knobs the component is designed to be tuned with, and some are
 *  written by the component itself from an attribute or from its
 *  JavaScript. That judgment lives in docs/src/token-notes.json,
 *  and docs.mjs fails the build if it and the stylesheet disagree.
 *  ============================================================ */

/* Unanchored on purpose: a definition inside a single-line rule
   (`.rating-readonly { --rating-size: 1rem; }`) or inside a keyframe is still
   a definition, and anchoring to line start silently missed three of them --
   including one property that escaped classification altogether. A var()
   reference cannot false-positive here: `var(--x)` has no colon and
   `var(--x, y)` has a comma. */
const definitions = (css) =>
  new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));

/* A property read with a fallback is one the component expects to be unset:
   var(--rating-size, 1.5rem) is a knob with a default, not a missing token.
   The build's var() guard relies on the same distinction. */
const fallbackReads = (css) =>
  new Set([...css.matchAll(/var\(\s*(--[\w-]+)\s*,/g)].map((m) => m[1]));

export function classifyTokens({ light, dark, hc, components }) {
  const semantic = new Set([...definitions(dark), ...definitions(hc)]);
  const primitive = new Set([...definitions(light)].filter((p) => !semantic.has(p)));
  const component = new Set(
    [...definitions(components), ...fallbackReads(components)]
      .filter((p) => !semantic.has(p) && !primitive.has(p)),
  );
  return { primitive, semantic, component };
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* Same attributes docs.js puts on the wrappers it creates at runtime.
   It skips a table that is already inside a .doc-table-scroll, so a
   generated wrapper has to carry them itself: the container scrolls
   horizontally, and a region only a pointer can scroll is unreachable
   by keyboard. */

const TIERS = [
  {
    tier: 'Primitive',
    what: 'The raw scales: <code>--blue-600</code>, <code>--space-4</code>, <code>--text-sm</code>.',
    override: 'Rarely what you want',
    promise: 'Names are stable. A value may be adjusted in a minor release, because these are a palette rather than a contract. Override the semantic tier instead: it is the layer that decides what a color <em>means</em>.',
  },
  {
    tier: 'Semantic',
    what: 'What a component actually reads: <code>--color-primary</code>, <code>--surface</code>, <code>--border</code>.',
    override: 'Yes, this is the surface',
    promise: 'Stable within a major version. Renaming or removing one is a breaking change, because this is the layer every rebrand and every custom theme is written against.',
  },
  {
    tier: 'Component knob',
    what: 'A setting that belongs to one component: <code>--rating-size</code>, <code>--shell-left-width</code>.',
    override: 'Yes, on that component',
    promise: 'Stable within a major version. Set it on the component or any ancestor.',
  },
  {
    tier: 'Component internal',
    what: 'Written by the component itself, from an attribute or from its JavaScript.',
    override: 'No',
    promise: 'May be renamed or removed in any release. Setting one fights the component rather than configuring it.',
  },
];

export function tierTable(counts) {
  const rows = TIERS.map((t) => {
    const n = counts[t.tier];
    return `      <tr>
        <td><strong>${t.tier}</strong></td>
        <td>${n === undefined ? '' : n}</td>
        <td>${t.what}</td>
        <td>${t.override}</td>
        <td class="desc">${t.promise}</td>
      </tr>`;
  });
  return [
    '    <div class="doc-table-scroll" tabindex="0" role="region" aria-label="Token tiers">',
    '      <table class="doc-prop-table">',
    '        <thead><tr><th>Tier</th><th>Count</th><th>What it is</th><th>Override?</th><th>What we promise</th></tr></thead>',
    '        <tbody>',
    ...rows,
    '        </tbody>',
    '      </table>',
    '    </div>',
  ].join('\n');
}

/* Component-level properties only: the tier where the answer is a judgment
   rather than a consequence of where the property was defined.
 *
 *  Grouped by component, each group a closed <details>, because the full
 *  list runs to hundreds of rows. A family (a "-*" entry, such as the button
 *  recipe) is one row naming every property it covers, so its note is
 *  written once instead of once per property. Every property is still
 *  listed in a <code>, so nothing is hidden. The page script adds a filter. */
export function componentTokenTable(componentProps, notes, families = []) {
  const familyFor = (prop) => (notes[prop] ? null : families.find((f) => prop.startsWith(f.prefix)));
  const groups = new Map();
  for (const prop of [...componentProps].sort()) {
    const fam = familyFor(prop);
    const entry = notes[prop] || fam.entry;
    const key = entry.component;
    if (!groups.has(key)) groups.set(key, { rows: [], fams: new Map() });
    const g = groups.get(key);
    if (fam) {
      if (!g.fams.has(fam.prefix)) {
        const row = { family: fam.prefix + '*', props: [], entry };
        g.fams.set(fam.prefix, row);
        g.rows.push(row);
      }
      g.fams.get(fam.prefix).props.push(prop);
    } else {
      g.rows.push({ props: [prop], entry });
    }
  }
  const badge = (entry) => (entry.tier === 'internal'
    ? '<span class="badge badge-gray badge-sm">Internal</span>'
    : '<span class="badge badge-green badge-sm">Knob</span>');
  const blocks = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([component, g]) => {
    const count = g.rows.reduce((n, r) => n + r.props.length, 0);
    const knobs = g.rows.filter((r) => r.entry.tier !== 'internal').reduce((n, r) => n + r.props.length, 0);
    const rows = g.rows.map((r) => {
      const names = r.family
        ? `<span class="doc-knob-family"><code>${escapeHtml(r.family)}</code> <span class="doc-knob-covers">${r.props.length} properties</span></span>`
          + `<span class="doc-knob-list">${r.props.map((p) => `<code>${escapeHtml(p)}</code>`).join(' ')}</span>`
        : `<code>${escapeHtml(r.props[0])}</code>`;
      return `          <tr data-knob="${escapeHtml(r.props.join(' '))}">
            <td>${names}</td>
            <td>${badge(r.entry)}</td>
            <td class="desc">${escapeHtml(r.entry.note)}</td>
          </tr>`;
    });
    const more = knobs === 0 ? ', all internal' : knobs < count ? `, ${knobs} you may set` : '';
    return [
      `    <details class="doc-knob-group" data-component="${escapeHtml(component)}">`,
      `      <summary><span class="doc-knob-name">${escapeHtml(component)}</span>`
        + `<span class="doc-knob-count">${count} ${count === 1 ? 'property' : 'properties'}${more}</span></summary>`,
      `      <div class="doc-table-scroll" tabindex="0" role="region" aria-label="${escapeHtml(component)} custom properties">`,
      '        <table class="doc-prop-table doc-knob-table">',
      '          <thead><tr><th>Property</th><th>Public?</th><th>What it does</th></tr></thead>',
      '          <tbody>',
      ...rows,
      '          </tbody>',
      '        </table>',
      '      </div>',
      '    </details>',
    ].join('\n');
  });
  const total = [...componentProps].length;
  return [
    '    <div class="doc-knob-tools">',
    '      <div class="form-group">',
    '        <label class="form-label" for="doc-knob-filter">Find a property or component</label>',
    '        <input type="search" class="form-input form-input-sm" id="doc-knob-filter" placeholder="drawer, radius, --rating" autocomplete="off" aria-describedby="doc-knob-status">',
    '      </div>',
    '      <button type="button" class="btn btn-outline btn-sm" id="doc-knob-expand">Expand all</button>',
    `      <p class="doc-knob-status" id="doc-knob-status" role="status">${total} properties in ${groups.size} components.</p>`,
    '    </div>',
    '    <div class="doc-knob-groups" id="doc-knob-groups">',
    ...blocks,
    '    </div>',
  ].join('\n');
}
