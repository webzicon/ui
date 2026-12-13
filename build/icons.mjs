/*  Webzicon UI — icon build
 *  ---------------------------------------------------------------
 *  Maintainer-only build step. Reads icons/icons.json, takes each
 *  glyph from one of the pinned outline icon packages it names
 *  (Heroicons first, Lucide for the meanings Heroicons does not
 *  draw), and writes webzicon-icons.css: one class per icon that
 *  draws the glyph as a CSS mask filled with currentColor.
 *
 *  Why a mask and not inline SVG or a sprite: a mask needs no
 *  JavaScript and no markup beyond one element, so the same
 *  <span class="icon icon-table"> works in static HTML, Razor,
 *  Blazor and React; it takes the text color, so it follows the
 *  theme and every hover and disabled state for free; and it sizes
 *  with the font.
 *
 *  Every glyph is redrawn at one stroke width (STROKE below), so a
 *  Lucide icon (drawn for 2px) sits evenly beside a Heroicons one
 *  (drawn for 1.5px). Each source's own LICENSE file is copied into
 *  the stylesheet header verbatim, so the notices can never drift
 *  from what upstream ships.
 *
 *  Consumers never run this; the generated file is committed and
 *  CI fails if it drifts from a fresh build. Run with: npm run build
 */

import { readFileSync, writeFileSync, existsSync } from './fs.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { prefixCss } from './prefix.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const manifest = JSON.parse(readFileSync(path.join(root, 'icons', 'icons.json'), 'utf8'));

const STROKE = '1.5';

/* ----------  Sources  ---------- */

const sources = {};
for (const [key, src] of Object.entries(manifest.sources)) {
  const pkgDir = path.join(root, 'node_modules', src.package);
  const pkgFile = path.join(pkgDir, 'package.json');
  if (!existsSync(pkgFile)) throw new Error(`icons: ${src.package} is not installed. Run npm ci.`);
  const installed = JSON.parse(readFileSync(pkgFile, 'utf8')).version;
  if (installed !== src.version) {
    throw new Error(`icons: icons/icons.json pins ${src.package}@${src.version} but ${installed} is installed. Run npm ci, or update the pin and package.json together.`);
  }
  const license = readFileSync(path.join(pkgDir, 'LICENSE'), 'utf8').trim();
  sources[key] = { ...src, dir: path.join(pkgDir, ...src.set.split('/')), license, used: 0 };
}
if (!sources[manifest.defaultSource]) throw new Error(`icons: defaultSource "${manifest.defaultSource}" is not one of the sources`);

/* ----------  Validate the manifest  ---------- */

/* Size words are classes of their own (icon-sm and so on), so no icon may
   take one of them as its name. */
const RESERVED = new Set(['xs', 'text', 'sm', 'md', 'lg', 'xl']);
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

const errors = [];
const seen = new Set();
const icons = [];
for (const group of manifest.groups) {
  for (const icon of group.icons) {
    if (!NAME.test(icon.name)) errors.push(`"${icon.name}" is not a lower-case, hyphenated name`);
    if (RESERVED.has(icon.name)) errors.push(`"${icon.name}" is reserved for a size class`);
    if (seen.has(icon.name)) errors.push(`"${icon.name}" is listed twice`);
    if (!icon.label) errors.push(`"${icon.name}" has no label`);
    if ('mirror' in icon && icon.mirror !== true) errors.push(`"${icon.name}": mirror is true or left out`);
    seen.add(icon.name);
    const key = icon.source || manifest.defaultSource;
    const src = sources[key];
    if (!src) { errors.push(`"${icon.name}": source "${key}" is not one of the sources`); continue; }
    const file = path.join(src.dir, icon.from + '.svg');
    if (!existsSync(file)) { errors.push(`"${icon.name}": ${src.set}/${icon.from}.svg is not in ${src.package}@${src.version}`); continue; }
    src.used++;
    icons.push({ ...icon, source: key, group: group.title, svg: readFileSync(file, 'utf8') });
  }
}
if (errors.length) throw new Error('icons: ' + errors.join('\n       '));

/* ----------  Glyph to mask  ---------- */

/* The shapes outline icon sets draw with, and the attributes that carry
   geometry. Anything else in a source file (a <g>, <defs>, a gradient, a
   per-shape stroke override) means the file is not a plain outline glyph and
   the mask could draw the wrong thing, so the build stops rather than guess. */
const SHAPES = 'path|circle|rect|line|polyline|polygon|ellipse';
const GEOMETRY = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points']);
const IGNORED = new Set(['stroke-linecap', 'stroke-linejoin']); /* set once on the root */

function maskUrl(icon) {
  const shapeRe = new RegExp(`<(${SHAPES})\\b([^>]*?)\\/?>`, 'g');
  const leftover = icon.svg
    .replace(new RegExp(`<(${SHAPES})\\b[^>]*?\\/?>|<\\/(${SHAPES})>`, 'g'), '')
    .replace(/<!--[\s\S]*?-->|<\?xml[^>]*>|<svg\b[^>]*>|<\/svg>|\s+/g, '');
  const shapes = [...icon.svg.matchAll(shapeRe)];
  if (!shapes.length || leftover) throw new Error(`icons: "${icon.name}" (${icon.from}) is not a plain outline glyph`);
  const out = shapes.map(([, tag, attrText]) => {
    /* Attribute names include digits (x1, y2). Every character of the
       attribute text must be accounted for: an attribute this pattern failed
       to read would otherwise vanish silently, which is exactly how the first
       version of this script drew Lucide's line elements with no coordinates. */
    const ATTR = /([a-zA-Z][a-zA-Z0-9:-]*)="([^"]*)"/g;
    if (attrText.replace(ATTR, '').trim()) throw new Error(`icons: "${icon.name}" has a ${tag} with attributes the build cannot read: ${attrText.trim()}`);
    const attrs = [...attrText.matchAll(ATTR)];
    const kept = [];
    for (const [, name, value] of attrs) {
      if (GEOMETRY.has(name)) kept.push(`${name}='${value}'`);
      else if (name === 'fill') {
        /* A shape filled in the text color (Lucide's small dots) masks
           correctly as solid black; any other fill would not. */
        if (value === 'none') continue;
        if (value === 'currentColor') kept.push(`fill='black'`);
        else throw new Error(`icons: "${icon.name}" has a ${tag} filled with ${value}`);
      } else if (!IGNORED.has(name)) {
        throw new Error(`icons: "${icon.name}" has a ${tag} with an unexpected ${name} attribute`);
      }
    }
    /* Each shape needs the geometry that makes it visible; without it the
       browser draws nothing, or a stray dot from a round line cap at 0,0. */
    /* A line coordinate may legitimately be absent (SVG defaults it to 0), so
       a line only needs some coordinate; every other shape needs all of its
       defining attributes. */
    const REQUIRED = { path: ['d'], circle: ['r'], ellipse: ['rx', 'ry'], rect: ['width', 'height'], polyline: ['points'], polygon: ['points'] };
    const names = new Set(kept.map((k) => k.split('=')[0]));
    if (tag === 'line') {
      if (!['x1', 'y1', 'x2', 'y2'].some((a) => names.has(a))) throw new Error(`icons: "${icon.name}" has a line without coordinates`);
    } else {
      const missing = REQUIRED[tag].filter((a) => !names.has(a));
      if (missing.length) throw new Error(`icons: "${icon.name}" has a ${tag} without ${missing.join(', ')}`);
    }
    return `<${tag} ${kept.join(' ')}/>`;
  }).join('');
  /* A mask only reads alpha, so the stroke color is irrelevant as long as it
     is opaque. */
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='${STROKE}' stroke-linecap='round' stroke-linejoin='round'>${out}</svg>`;
  /* Only the characters that break a CSS url() or a data URI are escaped,
     which keeps the geometry readable in the generated file. */
  const encoded = svg.replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/"/g, '%22');
  return `url("data:image/svg+xml,${encoded}")`;
}

/* ----------  Stylesheet  ---------- */

const comment = (text) => text.split('\n').map((l) => (' *  ' + l).trimEnd()).join('\n');
const usedSources = Object.values(sources).filter((s) => s.used);

const notice = `/*  Webzicon UI — icons (webzicon-icons.css) v${version}
 *  GENERATED by build/icons.mjs from icons/icons.json. Do not edit.
 *
 *  Optional companion to webzicon-ui.css; link it after the main
 *  stylesheet. Usage:
 *      <span class="icon icon-table" aria-hidden="true"></span>
 *      <span class="icon icon-warning" role="img" aria-label="Warning"></span>
 *
 *  The glyphs come from these icon sets, redrawn at a ${STROKE}px stroke:
${usedSources.map((s) => ` *    ${s.package} ${s.version} (${s.set}), ${s.url}, ${s.license.split('\n')[0]}: ${s.used} icons`).join('\n')}
 *  Their license notices follow, copied verbatim from each package.
${usedSources.map((s) => ` *\n *  ----- ${s.package} ${s.version} -----\n *\n${comment(s.license)}`).join('\n')}
 */`;

/* Both stylesheets put their rules in the webzicon.icons cascade layer, so an
   application's own rules win over them as they do over webzicon-ui.css. The
   order statement repeats build/build.mjs's (keep the two identical), so the
   layer order holds even if this file loads before webzicon-ui.css. */
const LAYER_ORDER = '@layer webzicon.tokens, webzicon.base, webzicon.components, webzicon.icons, webzicon.utilities;';
const inIconLayer = (notice, body) => `${notice}\n\n${LAYER_ORDER}\n\n@layer webzicon.icons {\n${body.trim()}\n}\n`;

const base = `
/* ==========  BASE  ========== */

/* --icon-size is the one knob: set it on the icon or on any container. It is
   read with a fallback rather than declared here, so a value set on a
   container still reaches the icon. The default tracks the surrounding text,
   so an icon in a heading is larger than one in a table cell without anybody
   choosing a size. */
.icon {
  display: inline-block;
  flex-shrink: 0;
  width: var(--icon-size, 1.25em);
  height: var(--icon-size, 1.25em);
  vertical-align: -0.25em;
  background-color: currentcolor;
  mask: var(--icon-image) center / contain no-repeat;
}

/* ==========  INSIDE TOOLKIT COMPONENTS  ========== */

/* Containers that already lay their content out in a row with a gap get an
   icon sized for their text, so the markup inside them is only the icon. */
.btn .icon,
.menu-item .icon,
.tree-item .icon,
.breadcrumb .icon,
.dropdown-item .icon { --icon-size: 1rem; }

.btn-icon .icon,
.sidebar-link .icon,
.list-group-item .icon { --icon-size: 1.25rem; }

.btn-icon.btn-sm .icon { --icon-size: 1rem; }
.badge .icon { --icon-size: 0.875rem; }
/* a badge's icon steps with the badge's type: 12, 14 and 16px */
.badge-sm .icon { --icon-size: 0.75rem; }
.badge-lg .icon { --icon-size: 1rem; }
/* an avatar's badge holds an icon nearly as big as the badge (which the core
   stylesheet sizes by the avatar), even inside a list row or a button */
.avatar-badge .icon { --icon-size: calc(var(--avatar-badge, 1.125rem) * 0.78); }

/* a busy button (aria-busy="true") shows the core stylesheet's spinner in place
   of its leading icon; this layer comes after the components, so the icon
   is hidden here */
.btn[aria-busy="true"] > .icon:first-child { display: none; }

/* ==========  SIZES  ========== */

/* Doubled class so an explicit size beats the container defaults above. */
.icon.icon-xs { --icon-size: 0.75rem; }
/* body-text size: --text-sm, which body copy, buttons, badges and table cells use */
.icon.icon-text { --icon-size: 0.875rem; }
.icon.icon-sm { --icon-size: 1rem; }
.icon.icon-md { --icon-size: 1.25rem; }
.icon.icon-lg { --icon-size: 1.5rem; }
.icon.icon-xl { --icon-size: 2rem; }

/* ==========  FORCED COLORS AND PRINT  ========== */

/* Windows High Contrast replaces background colors with Canvas, which would
   paint a mask icon the same color as the page and make it vanish. Opting the
   icon out of that is not enough on its own: an opted-out element inherits its
   parent's original color, not the forced one, so the white icon in a primary
   button would stay white on a white High Contrast page. The system color is
   therefore named outright for each context. The highlighted states below
   already set a real HighlightText color of their own (they opt out too), so
   there currentcolor is correct. */
@media (forced-colors: active) {
  .icon {
    forced-color-adjust: none;
    background-color: CanvasText;
  }

  :is(button, select, [role="button"], .btn, .btn-icon, .menu-item, .tree-item) .icon { background-color: ButtonText; }
  a .icon { background-color: LinkText; }
  :is(:disabled, [aria-disabled="true"]) .icon { background-color: GrayText; }

  :is(.sidebar-link.active, .dropdown-item.is-active, .dropdown-item.selected, .theme-switch-option:has(input:checked), .segmented-option:has(input:checked)) .icon {
    background-color: currentcolor;
  }
}

/* Browsers drop background colors when printing unless told otherwise. */
@media print {
  .icon { print-color-adjust: exact; }
}

/* ==========  GLYPHS  ========== */
`;

let css = base;
let currentGroup = null;
for (const icon of icons) {
  if (icon.group !== currentGroup) {
    css += `\n/* ${icon.group} */\n`;
    currentGroup = icon.group;
  }
  css += `.icon-${icon.name} { --icon-image: ${maskUrl(icon)}; }\n`;
}

/* An icon that points along the line of text (back, forward, undo, send,
   sign in) points the other way when the text runs right to left, so it is
   mirrored there. Icons that show a thing rather than a direction, and media
   controls (play keeps pointing right in every language), stay as drawn. The
   individual scale property leaves transform free for an application's own
   rotation. Only this stylesheet mirrors: brand logos never do. */
const mirrored = icons.filter((i) => i.mirror);
css += `
/* ==========  RIGHT TO LEFT  ========== */

/* icons that point along the line of text ("mirror" in icons/icons.json)
   face the other way when it runs right to left */
:is(${mirrored.map((i) => `.icon-${i.name}`).join(', ')}):dir(rtl) { scale: -1 1; }
`;

/* A folder that has been opened shows open: a closed-folder icon inside
   any control marked aria-expanded="true" (a tree item, a disclosure
   button) draws folder-open instead, so the icon follows the state with no
   script and no second icon in the markup. */
const folderOpen = icons.find((i) => i.name === 'folder-open');
if (folderOpen) {
  css += `
/* ==========  OPEN FOLDERS  ========== */

/* a closed folder inside an expanded control draws open */
[aria-expanded="true"] > .icon-folder { --icon-image: ${maskUrl(folderOpen)}; }
`;
}

writeFileSync(path.join(root, 'webzicon-icons.css'), prefixCss(inIconLayer(notice, css), 'webzicon-icons.css'));
const kb = (Buffer.byteLength(css) / 1024).toFixed(1);
const bySource = usedSources.map((s) => `${s.used} from ${s.package}@${s.version}`).join(', ');
console.log(`webzicon-icons.css built (v${version}; ${icons.length} icons in ${manifest.groups.length} groups: ${bySource}; ${kb} KB).`);

/* ----------  The catalog  ---------- */
/* webzicon-icons.json lists every icon with its label, group and search
   keywords, so an application can enumerate the set, for an icon picker or a
   settings screen, without parsing the stylesheet. Keywords come from the
   name, the label, the group and the source artwork's own name (so "hammer"
   finds build and "globe" finds web), plus any "keywords" an entry in
   icons/icons.json adds. The library's script never fetches this file; the
   application imports or serves it. */
/* stop words, plus the artwork-variant suffixes that are not meanings */
const STOP = new Set(['a', 'an', 'and', 'or', 'of', 'the', 'to', 'for', 'in', 'on', 'off', 'is', 'no', 'not', 'with', 'by', 'from', 'alt', 'mark']);
const words = (text) => String(text).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
const catalog = {
  $description: 'Every icon in webzicon-icons.css: use the class "icon icon-<name>". Generated by build/icons.mjs from icons/icons.json; do not edit.',
  version,
  count: icons.length,
  groups: manifest.groups.map((group) => ({
    title: group.title,
    icons: icons.filter((i) => i.group === group.title).map((i) => ({
      name: i.name,
      label: i.label,
      ...(i.mirror ? { mirror: true } : {}),
      keywords: [...new Set([
        ...words(i.name), ...words(i.label), ...words(group.title), ...words(i.from), ...(i.keywords || []).flatMap(words),
      ])].filter((w) => w !== i.name),
    })),
  })),
};
writeFileSync(path.join(root, 'webzicon-icons.json'), JSON.stringify(catalog, null, 2) + '\n');
console.log(`webzicon-icons.json written (${icons.length} icons with labels and keywords).`);

/* ==========================================================================
   Brand logos: webzicon-brands.css
   ==========================================================================
   A separate, optional stylesheet, because brand logos are a different kind
   of icon: filled single-color marks, owned as trademarks, with usage
   guidelines of their own. The glyphs come from Simple Icons (pinned in
   icons/brands.json). Each brand gets a class used with the same .icon base,
   so sizing, color, containers and forced colors work exactly as they do
   for the line icons; the base rules are the same string as above, so the
   two files cannot drift apart.

   Color: monochrome in the text color by default. .brand-color applies the
   brand's official color only where it keeps 3:1 against every surface the
   theme paints content on (WCAG 1.4.11 for meaningful graphics), read from the generated
   webzicon-ui.css; elsewhere it falls back to the text color, so a
   near-black mark never vanishes in dark mode or a pale one in light mode. */

const brandManifest = JSON.parse(readFileSync(path.join(root, 'icons', 'brands.json'), 'utf8'));
const bsrc = brandManifest.source;
const siDir = path.join(root, 'node_modules', bsrc.package);
const siInstalled = JSON.parse(readFileSync(path.join(siDir, 'package.json'), 'utf8')).version;
if (siInstalled !== bsrc.version) {
  throw new Error(`icons: icons/brands.json pins ${bsrc.package}@${bsrc.version} but ${siInstalled} is installed. Run npm ci, or update the pin and package.json together.`);
}
const siModule = await import(pathToFileURL(path.join(siDir, 'index.mjs')).href);
const siBySlug = new Map(Object.values(siModule).filter((x) => x && x.slug).map((x) => [x.slug, x]));

/* resolve a custom property to a hex color inside one block of the
   generated stylesheet, following var() references through :root */
const uiCss = readFileSync(path.join(root, 'webzicon-ui.css'), 'utf8');
function blockOf(selector) {
  const at = uiCss.indexOf('\n' + selector + ' {');
  if (at < 0) throw new Error(`icons: ${selector} block not found in webzicon-ui.css`);
  return uiCss.slice(at, uiCss.indexOf('\n}', at));
}
const rootBlock = blockOf(':root');
function resolveColour(name, block) {
  for (let i = 0; i < 10; i++) {
    const pattern = new RegExp('\\s' + name + ':\\s*([^;]+);');
    const m = block.match(pattern) || rootBlock.match(pattern);
    if (!m) throw new Error(`icons: ${name} not found in webzicon-ui.css`);
    const v = m[1].trim();
    const ref = v.match(/^var\((--[\w-]+)\)$/);
    if (!ref) return v;
    name = ref[1];
  }
  throw new Error(`icons: could not resolve ${name}`);
}
/* every background a theme paints content on: the page, raised panels and
   cards, and sunken wells such as the docs workspace. An official color has
   to hold 3:1 on all of them, so the worst case decides. */
const SURFACE_TOKENS = ['--surface', '--surface-raised', '--surface-sunken'];
const darkBlock = blockOf('[data-theme="dark"]');
const surfaces = {
  light: SURFACE_TOKENS.map((t) => resolveColour(t, rootBlock)),
  dark: SURFACE_TOKENS.map((t) => resolveColour(t, darkBlock)),
};
for (const [k, list] of Object.entries(surfaces)) {
  for (const v of list) if (!/^#[0-9a-f]{3,6}$/i.test(v)) throw new Error(`icons: a ${k} surface resolved to ${v}, not a hex color`);
}
function luminance(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const allowed = new Set(brandManifest.allowedLicenses);
const excluded = new Map(brandManifest.excluded.brands.map((b) => [b.slug, b.reason]));
const brandErrors = [];
const brandSeen = new Set();
const brands = [];
for (const group of brandManifest.groups) {
  for (const entry of group.brands) {
    if (!NAME.test(entry.name)) brandErrors.push(`brand "${entry.name}" is not a lower-case, hyphenated name`);
    if (brandSeen.has(entry.name)) brandErrors.push(`brand "${entry.name}" is listed twice`);
    if ('wordmark' in entry && entry.wordmark !== true) brandErrors.push(`brand "${entry.name}": wordmark is true or left out`);
    if (excluded.has(entry.from)) brandErrors.push(`brand "${entry.name}" (${entry.from}) is excluded: ${excluded.get(entry.from)}`);
    brandSeen.add(entry.name);
    const si = siBySlug.get(entry.from);
    if (!si) { brandErrors.push(`brand "${entry.name}": ${entry.from} is not in ${bsrc.package}@${bsrc.version}`); continue; }
    const license = si.license ? si.license.type : 'CC0-1.0';
    if (!allowed.has(license)) brandErrors.push(`brand "${entry.name}" (${entry.from}) is licensed ${license}, which is not in allowedLicenses`);
    if (!si.path || /[^MmLlHhVvCcSsQqTtAaZz0-9.,\s-]/.test(si.path)) brandErrors.push(`brand "${entry.name}" has an unexpected path`);
    const hex = '#' + si.hex;
    brands.push({
      ...entry, group: group.title, title: si.title, path: si.path, hex, license,
      licenseUrl: si.license ? si.license.url : null, source: si.source, guidelines: si.guidelines || null,
      light: Math.min(...surfaces.light.map((c) => contrast(hex, c))) >= 3,
      dark: Math.min(...surfaces.dark.map((c) => contrast(hex, c))) >= 3,
    });
  }
}
if (brandErrors.length) throw new Error('icons: ' + brandErrors.join('\n       '));

function brandMask(b) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='black'><path d='${b.path}'/></svg>`;
  const encoded = svg.replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/"/g, '%22');
  return `url("data:image/svg+xml,${encoded}")`;
}

const credited = brands.filter((b) => b.license !== 'CC0-1.0');
const creditBlock = credited.length
  ? ' *\n *  Credits for icons under an attribution license:\n' + credited.map((b) => ` *    ${b.title} logo: ${b.source}, licensed ${b.license} (${b.licenseUrl})`).join('\n') + '\n'
  : '';
const brandNotice = `/*  Webzicon UI — brand logos (webzicon-brands.css) v${version}
 *  GENERATED by build/icons.mjs from icons/brands.json. Do not edit.
 *
 *  Optional companion to webzicon-ui.css. Usage:
 *      <span class="icon brand-github" role="img" aria-label="GitHub"></span>
 *      <span class="icon brand-github brand-color" aria-hidden="true"></span> GitHub
 *
 *  TRADEMARKS. Every logo in this file is a trademark of its owner. The
 *  drawings are provided as described below, but no right to use a brand is
 *  granted: follow each brand's own guidelines (listed on the Brand Logos
 *  page of the documentation), which usually allow an unaltered logo that
 *  links to the brand's own service and forbid implying endorsement.
 *
 *  The glyphs are ${bsrc.package} ${bsrc.version}, ${bsrc.url}. Simple Icons is
 *  released under CC0 1.0 Universal (public domain dedication); individual
 *  icons are CC0 unless credited below.
${creditBlock} */`;

let brandCss = base + `
/* ==========  OFFICIAL COLORS  ========== */

/* .brand-color uses the brand's color only where it keeps 3:1 against the
   theme's surface; --brand-light and --brand-dark are set per brand only
   when they pass, so anything else falls back to the text color. High
   contrast and forced colors always use the text color. */
@media not (forced-colors: active) {
  .icon.brand-color { background-color: var(--brand-light, currentcolor); }
  [data-theme="dark"] .icon.brand-color { background-color: var(--brand-dark, currentcolor); }
  [data-theme="high-contrast"] .icon.brand-color { background-color: currentcolor; }
}

/* ==========  LOGOS  ========== */
`;
let brandGroup = null;
for (const b of brands) {
  if (b.group !== brandGroup) { brandCss += `\n/* ${b.group} */\n`; brandGroup = b.group; }
  const vars = [`--icon-image: ${brandMask(b)};`];
  if (b.light) vars.push(`--brand-light: ${b.hex};`);
  if (b.dark) vars.push(`--brand-dark: ${b.hex};`);
  brandCss += `.brand-${b.name} { ${vars.join(' ')} }\n`;
}
writeFileSync(path.join(root, 'webzicon-brands.css'), prefixCss(inIconLayer(brandNotice, brandCss), 'webzicon-brands.css'));
const bkb = (Buffer.byteLength(brandCss) / 1024).toFixed(1);
const lightOk = brands.filter((b) => b.light).length;
const darkOk = brands.filter((b) => b.dark).length;
console.log(`webzicon-brands.css built (v${version}; ${brands.length} brands in ${brandManifest.groups.length} groups from ${bsrc.package}@${bsrc.version}; official color usable on ${lightOk} in light and ${darkOk} in dark; ${credited.length} credited; ${bkb} KB).`);
