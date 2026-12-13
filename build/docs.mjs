/*  Webzicon UI — docs build
 *  ---------------------------------------------------------------
 *  Generates the single-page documentation app in docs/ from:
 *    docs/src/shell.html      the app shell ({{VERSION}}, {{NAV}} placeholders)
 *    docs/src/landing.html    the site landing page, emitted to /index.html
 *    docs/src/site.js         shared chrome for landing + showcase, emitted to /site.js
 *    docs/src/manifest.json   nav groups + page slugs/titles
 *    docs/src/pages/*.html    per-page content fragments
 *
 *  Output: docs/index.html (the only full document — App Shell + both nav
 *  views) and docs/pages/<slug>.html content fragments that docs.js fetches
 *  into the workspace (?page=<slug> routes; cross-page links are rewritten
 *  to routes at build time). The per-page "On this page" TOC is built at
 *  runtime by the library's In-Page Nav component (docs.js wires it after
 *  each page load). Run via `npm run build`.
 */

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from './fs.mjs';
import { extractApi, namespacesFor } from './api.mjs';
import { anatomyOf, libraryClasses, countParts, parseMarkup } from './anatomy.mjs';
import { structuralProblems } from './structure.mjs';
import { sizeModifiers, sizeTable, inScaleOrder } from './sizes.mjs';
import { classifyTokens, tierTable, componentTokenTable } from './tokens.mjs';
import { buildSearchIndex } from './search.mjs';
import { britishForms } from './spelling.mjs';
import { renderChangelog } from './changelog.mjs';
import { packageData } from './package-data.mjs';
import { TEMPLATES, TEMPLATE_KINDS, renderTemplate, renderTemplateDownload, renderGallery, siteHeader, siteFooter, SITE_HEADER_CSS, BACK_TO_TEMPLATES } from './templates.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'docs', 'src');
const outDir = path.join(root, 'docs');

/* The repository address lives once, in package.json's repository field. */
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const repoUrl = pkg.repository.url.replace('git+', '').replace(/[.]git$/, '');
/* jsDelivr serves a tagged release straight from the GitHub repository. */
const cdnUrl = repoUrl.replace('https://github.com/', 'https://cdn.jsdelivr.net/gh/') + '@v' + pkg.version;
const manifest = JSON.parse(readFileSync(path.join(srcDir, 'manifest.json'), 'utf8'));
const shell = readFileSync(path.join(srcDir, 'shell.html'), 'utf8');

const byTitle = (a, b) => a.title.localeCompare(b.title);
/* The number the introduction quotes: one page per documented component,
   which is every page outside the reading path ("Getting Started"), theming
   and customization, and the guides. Counted here so the figure cannot drift from the manifest. */
/* The groups read as guidance rather than as one page per component: they
   keep their own order and stay pinned in both nav views, are left out of
   the component count, and are not held to the component page sections. */
const READING_GROUPS = ['Getting Started', 'Theming & Customization', 'Guides'];
/* Reading order, the order the sidebar's Grouped view shows: the reading
   groups as the manifest lists them, the component groups alphabetized
   inside each, so Previous and Next always lead to the neighbors in the
   sidebar. Each page keeps the group it came from: the pager names it, so
   moving on from the last page of a group reads as a change of subject
   rather than an arbitrary jump. */
const pages = manifest.groups.flatMap((g) =>
  (READING_GROUPS.includes(g.title) ? g.pages : [...g.pages].sort(byTitle)).map((p) => ({ ...p, group: g.title })));
const componentPageCount = manifest.groups
  .filter((g) => !READING_GROUPS.includes(g.title))
  .reduce((n, g) => n + g.pages.length, 0);

/* ----------  CSS-only vs JS classification  ---------- */
/* The line under each page title says what the page's component needs, not
   what the page's examples happen to run: a task list is CSS even when its
   demo raises a toast, and an empty state is CSS even when one example holds
   a copy button. Derived, not declared. webzicon-ui.js's init() is the
   registry of auto-init hooks, the delegated attributes (data-copy,
   data-wz-dismiss) come from the API scan, and every imperative API is
   WebziconUI.*. Each of those has an owner: the component page whose live
   examples use it most, or the pages docs/src/script-homes.json names when
   that guess is wrong or a behavior is shared (dismiss belongs to alerts,
   callouts, banners and filter chips alike). A page counts only what it owns,
   plus what the manifest's "jsUses" adds for a component built on another
   one's script (a drawer opens through the modal script). The same owned set
   decides which JavaScript reference blocks the page shows. theme.js is a
   separate script (theme picker, font-size control) that only the theming
   and setup pages need. A manifest page may still override with "js":
   "optional" (works without JS, enhanced with it), and "jsNote" adds a
   clause to the badge line about the component itself. */

const uiSource = readFileSync(path.join(root, 'webzicon-ui.js'), 'utf8');
/* Read once, early: the classification below needs the delegated
   attributes (data-copy, data-wz-dismiss), which no init hook names. */
const api = extractApi(uiSource);
const delegatedKeys = [...api.namespaces.values()].filter((ns) => ns.delegated).map((ns) => ns.name);

const initStart = uiSource.indexOf('function init(root)');
const initEnd = uiSource.indexOf("if (document.readyState === 'loading')", initStart);
if (initStart === -1 || initEnd === -1) throw new Error('could not locate init() in webzicon-ui.js');
/* Each hook keeps its whole selector, so table[data-selectable] matches a
   table, input[data-select-all] an input and .rating-readonly[data-value] a
   read-only rating, rather than any element carrying the attribute. It is
   reported by its attribute (or its class when it has none). */
const hooks = [...uiSource.slice(initStart, initEnd).matchAll(/querySelectorAll\('([^']+)'\)/g)]
  .flatMap((m) => m[1].split(',').map((sel) => sel.trim()))
  .map((sel) => {
    const attrs = [...sel.matchAll(/\[(data-[\w-]+)/g)].map((m) => m[1]);
    const classes = [...sel.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
    const tag = (sel.match(/^[a-z][\w-]*/) || [null])[0];
    if (!attrs.length && !classes.length) throw new Error(`init() hook "${sel}" names neither an attribute nor a class`);
    return { sel, tag, attrs, classes, key: attrs[0] || '.' + classes[0] };
  });

/* A guide teaches the library as a whole rather than one component: every
   page in the Guides group, and a page elsewhere marked "guide": true in the
   manifest (the Starter Page sits under Getting Started but is one). */
const isGuide = (page) => page.group === 'Guides' || page.guide === true;
const isComponentPage = (page) => !READING_GROUPS.includes(page.group);

/* Every script hook and API a page's live examples use, with a count. Only
   live code counts: a page showing `class="tab-nav"` in a code sample is not
   using tabs, which is how documenting counts on tabs once turned the Badges
   page into one that claimed to require JavaScript. Every opening tag is
   read, including those a demo script writes in a string. */
function scriptUses(content) {
  const scanned = content
    .replace(/<pre[\s\S]*?<\/pre>/g, '')
    .replace(/<code>[\s\S]*?<\/code>/g, '');
  const counts = new Map();
  const add = (key) => counts.set(key, (counts.get(key) || 0) + 1);
  for (const t of scanned.matchAll(/<([a-zA-Z][\w-]*)(\s[^<>]*)?>/g)) {
    const tag = t[1].toLowerCase();
    const attrs = new Map();
    for (const m of (t[2] || '').matchAll(/([:@a-zA-Z_][\w:-]*)(?:\s*=\s*"([^"]*)")?/g)) {
      attrs.set(m[1].toLowerCase(), m[2] === undefined ? '' : m[2]);
    }
    const cls = (attrs.get('class') || '').split(/\s+/);
    for (const h of hooks) {
      if ((!h.tag || h.tag === tag) && h.classes.every((c) => cls.includes(c)) && h.attrs.every((a) => attrs.has(a))) add(h.key);
    }
    for (const key of delegatedKeys) if (attrs.has(key)) add(key);
  }
  for (const m of scanned.matchAll(/WebziconUI\.([a-zA-Z]+)/g)) add('WebziconUI.' + m[1]);
  if (/\b(openModal|closeModal)\(/.test(content)) add('WebziconUI.modal');
  if (/docDemoValidate\(/.test(content)) add('WebziconUI.errorSummary');
  return counts;
}

const pageSource = new Map(pages.map((page) => [page.slug, readFileSync(path.join(srcDir, 'pages', page.slug + '.html'), 'utf8')]));
const pageUses = new Map(pages.filter((page) => !isGuide(page)).map((page) => [page.slug, scriptUses(pageSource.get(page.slug))]));

/* Who owns each hook: the pinned pages, or else the component page that uses
   it most (any page, if no component page does). A tie is not guessed: the
   build stops and asks for a pin. */
const scriptHomes = JSON.parse(readFileSync(path.join(srcDir, 'script-homes.json'), 'utf8'));
const scriptOwners = new Map();
{
  const usedKeys = new Set([...pageUses.values()].flatMap((m) => [...m.keys()]));
  for (const [key, slugs] of Object.entries(scriptHomes.owners)) {
    if (!usedKeys.has(key)) throw new Error(`script-homes: "${key}" is pinned but no page's examples use it`);
    for (const slug of slugs) if (!pages.some((p) => p.slug === slug)) throw new Error(`script-homes: "${key}" is pinned to unknown page "${slug}"`);
  }
  for (const key of usedKeys) {
    if (scriptHomes.owners[key]) { scriptOwners.set(key, new Set(scriptHomes.owners[key])); continue; }
    let ranked = pages.filter((p) => pageUses.has(p.slug) && pageUses.get(p.slug).has(key))
      .map((p) => ({ slug: p.slug, component: isComponentPage(p), n: pageUses.get(p.slug).get(key) }));
    if (ranked.some((r) => r.component)) ranked = ranked.filter((r) => r.component);
    ranked.sort((x, y) => y.n - x.n);
    if (ranked.length > 1 && ranked[0].n === ranked[1].n) {
      throw new Error(`script-homes: "${key}" is used as often on ${ranked[0].slug} as on ${ranked[1].slug}; pin its owner in docs/src/script-homes.json`);
    }
    scriptOwners.set(key, new Set([ranked[0].slug]));
  }
}

function classify(page) {
  /* A guide teaches the library as a whole and runs no demos, so the code it
     shows (an interop module that names openModal, say) must not mark it as
     needing the script. It files with Getting Started, as "css". */
  if (isGuide(page)) return { tier: 'css', used: [], theme: false };
  const used = new Set([...pageUses.get(page.slug).keys()].filter((key) => scriptOwners.get(key).has(page.slug)));
  /* hooks the scan cannot see, or another component's script this one is
     built on, named in the manifest */
  for (const u of page.jsUses || []) used.add(u);
  const theme = !isComponentPage(page)
    && /WebziconTheme\.|data-theme-picker|data-theme-switch|data-theme-cycle|data-motion-switch|data-font-size-control/.test(pageSource.get(page.slug));
  const tier = page.js || (theme ? 'theme' : (used.size ? 'js' : 'css'));
  return { tier, used: [...used].sort(), theme };
}

const TIER_LABEL = {
  css: 'CSS only',
  js: 'Requires webzicon-ui.js',
  theme: 'Requires theme.js',
  optional: 'JS optional',
};
const TIER_BADGE = { css: 'badge-green', js: 'badge-blue', theme: 'badge-violet', optional: 'badge-gray' };

function requiresLine(info, page) {
  const uses = info.used.map((u) => `<code>${u}</code>`).join(', ');
  let text;
  if (info.tier === 'css') text = 'Link <code>webzicon-ui.css</code> — no JavaScript involved.';
  else if (info.tier === 'optional') text = uses ? `Works with the stylesheet alone; <code>webzicon-ui.js</code> adds ${uses}.` : 'Works with the stylesheet alone.';
  else if (info.tier === 'theme') text = `Needs <code>theme.js</code>${info.used.length ? ` and <code>webzicon-ui.js</code> (${uses})` : ''}.`;
  else text = uses ? `Needs <code>webzicon-ui.js</code> for ${uses}.` : 'Needs <code>webzicon-ui.js</code>.';
  if (page.jsNote) text += ' ' + page.jsNote;
  return `<p class="doc-requires"><span class="badge ${TIER_BADGE[info.tier]}">${TIER_LABEL[info.tier]}</span><span>${text}</span></p>` + packageLine(page);
}

/* Which package holds the page's component, for an app that loads core plus
   only the packages it needs instead of the whole bundle. The manifest names
   the package ("package") and any others a few of the page's variants come
   from ("alsoUses"); a page naming neither is core. */
function packageLine(page) {
  const known = new Map(packageManifest.packages.map((p) => [p.id, p]));
  const link = (id) => {
    if (!known.has(id)) throw new Error(`manifest: ${page.slug} names unknown package "${id}"`);
    return `<a href="?page=packages#pkg-${id}">${known.get(id).title}</a> (<code>webzicon-${id}</code>)`;
  };
  const also = (page.alsoUses || []).filter((id) => id !== page.package);
  let text;
  if (page.package) {
    const needs = known.get(page.package) && known.get(page.package).requires;
    text = `In the ${link(page.package)} package${needs ? `, which needs ${needs.map(link).join(' and ')} loaded first` : ''}.`;
  } else {
    text = 'In core.';
  }
  if (also.length) text += ` Some variants on this page come from ${also.map(link).join(' and ')}.`;
  return `<p class="doc-package"><span class="badge badge-gray">Package</span><span>${text} The all-in-one <code>webzicon-ui</code> bundle has everything.</span></p>`;
}

/* classify every page up front (the nav needs the tiers) */
const pageInfo = new Map(pages.map((page) => [page.slug, classify(page)]));

/* Nav links are SPA routes (?page=slug); docs.js sets the active state at
   runtime, since the shell is built once for every page. data-slug names the
   page whatever form the href takes: the stage script rewrites the hrefs to
   static <slug>.html files for the published site. */
function navLinks(list) {
  return list
    .map((p) => {
      /* the reading groups (Getting Started, Theming, Guides) are about using
         the library, not one component: no pill, and the sidebar's Without JS /
         Needs JS filter, which is about components, leaves them out */
      /* a nav entry may lack its group, so read it from the page's full record */
      const full = pages.find((x) => x.slug === p.slug) || p;
      const tier = isComponentPage(full) ? pageInfo.get(p.slug).tier : 'reading';
      /* a filled pill where the component needs the script, an outlined
         one where the script only adds extras; the words say the same to a
         screen reader, since a generic span's aria-label is not read */
      const pill = tier === 'js' || tier === 'theme'
        ? '<span class="nav-badge" aria-hidden="true">JS</span><span class="sr-only">, needs JavaScript</span>'
        : tier === 'optional'
          ? '<span class="nav-badge nav-badge-optional" aria-hidden="true">JS</span><span class="sr-only">, JavaScript optional</span>'
          : '';
      return `      <a href="?page=${p.slug}" class="doc-nav-link" data-slug="${p.slug}" data-tier="${tier}" data-title="${p.title}">${p.title}${pill}</a>`;
    })
    .join('\n');
}

/* Heroicons (outline) for the group headings — keyed by manifest group
   title; anything unlisted gets the folder. */
const NAV_ICONS = {
  'Getting Started': 'M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25',
  'Guides': 'M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18',
  'Theming & Customization': 'M4.098 19.902a3.75 3.75 0 0 0 5.304 0l6.401-6.402M6.75 21A3.75 3.75 0 0 1 3 17.25V4.125C3 3.504 3.504 3 4.125 3h5.25c.621 0 1.125.504 1.125 1.125v4.072M6.75 21a3.75 3.75 0 0 0 3.75-3.75V8.197M6.75 21h13.125c.621 0 1.125-.504 1.125-1.125v-5.25c0-.621-.504-1.125-1.125-1.125h-4.072M10.5 8.197l2.88-2.88c.438-.439 1.15-.439 1.59 0l3.712 3.713c.44.44.44 1.152 0 1.59l-2.879 2.88M6.75 17.25h.008v.008H6.75v-.008Z',
  'Layout': 'M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z',
  'Actions': 'M15.042 21.672 13.684 16.6m0 0-2.51 2.225.569-9.47 5.227 7.917-3.286-.672ZM12 2.25V4.5m5.834.166-1.591 1.591M20.25 10.5H18M7.757 14.743l-1.59 1.59M6 10.5H3.75m4.007-4.243-1.59-1.59',
  'Overlays': 'M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 0 0-2.25 2.25v6',
  'Data Display': 'M3.375 19.5h17.25m-17.25 0a1.125 1.125 0 0 1-1.125-1.125M3.375 19.5h7.5c.621 0 1.125-.504 1.125-1.125m-9.75 0V5.625m0 12.75v-1.5c0-.621.504-1.125 1.125-1.125m18.375 2.625V5.625m0 12.75c0 .621-.504 1.125-1.125 1.125m1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125m0 3.75h-7.5A1.125 1.125 0 0 1 12 18.375m9.75-12.75c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125m19.5 0v1.5c0 .621-.504 1.125-1.125 1.125M2.25 5.625v1.5c0 .621.504 1.125 1.125 1.125m0 0h17.25m-17.25 0h7.5c.621 0 1.125.504 1.125 1.125M3.375 8.25c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125m17.25-3.75h-7.5c-.621 0-1.125.504-1.125 1.125m8.625-1.125c.621 0 1.125.504 1.125 1.125v1.5c0 .621-.504 1.125-1.125 1.125m-17.25 0h7.5m-7.5 0c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125M12 10.875v-1.5m0 1.5c0 .621-.504 1.125-1.125 1.125M12 10.875c0 .621.504 1.125 1.125 1.125m-2.25 0c.621 0 1.125.504 1.125 1.125M13.125 12h7.5m-7.5 0c-.621 0-1.125.504-1.125 1.125M20.625 12c.621 0 1.125.504 1.125 1.125v1.5c0 .621-.504 1.125-1.125 1.125m-17.25 0h7.5M12 14.625v-1.5m0 1.5c0 .621-.504 1.125-1.125 1.125M12 14.625c0 .621.504 1.125 1.125 1.125m-2.25 0c.621 0 1.125.504 1.125 1.125m0 1.5v-1.5m0 0c0-.621.504-1.125 1.125-1.125m0 0h7.5',
  'Content': 'M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z',
  'Forms': 'm16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10',
  'Pickers & Rich Inputs': 'M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75',
  'Navigation': 'M9 6.75V15m6-6v8.25m.503 3.498 4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 0 0-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0Z',
  'Feedback': 'M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0',
  'All Components': 'M6 6.878V6a2.25 2.25 0 0 1 2.25-2.25h7.5A2.25 2.25 0 0 1 18 6v.878m-12 0c.235-.083.487-.128.75-.128h10.5c.263 0 .515.045.75.128m-12 0A2.25 2.25 0 0 0 4.5 9v.878m13.5-3A2.25 2.25 0 0 1 19.5 9v.878m0 0a2.246 2.246 0 0 0-.75-.128H5.25c-.263 0-.515.045-.75.128m15 0A2.25 2.25 0 0 1 21 12v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6c0-.98.626-1.813 1.5-2.122',
};
const NAV_ICON_FALLBACK = 'M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z';

function navHeading(title) {
  const d = NAV_ICONS[title] || NAV_ICON_FALLBACK;
  return `      <div class="doc-nav-heading"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}" /></svg><span>${title}</span></div>`;
}

function navSection(title, pages) {
  return `    <div class="doc-nav-section">\n${navHeading(title)}\n${navLinks(pages)}\n    </div>`;
}

function renderNav() {
  /* Two prebuilt views of the same manifest: "grouped" keeps the manifest's
     groups with pages alphabetized inside each; "flat" merges every
     component page into one A–Z list. Getting Started, theming and the
     guides are read in order, so they keep their order and stay pinned in
     both views (READING_GROUPS). docs.js
     shows whichever view the reader last chose (persisted). */
  const PINNED = READING_GROUPS;
  const started = manifest.groups.filter((g) => PINNED.includes(g.title));
  const rest = manifest.groups.filter((g) => !PINNED.includes(g.title));

  const grouped = [
    ...started.map((g) => navSection(g.title, g.pages)),
    ...rest.map((g) => navSection(g.title, [...g.pages].sort(byTitle))),
  ].join('\n\n');

  const flat = [
    ...started.map((g) => navSection(g.title, g.pages)),
    navSection('All Components', rest.flatMap((g) => g.pages).sort(byTitle)),
  ].join('\n\n');

  /* the Grouped / A-Z toggle itself lives in the shell's fixed tools block */
  return [
    `    <div class="doc-nav-view" data-view="grouped">\n${grouped}\n    </div>`,
    `    <div class="doc-nav-view" data-view="flat" hidden>\n${flat}\n    </div>`,
    '    <p class="doc-nav-empty hidden" role="status">No pages match.</p>',
  ].join('\n');
}

/* ----------  Output: one shell (index.html) + content fragments  ---------- */
/* The docs are a single-page app: docs/index.html is the only full document
   (the App Shell + nav); every manifest page is emitted as a content-only
   fragment under docs/pages/ that docs.js fetches into the workspace.
   Cross-page links inside fragments are rewritten from "slug.html" to the
   SPA route "?page=slug" at build time (source fragments keep .html links,
   which stay validated below). */

mkdirSync(path.join(outDir, 'pages'), { recursive: true });

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/* The Introduction's "what's in the box": one card per component group with
   its pages, and how many components work with the stylesheet alone, both
   counted from the manifest and the classification above so neither can
   fall out of step with the sidebar. */
const cssOnlyCount = pages.filter((p) => isComponentPage(p) && ['css', 'optional'].includes(pageInfo.get(p.slug).tier)).length;
const componentGroupCards = manifest.groups
  .filter((g) => !READING_GROUPS.includes(g.title))
  .map((g) => [
    '<article class="card doc-intro-group">',
    '  <div class="card-body stack-sm">',
    `    <h3 class="card-title">${escapeHtml(g.title)} <span class="badge badge-gray">${g.pages.length}</span></h3>`,
    '    <ul class="doc-intro-pages">',
    ...[...g.pages].sort(byTitle).map((p) => `      <li><a href="${p.slug}.html">${escapeHtml(p.title)}</a></li>`),
    '    </ul>',
    '  </div>',
    '</article>',
  ].join('\n')).join('\n');

/* ----------  Example normalization + generated code samples  ---------- */
/* Every .doc-example gets a consistent header (the title, plus a Preview /
   HTML / JS switch for examples with a preview), a copy button in the
   code's corner, previews show first, and — unless the <pre> opts out with
   data-sample="keep" (samples that teach JS wiring or markup living
   outside the preview) — the sample is GENERATED from the preview markup,
   so it can never drift from what's rendered. */

/* The header's view switch: track tabs (the library's tabs, so the arrow
   keys and the sliding plate come from it) that swap the whole card between
   the live preview and its code. They are tabs, not a segmented control,
   because each one shows a different panel; docs.js links each tab to its
   panel. */
const VIEW_LABEL = { preview: 'Preview', html: 'HTML', js: 'JS' };
/* a kept sample in another language (a recipe's CSS) names its own tab */
const CODE_LABEL = { css: 'CSS' };
const viewSwitch = (hasJs, codeLabel = VIEW_LABEL.html) => {
  const views = hasJs ? ['preview', 'html', 'js'] : ['preview', 'html'];
  return [
    '        <div class="tab-nav tab-nav-track doc-example-view" aria-label="Show the example as">',
    ...views.map((v) => `          <button type="button" class="tab-btn" data-view="${v}" aria-selected="${v === 'preview'}">${v === 'html' ? codeLabel : VIEW_LABEL[v]}</button>`),
    '        </div>',
  ].join('\n');
};

/* The copy button sits in the code's top-right corner, an icon that the
   library's copy handler swaps for a green check once it has copied. */
const COPY_BTN = '<button type="button" class="doc-copy copy-btn" aria-label="Copy code"'
  + ' data-tooltip-title="Copy code" data-tooltip="Puts this sample on the clipboard">'
  + '<svg class="copy-icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 0 0-2.25 2.25v6" /></svg>'
  + '<svg class="copy-check" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>'
  + '</button>';

const escapeSample = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ----------  Per-example JavaScript sample  ---------- */
/* Every example built on a JavaScript component gets a JS panel beside its
   markup, written against that example's own selector. Even a component
   whose whole API is init earns one, because markup added after load has to
   be initialized by hand and that is precisely when someone goes looking. */

function exampleSelector(markup, ns) {
  for (const attr of ns.attrs) {
    const tag = markup.match(new RegExp('<[a-zA-Z][^>]*\\b' + attr + '\\b[^>]*>'));
    if (!tag) continue;
    const id = tag[0].match(/\sid="([^"]+)"/);
    if (id) return '#' + id[1];
  }
  return ns.hooks[0] || null;
}

function exampleUses(markup) {
  const used = new Set();
  for (const h of hooks) {
    const attrHit = h.attrs.length > 0
      && h.attrs.every((a) => new RegExp('\\s' + a + '(?=[\\s=>/])').test(markup));
    const classHit = h.attrs.length === 0
      && h.classes.some((c) => new RegExp('class="[^"]*\\b' + c + '\\b').test(markup));
    if (attrHit) used.add(h.attrs[0]);
    else if (classHit) used.add('.' + h.classes[0]);
  }
  for (const m of markup.matchAll(/WebziconUI\.([a-zA-Z]+)/g)) used.add('WebziconUI.' + m[1]);
  /* the docs' own demo helpers stand in for the real calls */
  if (/\b(openModal|closeModal)\(/.test(markup)) used.add('WebziconUI.modal');
  if (/docDemoValidate\(/.test(markup)) used.add('WebziconUI.errorSummary');
  /* a demo feedback toast in an onclick handler is the docs talking to
     itself — unless the toast is what the example is about */
  if (used.size > 1) used.delete('WebziconUI.toast');
  return namespacesFor([...used], api);
}

/* Statements from the page's own <script> that touch this example. For a
   chart or a live read-out the demo wiring IS the JavaScript example, and
   it is already true by construction — it is the code running on the page
   in front of you. Split at top level so a statement is never halved. */
function statements(code) {
  const out = [];
  let depth = 0;
  let inStr = null;
  let start = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '/' && code[i + 1] === '/') { i = code.indexOf('\n', i); if (i === -1) break; continue; }
    if (c === '{' || c === '(' || c === '[') depth++;
    else if (c === '}' || c === ')' || c === ']') depth--;
    else if (c === ';' && depth === 0) {
      out.push(code.slice(start, i + 1).trim());
      start = i + 1;
    }
  }
  const tail = code.slice(start).trim();
  if (tail) out.push(tail);
  return out.filter(Boolean);
}

function demoWiring(pageScript, markup) {
  if (!pageScript) return '';
  const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  if (!ids.length) return '';
  const all = statements(pageScript);
  const keep = new Set();
  all.forEach((st, i) => {
    if (ids.some((id) => st.includes(`'${id}'`) || st.includes(`#${id}`))) keep.add(i);
  });
  if (!keep.size) return '';
  /* A statement that only looked up an element is half an example. Pull in
     whatever later statements use the names those lines declared, and keep
     going until nothing new is added, so the block runs as written. */
  const names = new Set();
  const declare = (st) => {
    for (const m of st.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  };
  let grew = true;
  while (grew) {
    grew = false;
    [...keep].forEach((i) => declare(all[i]));
    all.forEach((st, i) => {
      if (keep.has(i)) return;
      if ([...names].some((n) => new RegExp('\\b' + n + '\\b').test(st))) { keep.add(i); grew = true; }
    });
  }
  return [...keep].sort((a, b) => a - b).map((i) => all[i]).join('\n');
}

function exampleJs(markup, pageScript) {
  /* When the page already drives this example, that code is the example —
     it is running in front of you, so it cannot be wrong, and repeating a
     generated version underneath it would only invite the two to disagree.
     The full surface is on the same page under JavaScript reference. */
  const wiring = demoWiring(pageScript, markup);
  if (wiring) return '// how this example is wired on this page\n' + wiring;
  const blocks = [];
  for (const name of exampleUses(markup)) {
    const ns = api.namespaces.get(name);
    const imperative = ns.methods.filter((m) => m.name && !/^init/.test(m.name));
    const initMethod = ns.methods.find((m) => /^init/.test(m.name));
    const sel = exampleSelector(markup, ns);
    const lines = [];
    if (sel) lines.push(`const el = document.querySelector('${sel}');`);
    if (ns.attributeOnly) {
      /* no namespace of its own — the way to reach it after load is the
         library's own rescan */
      lines.push('// wired automatically on DOMContentLoaded; rescan a');
      lines.push('// container after adding markup to it later');
      lines.push(`WebziconUI.init(${sel ? 'el' : 'container'});`);
    } else if (ns.hooks.length && initMethod) {
      lines.push('// wired automatically on DOMContentLoaded; call init yourself');
      lines.push('// for markup you add later');
      lines.push(`WebziconUI.${ns.name}.${initMethod.name}(${callArgs(initMethod.params, !!sel, initMethod.name)});`);
    } else if (initMethod) {
      lines.push(`WebziconUI.${ns.name}.${initMethod.name}(${callArgs(initMethod.params, !!sel, initMethod.name)});`);
    }
    for (const m of imperative) {
      lines.push(`WebziconUI.${ns.name}.${m.name}(${callArgs(m.params, !!sel, m.name)});`);
    }
    for (const inst of ns.instances) {
      for (const m of inst.methods) {
        if (m.name === 'element') continue;
        lines.push(m.value
          ? `el.${inst.property}.${m.name};`
          : `el.${inst.property}.${m.name}(${(m.params || []).join(', ')});`);
      }
    }
    for (const e of ns.events) {
      if (lines.length) lines.push('');
      lines.push(`el.addEventListener('${e.name}', (event) => {`);
      if (e.detail.length) for (const d of e.detail) lines.push(`    event.detail.${d};`);
      else lines.push('    // no detail payload');
      lines.push('});');
    }
    if (lines.length) blocks.push(lines.join('\n'));
  }
  return blocks.join('\n\n').trim();
}

/* A size demo labels each control with its class (a .doc-size-tag, under the
   control in a .doc-size wrapper, or at the end of a row). The labels are
   for the reader of the preview, not part of the markup to copy, so the
   generated HTML panel and the anatomy leave them out: the tag goes, and a
   .doc-size wrapper gives back only the control it holds. */
function stripDocLabels(markup) {
  return markup
    .replace(/<span class="doc-size(?: doc-size-block)?">([\s\S]*?)<span class="doc-size-tag[^"]*">[^<]*<\/span><\/span>/g, '$1')
    .replace(/[ \t]*<span class="doc-size-tag[^"]*">[^<]*<\/span>\n?/g, '')
    /* a preview's frame around a bar belongs to the page, not the component */
    .replace(/ doc-bar-frame\b/g, '');
}

function dedent(markup) {
  const lines = markup.replace(/^\n+/, '').replace(/\s+$/, '').split('\n');
  const indents = lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length);
  const min = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(min)).join('\n');
}

let anatomySource = null; /* preview markup of the example the anatomy uses */

/* Hand each .doc-example block to fn and splice the result back in.

   This used to be a regular expression ending at the first line reading
   `  </div>`, which is not where an example ends -- it is where the
   SUBSECTION ends. In a subsection holding two examples the first match
   swallowed both, so only the leading one was given its HTML/JS/Copy bar and
   the rest were emitted bare. Thirteen examples across eight pages had no way
   to view or copy their source because of it, and nothing looked wrong in the
   page source: the generator simply never visited the block.

   The closing tag is found by walking the div tags instead. A code panel
   holds its markup escaped as &lt;div, so nothing inside a sample counts. */
function eachExample(src, fn) {
  const OPEN = '<div class="doc-example">';
  let out = '';
  let i = 0;
  for (;;) {
    const start = src.indexOf(OPEN, i);
    if (start === -1) return out + src.slice(i);
    out += src.slice(i, start);

    let depth = 0;
    let at = start;
    let end = -1;
    while (at < src.length) {
      const opened = src.indexOf('<div', at);
      const closed = src.indexOf('</div>', at);
      if (closed === -1) break;
      if (opened !== -1 && opened < closed) { depth += 1; at = opened + 4; continue; }
      depth -= 1;
      at = closed + 6;
      if (depth === 0) { end = at; break; }
    }
    if (end === -1) throw new Error('docs: <div class="doc-example"> is never closed');

    out += fn(src.slice(start, end));
    i = end;
  }
}

function processExamples(src) {
  anatomySource = null;
  /* the page's demo script, so an example can show how it is driven */
  const pageScript = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => {
      const ready = m[1].match(/WebziconDocs\.ready\(function \(\) \{([\s\S]*)\}\);\s*$/);
      return dedent(ready ? ready[1] : m[1]);
    })
    .join('\n');
  return eachExample(src, (whole) => {
    /* the preview div may carry a class (doc-preview-flush) or a style of its own */
    const pvM = whole.match(/<div class="doc-example-preview(?: [^"]*)?"[^>]*>([\s\S]*?)<\/div>\s*<div class="doc-example-code/);
    /* the first example with a preview is the one the anatomy describes,
       unless a page marks another with data-anatomy */
    if (pvM && (anatomySource === null || /data-anatomy(?![-\w])/.test(whole))) {
      anatomySource = { markup: stripDocLabels(pvM[1]) };
    }
    const codeM = whole.match(/<div class="doc-example-code[^"]*">\s*<pre([^>]*)>([\s\S]*?)<\/pre>\s*<\/div>/);
    if (!codeM) return whole;
    const hasPreview = !!pvM;
    let out = whole;
    let js = '';

    /* The markup panel is generated from the preview unless the page keeps
       its own, but the JavaScript panel is offered either way — a
       hand-written sample is usually the pages that need it most.
       Replacements use functions so "$&"-like sequences in a sample are
       never pattern-interpreted. */
    if (hasPreview) js = exampleJs(pvM[1], pageScript);
    const jsPanel = js ? `<pre data-panel="js" data-code-language="javascript" hidden>${escapeSample(js)}</pre>` : '';
    if (hasPreview && !/data-sample="keep"/.test(codeM[1])) {
      const sample = escapeSample(dedent(stripDocLabels(pvM[1])));
      out = out.replace(codeM[0],
        () => `<div class="doc-example-code"><pre${codeM[1].replace(/ data-sample="auto"/, '')} data-panel="html">${sample}</pre>${jsPanel}</div>`);
    } else if (hasPreview) {
      out = out.replace(codeM[0],
        () => `<div class="doc-example-code"><pre${codeM[1]} data-panel="html">${codeM[2]}</pre>${jsPanel}</div>`);
    } else {
      /* a code-only block has nothing to demonstrate, so it stays open */
      out = out.replace(/<div class="doc-example-code[^"]*">/, '<div class="doc-example-code visible">');
    }

    /* the copy button goes in the code's corner, after the last sample */
    out = out.replace(/(<div class="doc-example-code[^"]*">[\s\S]*?<\/pre>)<\/div>/, (m, body) => `${body}${COPY_BTN}</div>`);

    /* normalized header: keep the title; an example with a preview gets the
       view switch (matches both single-line headers and ones that still
       carry an old actions block) */
    const headM = out.match(/<div class="doc-example-header">\s*<span class="doc-example-title">([\s\S]*?)<\/span>\s*(?:<div class="doc-example-actions">[\s\S]*?<\/div>\s*)?<\/div>/);
    if (headM) {
      out = out.replace(headM[0], () => [
        '<div class="doc-example-header">',
        `        <span class="doc-example-title">${headM[1]}</span>`,
        ...(hasPreview ? [viewSwitch(!!js, CODE_LABEL[(codeM[1].match(/data-code-language="([a-z]+)"/) || [])[1]])] : []),
        '      </div>',
      ].join('\n'));
    }
    return out;
  });
}

/* ----------  Generated anatomy  ---------- */
/* The library's API is class names and nesting order, so a structural view
   of a component is not decoration — it is the API. It is read out of the
   same example rendered on the page, which is what stops it describing a
   shape the component does not have. */

const known = { classes: libraryClasses(readFileSync(path.join(root, 'webzicon-ui.css'), 'utf8')), attrs: new Set() };

let anatomyHit = 0;
let anatomyMiss = 0;

function partSelector(part) {
  if (part.classes.length) return '.' + part.classes[0];
  if (part.attrs.length) return `[${part.attrs[0]}]`;
  return part.tag;
}

function partLabel(part) {
  const cls = part.classes.length ? ` class="${part.classes.join(' ')}"` : '';
  const attr = part.attrs.length ? ' ' + part.attrs.join(' ') : '';
  const note = part.note ? ' ' + part.note : '';
  return escapeHtml(`<${part.tag}${cls}${attr}${note}>`);
}

function partRole(part) {
  /* the same key the highlight selector uses, so a described part and a
     highlightable part are always the same thing */
  const note = noteFor(partSelector(part));
  if (note) { anatomyHit++; return noteHtml(note); }
  anatomyMiss++;
  return '<span class="doc-api-todo">Not yet described.</span>';
}

function anatomyList(parts, depth) {
  const pad = '  '.repeat(depth + 3);
  const items = parts.map((part) => [
    `${pad}<li>`,
    `${pad}  <div class="anatomy-part">`,
    `${pad}    <code>${partLabel(part)}</code>`,
    part.repeat ? `${pad}    <span class="anatomy-count">×${part.repeat}</span>` : '',
    `${pad}    <span class="anatomy-role">${partRole(part)}</span>`,
    `${pad}  </div>`,
    part.children.length ? anatomyList(part.children, depth + 1) : '',
    `${pad}</li>`,
  ].filter(Boolean).join('\n'));
  return `${pad}<ul class="anatomy-tree">\n${items.join('\n')}\n${pad}</ul>`;
}

/* ----------  Generated classes table  ---------- */
/* Every class a demo uses gets one home page, and that page lists it. The
   home is the component page whose live examples use the class most, unless
   the class belongs to a family (btn-lg belongs to btn) or
   docs/src/class-homes.json pins it. Its role is read from every demo on the
   site: a class that never appears without another class of the same page on
   the same element modifies that class, one that always sits inside another
   is a part of it, and anything else is a component of its own. Like the
   JavaScript reference, nothing here is typed by hand except the optional
   one-line notes in api-notes.json. */

const classHomes = JSON.parse(readFileSync(path.join(srcDir, 'class-homes.json'), 'utf8'));
const classCounts = new Map(); /* class -> Map(slug -> uses on that page) */
const classUses = new Map(); /* class -> [{ with: [classes on the same element], in: Set(ancestor classes) }] */
const CHROME = /\bdoc-(example-header|code-block-header|page-actions|pager|requires|package)\b/;
/* the optional icon and brand stylesheets count too, or the Icons and Brand
   Logos pages would have nothing to list */
const tableClasses = new Set([
  ...known.classes,
  ...libraryClasses(readFileSync(path.join(root, 'webzicon-icons.css'), 'utf8')),
  ...libraryClasses(readFileSync(path.join(root, 'webzicon-brands.css'), 'utf8')),
]);

function collectClassUse(slug, html) {
  const cleaned = html
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<pre[^]*?<\/pre>/g, '')
    .replace(/<code>[^]*?<\/code>/g, '');
  const walk = (node, ancestors) => {
    if (CHROME.test(node.attrs.class || '')) return;
    const cls = (node.attrs.class || '').split(/\s+/).filter((c) => c && tableClasses.has(c));
    for (const c of cls) {
      if (!classCounts.has(c)) { classCounts.set(c, new Map()); classUses.set(c, []); }
      const counts = classCounts.get(c);
      counts.set(slug, (counts.get(slug) || 0) + 1);
      classUses.get(c).push({ with: cls.filter((o) => o !== c), in: ancestors });
    }
    const next = cls.some((c) => !ancestors.has(c)) ? new Set([...ancestors, ...cls]) : ancestors;
    for (const child of node.children) walk(child, next);
  };
  walk(parseMarkup(cleaned), new Set());
}

/* the shortest used class this one extends: btn for btn-outline-primary */
function familyRoot(c) {
  let root = null;
  for (const r of classCounts.keys()) {
    if (r !== c && c.startsWith(r + '-') && !classHomes.notFamilies.includes(r)
      && (!root || r.length < root.length)) root = r;
  }
  return root;
}

function computeClassHomes() {
  const componentPage = new Set(pages.filter((p) => !READING_GROUPS.includes(p.group)).map((p) => p.slug));
  const pinFor = (c) => classHomes.classes[c]
    || Object.entries(classHomes.prefixes).find(([p]) => c.startsWith(p))?.[1];
  /* a component page if any uses it, otherwise wherever it is used */
  const byCount = (c) => {
    const all = [...classCounts.get(c)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return (all.find(([slug]) => componentPage.has(slug)) || all[0])[0];
  };
  const home = new Map();
  for (const c of classCounts.keys()) {
    const root = familyRoot(c);
    home.set(c, pinFor(c) || (root ? pinFor(root) || byCount(root) : byCount(c)));
  }
  for (const [c, slug] of home) {
    if (!pages.some((p) => p.slug === slug)) throw new Error(`class-homes: .${c} is pinned to unknown page "${slug}"`);
  }
  return home;
}

function classRole(c, slug, homeOf) {
  /* a layout or text helper stands alone wherever a demo happens to put it */
  if (classHomes.utilities?.includes(c)) return { kind: 'utility' };
  /* a part whose parent is an attribute hook, such as a copy button's icons */
  if (classHomes.partsOf?.[c]) return { kind: 'part', of: classHomes.partsOf[c], hook: true };
  /* a class the script sets for a moment, such as the drag states */
  if (classHomes.statesOf?.[c]) return { kind: 'state', on: classHomes.statesOf[c] };
  /* a modifier shared by components on other pages, such as .tint-red on a
     tile, a chip or a swatch: no class of this page sits beside it */
  const shared = Object.entries(classHomes.sharedModifiers || {}).find(([p]) => c.startsWith(p));
  if (shared) return { kind: 'modifier', on: shared[1] };
  const uses = classUses.get(c);
  const own = (x) => homeOf.get(x) === slug;
  const root = familyRoot(c);
  /* the companion to name: the family root when it qualifies, else the most frequent */
  const name = (lists) => {
    const tally = new Map();
    for (const list of lists) for (const x of list) if (own(x)) tally.set(x, (tally.get(x) || 0) + 1);
    if (root && tally.has(root)) return root;
    return [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  };
  /* a modifier is used less than what it modifies, since the base also appears
     with every other variant: btn-outline modifies btn, never the reverse */
  const total = (x) => [...classCounts.get(x).values()].reduce((n, k) => n + k, 0);
  const base = (x) => own(x) && total(x) > total(c);
  /* btn-sm sits on a .btn or a .btn-icon: never alone, and named after .btn.
     A family member that always sits inside its root is a part or a part's
     modifier instead (.flip-card-front on a .flip-card-face, inside
     .flip-card), so it falls through to the tests below. */
  const insideRoot = root && uses.every((u) => u.in.has(root) && !u.with.includes(root));
  if (root && own(root) && !insideRoot && uses.every((u) => u.with.some(own))) return { kind: 'modifier', of: root };
  if (uses.every((u) => u.with.some(base))) return { kind: 'modifier', of: name(uses.map((u) => u.with.filter(base))) };
  if (uses.every((u) => [...u.in].some(own))) return { kind: 'part', of: name(uses.map((u) => [...u.in])) };
  return { kind: 'component' };
}

let classesDescribed = 0;
let classesListed = 0;
function classesSection(slug, title, homeOf) {
  const mine = [...homeOf].filter(([, s]) => s === slug).map(([c]) => c);
  if (!mine.length) return '';
  const ORDER = { component: 0, utility: 0, part: 1, modifier: 2, state: 3 };
  const rows = mine.map((c) => {
    const role = classRole(c, slug, homeOf);
    const text = role.kind === 'component' ? 'Component'
      : role.kind === 'utility' ? 'Utility'
      : role.kind === 'state' ? `State, set by the script on ${role.on.replace(/\[[^\]]+\]/g, (h) => `<code>${h}</code>`)}`
      : role.kind === 'part' ? `Part, inside <code>${role.hook ? role.of : '.' + role.of}</code>`
        : role.on ? `Modifier, on ${role.on}`
        : `Modifier, with <code>.${role.of}</code>`;
    const note = noteFor('.' + c);
    return { c, kind: role.kind, row: `        <tr><td><code>.${c}</code></td><td>${text}</td><td class="desc">${note ? noteHtml(note) : ''}</td></tr>` };
  }).sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.c.localeCompare(b.c));
  /* one class per icon or per brand is a catalog, not an API, so the names
     from icons/icons.json and icons/brands.json collapse into one row each */
  const catalog = new Map([
    ...iconManifest.groups.flatMap((g) => g.icons.map((i) => ['icon-' + i.name, 'icon'])),
    ...brandManifest.groups.flatMap((g) => g.brands.map((b) => ['brand-' + b.name, 'brand'])),
  ]);
  for (const prefix of ['icon', 'brand']) {
    const members = rows.filter((r) => catalog.get(r.c) === prefix);
    if (members.length < 2) continue;
    const at = rows.indexOf(members[0]);
    const role = members[0].row.match(/<\/code><\/td><td>(.*?)<\/td>/)[1];
    const kept = rows.filter((r) => catalog.get(r.c) !== prefix);
    kept.splice(Math.min(at, kept.length), 0, { c: prefix + '-*', row: `        <tr><td><code>.${prefix}-*</code></td><td>${role}</td><td class="desc">One class per ${prefix}, ${members.length} of them in the examples above.</td></tr>` });
    rows.splice(0, rows.length, ...kept);
  }
  /* counted after the catalog rows collapse, so the figure is about the API */
  classesListed += rows.length;
  classesDescribed += rows.filter((r) => /class="desc">[^<]/.test(r.row)).length;
  return [
    `<section id="${slug}-classes" class="doc-section">`,
    '  <h2 class="doc-section-title">Classes</h2>',
    '  <p class="doc-section-desc">Every class from the stylesheet that belongs to this page, read out of the examples across these docs when they were built. A component class goes on the outer element, a part goes inside it, and a modifier goes on the same element as the class it changes.</p>',
    `  <div class="doc-table-scroll" tabindex="0" role="region" aria-label="${escapeHtml(title)} classes">`,
    '    <table class="doc-prop-table">',
    '      <thead><tr><th scope="col">Class</th><th scope="col">Role</th><th scope="col" class="desc">Notes</th></tr></thead>',
    '      <tbody>',
    ...rows.map((r) => r.row),
    '      </tbody>',
    '    </table>',
    '  </div>',
    '</section>',
  ].join('\n');
}

/* ----------  Page footer: edit and report  ---------- */
/* Every page says where its own source is. The cheapest way to get a
   documentation fix is to put the edit link in front of the person who just
   found the mistake, while they are still annoyed enough to fix it.
 *
 *  Most pages are written by hand in docs/src/pages/. The changelog is
 *  rendered from changelog.md, so its link has to point there instead --
 *  sending somebody to edit a generated file is worse than no link, because
 *  their change would be silently overwritten by the next build. */

const EDIT_SOURCE = {
  changelog: 'changelog.md',
};

function pageFooter(page) {
  const source = EDIT_SOURCE[page.slug] || `docs/src/pages/${page.slug}.html`;
  const editHref = `${repoUrl}/edit/main/${source}`;
  const title = encodeURIComponent(`Docs: ${page.title}`);
  const bodyText = encodeURIComponent(
    `Page: ${page.title} (?page=${page.slug})\nSource: ${source}\n\nWhat is wrong or missing:\n`,
  );
  /* &amp; in an attribute value: a bare ampersand is invalid HTML even where
     browsers forgive it, and this URL carries three query parameters. */
  const issueHref = `${repoUrl}/issues/new?labels=documentation&amp;title=${title}&amp;body=${bodyText}`;

  return [
    '<div class="doc-page-actions">',
    `  <a class="doc-page-action" href="${editHref}" rel="noopener">`,
    '    Edit this page',
    '  </a>',
    `  <a class="doc-page-action" href="${issueHref}" rel="noopener">`,
    '    Report a problem with this page',
    '  </a>',
    '</div>',
  ].join('\n');
}

/* ----------  Previous / next  ---------- */
/* Reading order is the order the sidebar's Grouped view shows (see pages),
   so the pager and the navigation can never disagree about what comes
   next. Documentation is read start to finish more often than it is searched,
   and until now the only way to move on was to go back to the sidebar. */

function pagerSection(index) {
  const prev = index > 0 ? pages[index - 1] : null;
  const next = index < pages.length - 1 ? pages[index + 1] : null;
  if (!prev && !next) return '';

  const link = (page, rel) => {
    const label = rel === 'prev' ? 'Previous' : 'Next';
    /* The link's own text carries the destination, because "Next" repeated on
       ninety-three pages tells somebody listening to a list of links nothing.
       No aria-label: one that left out the visible group would no longer
       contain the link's visible text (WCAG 2.5.3, axe label-content-name-mismatch). */
    return [
      `    <a class="doc-pager-link doc-pager-${rel}" rel="${rel}" href="?page=${page.slug}">`,
      `      <span class="doc-pager-dir">${label}</span>`,
      `      <span class="doc-pager-title">${escapeHtml(page.title)}</span>`,
      `      <span class="doc-pager-group">${escapeHtml(page.group)}</span>`,
      '    </a>',
    ].join('\n');
  };

  return [
    '<nav class="doc-pager" aria-label="Documentation pages">',
    prev ? link(prev, 'prev') : '    <span></span>',
    next ? link(next, 'next') : '    <span></span>',
    '</nav>',
  ].join('\n');
}

function anatomySection(slug, parts) {
  return [
    `<section id="${slug}-anatomy" class="doc-section">`,
    '  <h2 class="doc-section-title">Anatomy</h2>',
    '  <p class="doc-section-desc">The parts this component is built from, read out of the first example on this page when it was built — so it describes the markup the demo above actually runs, not a shape someone wrote down once. Nesting order matters: a part only behaves as described inside the parent shown here.</p>',
    '  <div class="doc-anatomy">',
    anatomyList(parts, 0),
    '  </div>',
    '</section>',
  ].join('\n');
}

/* ----------  Generated JavaScript reference  ---------- */
/* Everything a consumer can call is written down in exactly one place —
   webzicon-ui.js — so the reference is read back out of it rather than
   maintained by hand. Each page gets a block covering the namespaces it
   actually demonstrates, and the validation at the bottom of this file
   fails the build when a public namespace or event reaches no page at all,
   which is how we stop shipping features nobody can find. */

for (const ns of api.namespaces.values()) {
  ns.attrs.forEach((a) => known.attrs.add(a));
  (ns.state || []).forEach((a) => known.attrs.add(a));
}

/* Optional one-line notes for attributes, methods and events. The generated
   tables are complete without them — this only turns a bare name into a
   sentence, and the build reports how much of the surface is covered so the
   gap stays visible instead of being forgotten. */
const apiNotes = JSON.parse(readFileSync(path.join(srcDir, 'api-notes.json'), 'utf8'));

/* ----------  Size scale  ---------- */
/* The Sizing page's table is generated from src/components.css, and the
   notes file has to agree with it exactly. A hand-written table drifts the
   moment somebody adds a modifier; this way the build stops instead, and a
   one-sided scale stays a decision somebody wrote down rather than one that
   crept in because it was needed on one page. */

const accentConfig = JSON.parse(readFileSync(path.join(root, 'tokens', 'accents.json'), 'utf8'));
const sizeNotes = JSON.parse(readFileSync(path.join(srcDir, 'size-notes.json'), 'utf8'));
const componentCss = readFileSync(path.join(root, 'src', 'components.css'), 'utf8');
const sizeMods = sizeModifiers(componentCss);

const sizeErrors = [];
for (const [base, sizes] of sizeMods) {
  const entry = sizeNotes[base];
  const actual = inScaleOrder(sizes);
  if (!entry) {
    sizeErrors.push(`no entry in size-notes.json for .${base}-* (has: ${actual})`);
    continue;
  }
  const declared = inScaleOrder(entry.sizes.split(/\s+/));
  if (declared !== actual) {
    sizeErrors.push(`.${base}-* declares "${entry.sizes}" but the stylesheet has "${actual}"`);
  }
}
for (const base of Object.keys(sizeNotes)) {
  if (base.startsWith('$')) continue;
  if (!sizeMods.has(base)) sizeErrors.push(`size-notes.json describes .${base}-*, which no longer exists`);
}
if (sizeErrors.length) {
  console.error('docs: the size scale and its notes disagree:');
  for (const e of sizeErrors) console.error(`  - ${e}`);
  console.error('  Update docs/src/size-notes.json, or reconsider the modifier.');
  process.exit(1);
}

const sizeNoteText = Object.fromEntries(
  Object.entries(sizeNotes).filter(([k]) => !k.startsWith('$')).map(([k, v]) => [k, v.note]));
const sizeTableHtml = sizeTable(componentCss, sizeNoteText);

/* ----------  Token tiers  ---------- */
/* Which custom properties a consumer may set is a public API question, so it
   is answered in the repository rather than in somebody's head. The first
   three tiers fall out of where a property is defined; only the component
   tier needs a judgment, and every one of those has to be written down in
   token-notes.json before the build will pass. */

const tokenNotes = JSON.parse(readFileSync(path.join(srcDir, 'token-notes.json'), 'utf8'));
const tiers = classifyTokens({
  light: readFileSync(path.join(root, 'build', 'out', 'tokens-light.css'), 'utf8'),
  dark: readFileSync(path.join(root, 'build', 'out', 'tokens-dark.css'), 'utf8'),
  hc: readFileSync(path.join(root, 'build', 'out', 'tokens-hc.css'), 'utf8'),
  components: componentCss,
});

/* A knob family: one entry covering a set of properties that follow a naming
   rule, declared explicitly with a trailing "*". The button recipe is 47
   properties of four kinds; forty-seven near-identical notes would be worse
   documentation than one that states the rule, not better. A property still
   has to be covered by something -- the gate only allows the cover to be a
   family rather than an individual entry. */
const tokenFamilies = Object.entries(tokenNotes)
  .filter(([k]) => k.endsWith('-*'))
  .map(([k, v]) => ({ prefix: k.slice(0, -1), entry: v }));

const familyFor = (prop) => tokenFamilies.find((f) => prop.startsWith(f.prefix));

const tokenErrors = [];
for (const prop of tiers.component) {
  const entry = tokenNotes[prop] || (familyFor(prop) || {}).entry;
  if (!entry) {
    tokenErrors.push(`no entry in token-notes.json for ${prop} — is it a knob a consumer may set, or internal?`);
  } else if (entry.tier !== 'knob' && entry.tier !== 'internal') {
    tokenErrors.push(`${prop} has tier "${entry.tier}"; expected "knob" or "internal"`);
  } else if (!entry.component || !entry.note) {
    tokenErrors.push(`${prop} needs both a component and a note`);
  }
}
for (const prop of Object.keys(tokenNotes)) {
  if (prop.startsWith('$')) continue;
  if (prop.endsWith('-*')) {
    /* a family that matches nothing is as stale as a dead individual entry */
    const prefix = prop.slice(0, -1);
    if (![...tiers.component].some((c) => c.startsWith(prefix))) {
      tokenErrors.push(`token-notes.json describes the family ${prop}, which matches no property`);
    }
    continue;
  }
  if (!tiers.component.has(prop)) tokenErrors.push(`token-notes.json describes ${prop}, which the stylesheet no longer has`);
}
if (tokenErrors.length) {
  console.error('docs: the token tiers and their notes disagree:');
  for (const e of tokenErrors) console.error(`  - ${e}`);
  console.error('  Update docs/src/token-notes.json.');
  process.exit(1);
}

const tierOf = (p) => (tokenNotes[p] || (familyFor(p) || {}).entry || {}).tier;
const knobCount = [...tiers.component].filter((p) => tierOf(p) === 'knob').length;
const tierTableHtml = tierTable({
  Primitive: tiers.primitive.size,
  Semantic: tiers.semantic.size,
  'Component knob': knobCount,
  'Component internal': tiers.component.size - knobCount,
});
const componentTokenHtml = componentTokenTable(tiers.component, tokenNotes, tokenFamilies);
/* A family named after the twenty-one hues (.badge-red, .tint-red) takes one
   note under its <hue> key, with {hue} filled in, rather than twenty-one
   copies of the same sentence. */
const HUE_SUFFIX = /-(gray|slate|zinc|stone|red|rose|pink|fuchsia|purple|violet|indigo|blue|sky|cyan|teal|emerald|green|lime|yellow|amber|orange)$/;
const hueNote = (key) => {
  const m = key.match(HUE_SUFFIX);
  const note = m && apiNotes[key.replace(HUE_SUFFIX, '-<hue>')];
  return note ? note.replaceAll('{hue}', m[1]) : null;
};
const noteFor = (key) => apiNotes[key] || hueNote(key) || null;
/* a note's `backticks` are code, as in the page prose */
function noteHtml(note) {
  return escapeHtml(note).replace(/`([^`]+)`/g, '<code>$1</code>');
}
let notesHit = 0;
let notesMiss = 0;

/* An init method takes the hook element the snippet already has a handle
   on, so name that argument `el`. Every other method keeps the parameter
   name from the source — WebziconUI.tabs.activate takes a tab button, not
   the tablist, and calling it `el` there would be a lie. */
function callArgs(params, hasEl, methodName) {
  if (!params.length) return '';
  const isInit = /^init/.test(methodName || '');
  const first = hasEl && isInit ? 'el' : params[0];
  return [first, ...params.slice(1)].join(', ');
}

function jsSnippet(ns) {
  const lines = [];
  const hook = ns.hooks[0];
  const varName = 'el';
  if (hook) {
    lines.push(`// initialized automatically on DOMContentLoaded`);
    lines.push(`const ${varName} = document.querySelector('${hook}');`);
  }
  const callable = ns.methods.find((m) => m.name === '');
  if (callable) {
    lines.push(`${lines.length ? '\n' : ''}WebziconUI.${ns.name}(${callArgs(callable.params, !!hook, ns.name)});`);
  }
  const named = ns.methods.filter((m) => m.name);
  if (named.length) {
    if (lines.length) lines.push('');
    lines.push(`// call it yourself — after adding markup, or to drive it`);
    for (const m of named) lines.push(`WebziconUI.${ns.name}.${m.name}(${callArgs(m.params, !!hook, m.name)});`);
  }
  /* A namespace with several hooks (table: sortable, selectable, matrix…)
     can have a handle or an event that belongs to one of them only, such as
     the matrix's wzMatrix and webzicon:matrix-change. Those are shown on an
     element found by their own hook, so the reference never suggests that a
     sortable table carries a matrix handle. The match is the hook's
     attribute word (data-matrix → "matrix") inside the handle or event name. */
  const ownHooks = ns.hooks.slice(1).map((sel) => {
    const word = (sel.match(/\[data-([\w-]+)/) || [])[1];
    /* a second hook that shares the main hook's word (an alias) has the
       main hook's events */
    return word && !ns.hooks[0].includes(word) ? { sel, word, used: false } : null;
  }).filter(Boolean);
  const ownerOf = (name) => ownHooks.find((h) => name.toLowerCase().includes(h.word));
  const target = (name) => {
    const own = ownerOf(name);
    if (!own) return varName;
    if (!own.used) {
      own.used = true;
      lines.push('');
      lines.push(`// only on ${own.sel}`);
      lines.push(`const ${own.word.replace(/-(\w)/g, (_, c) => c.toUpperCase())} = document.querySelector('${own.sel}');`);
    }
    return own.word.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  };
  for (const inst of ns.instances) {
    const el = target(inst.property);
    lines.push('');
    lines.push('// the element carries its own handle once initialized');
    for (const m of inst.methods) {
      if (m.name === 'element') continue;
      if (m.value) lines.push(`${el}.${inst.property}.${m.name};`);
      else lines.push(`${el}.${inst.property}.${m.name}(${(m.params || []).join(', ')});`);
    }
  }
  for (const e of ns.events) {
    const el = target(e.name.replace(/^webzicon:/, ''));
    lines.push('');
    lines.push(`${el}.addEventListener('${e.name}', (event) => {`);
    if (e.detail.length) for (const d of e.detail) lines.push(`    event.detail.${d};`);
    else lines.push('    // no detail payload');
    lines.push('});');
  }
  return lines.join('\n').trim();
}

/* An attribute two components share (data-min on a time picker and on a
   splitter pane) can carry a note for one of them, keyed "name:attribute",
   so each reference describes only its own component. */
function describe(key, fallback, ns) {
  const note = (ns && noteFor(`${ns.name}:${key}`)) || noteFor(key);
  if (note) { notesHit++; return noteHtml(note); }
  notesMiss++;
  return fallback;
}

function attrRows(ns) {
  const rows = ns.attrs.map((a) => `<tr><td><code>${a}</code></td><td>Option</td><td class="desc">${
    describe(a, '<span class="doc-api-todo">Not yet described.</span>', ns)}</td></tr>`);
  for (const a of ns.state || []) {
    rows.push(`<tr><td><code>${a}</code></td><td>State</td><td class="desc">${
      describe(a, 'Written by the library — style or assert against it.', ns)}</td></tr>`);
  }
  return rows;
}

function apiSection(slug, names) {
  if (!names.length) return '';
  const blocks = names.map((name) => {
    const ns = api.namespaces.get(name);
    const heading = ns.attributeOnly ? `<code>${ns.name}</code>` : `<code>WebziconUI.${ns.name}</code>`;
    /* an attribute the script only reads (data-expander) has no hook to
       query, no method and no event, so there is no code to show: the box is
       left out rather than drawn empty */
    const snippet = jsSnippet(ns);
    const parts = [
      `  <div id="${slug}-js-${name.replace(/[^\w-]/g, '-')}" class="doc-subsection">`,
      `    <h2 class="doc-subsection-title">${heading}</h2>`,
      ...(snippet ? [
        '    <div class="doc-example">',
        '      <div class="doc-example-header">',
        '        <span class="doc-example-title">From script</span>',
        '      </div>',
        `      <div class="doc-example-code visible"><pre data-code-language="javascript" data-sample="keep">${escapeHtml(snippet)}</pre>${COPY_BTN}</div>`,
        '    </div>',
      ] : []),
    ];
    const rows = attrRows(ns);
    if (rows.length) {
      parts.push(
        '    <table class="doc-prop-table">',
        '      <thead><tr><th>Attribute</th><th>Kind</th><th class="desc">What it does</th></tr></thead>',
        '      <tbody>',
        ...rows.map((r) => '        ' + r),
        '      </tbody>',
        '    </table>');
    }
    if (ns.events.length) {
      parts.push(
        '    <table class="doc-prop-table">',
        '      <thead><tr><th>Event</th><th>event.detail</th><th class="desc">When it fires</th></tr></thead>',
        '      <tbody>',
        ...ns.events.map((e) => `        <tr><td><code>${e.name}</code></td><td>${
          e.detail.length ? e.detail.map((d) => `<code>${d}</code>`).join(', ')
            + ((e.optional || []).length ? ', and sometimes ' + e.optional.map((d) => `<code>${d}</code>`).join(', ') : '')
            : 'no payload'}</td><td class="desc">${
          describe(e.name, '<span class="doc-api-todo">Not yet described.</span>')}</td></tr>`),
        '      </tbody>',
        '    </table>');
    }
    parts.push('  </div>');
    return parts.join('\n');
  });

  return [
    `<section id="${slug}-js-api" class="doc-section">`,
    '  <h2 class="doc-section-title">JavaScript reference</h2>',
    '  <p class="doc-section-desc">Read out of <code>webzicon-ui.js</code> when these pages are built, so it cannot fall out of step with the code. It lists the attributes the component reads, the state it writes back, everything you can call from script, and the events it fires along with what each one carries.</p>',
    ...blocks,
    '</section>',
  ].join('\n');
}


const recipeConfig = JSON.parse(readFileSync(path.join(root, 'tokens', 'recipes.json'), 'utf8'));

/* The header picker, generated from the same file as the CSS and the demos.
   Three sources, one list. */
const recipeMenu = [
  '    <div class="menu" data-menu>',
  '      <button type="button" class="btn-icon btn-sm menu-trigger" aria-label="Button style"',
  '              data-tooltip-title="Button style" data-tooltip="How every button on the site is drawn: flat, raised, tinted or bevelled">',
  '        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true"><rect x="3" y="8" width="18" height="8" rx="2" /></svg>',
  '      </button>',
  '      <div class="menu-list hidden" role="menu" aria-label="Button style">',
  ...Object.entries(recipeConfig.recipes).map(([name, recipe]) => [
    `        <button class="menu-item" role="menuitemradio" aria-checked="false"`,
    `                data-doc-recipe="${name}">`,
    `          <span class="menu-label">${escapeHtml(recipe.label)}</span>`,
    '        </button>',
  ].join('\n')),
  '      </div>',
  '    </div>',
].join('\n');

const indexHtml = shell
  .replaceAll('{{VERSION}}', version)
  .replace('{{NAV}}', renderNav())
  .replace('{{RECIPE_MENU}}', () => recipeMenu);
writeFileSync(path.join(outDir, 'index.html'), indexHtml);

/* ----------  Landing page  ---------- */
/* The site's front door, emitted to the repository root. Generated rather than
   hand-written so the version badge and the CDN URL cannot fall behind a
   release -- both are things a visitor copies, and a stale one is worse than
   no example at all. */

/* Social platforms resolve og:image and og:url against nothing -- a relative
   path is simply dropped -- so these have to be absolute. The address lives
   once, as "homepage" in package.json, which the stage script also reads for
   each static page's canonical link, so moving to a custom domain is a
   one-line change rather than a hunt. */
const siteUrl = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).homepage.replace(/[/]$/, '');

/* The changelog page is rendered from the repository's own changelog.md and
   roadmap.md, so the history and the plans in the docs cannot drift from the
   files in the source. */
/* The gallery cards are generated from the same TEMPLATES list the pages are,
   so a template cannot exist without being listed or be listed without
   existing. */
/* Each card names the components the template is built from, linked to
   their pages: a name matches a page title (singular or plural), or one of
   the aliases below, and an unknown name stops the build. */
const USE_ALIASES = {
  'stat cards': 'cards', chips: 'filter-bar', 'error summary': 'validation', fieldsets: 'fieldset',
  'radio buttons': 'checkbox-radio', checkbox: 'checkbox-radio', 'password input': 'password',
  'auto grid': 'layout-utilities', 'theme switch': 'themes', menu: 'menu', 'filter bar': 'filter-bar',
  skeletons: 'skeletons',
};
function useLink(name) {
  const key = name.toLowerCase();
  const bare = (t) => t.toLowerCase().replace(/s$/, '');
  const page = USE_ALIASES[key] ? pages.find((p) => p.slug === USE_ALIASES[key])
    : pages.find((p) => p.title.toLowerCase() === key || bare(p.title) === bare(name));
  if (!page) throw new Error(`templates: "${name}" matches no docs page; add it to USE_ALIASES`);
  return `<a href="${page.slug}.html">${escapeHtml(name)}</a>`;
}
/* The gallery on the Page Templates page: a filter by kind, then a card per
   template with its live preview (the real page in a frame, scaled by
   docs.js), what it is built from, and links to open it or download a copy
   that runs on its own. Called late, once STARTER_CARD exists. */
const templateCards = () => {
  const items = [STARTER_CARD, ...TEMPLATES];
  return [
    '    <div class="doc-tpl-filter">',
    '      <span class="form-label" id="doc-tpl-kind-label">Show</span>',
    '      <div class="segmented" role="radiogroup" aria-labelledby="doc-tpl-kind-label" data-tpl-filter>',
    '        <label class="segmented-option"><input type="radio" name="doc-tpl-kind" value="all" checked><span class="segmented-label">All</span></label>',
    ...TEMPLATE_KINDS.map((k) => `        <label class="segmented-option"><input type="radio" name="doc-tpl-kind" value="${k.id}"><span class="segmented-label">${escapeHtml(k.title)}</span></label>`),
    '      </div>',
    `      <p class="form-help" aria-live="polite" data-tpl-count>${items.length} templates</p>`,
    '    </div>',
    '    <div class="doc-tpl-grid">',
    ...items.map((t) => {
      if (!TEMPLATE_KINDS.some((k) => k.id === t.kind)) throw new Error(`templates: ${t.slug} has no known kind`);
      return [
        `      <article class="card doc-tpl-card" data-tpl-kind="${t.kind}">`,
        '        <div class="doc-tpl-preview" data-preview-frame inert>',
        `          <iframe data-src="../templates/${t.slug}${t.slug === 'starter' ? '-preview' : ''}.html" title="${escapeHtml(t.title)} preview" loading="lazy" tabindex="-1" aria-hidden="true"></iframe>`,
        '        </div>',
        '        <div class="card-body">',
        `          <h3 class="card-title"><a href="../templates/${t.slug}.html">${escapeHtml(t.title)}</a></h3>`,
        `          <p class="doc-tpl-summary">${escapeHtml(t.summary)}</p>`,
        `          <p class="doc-tpl-uses"><span class="doc-tpl-uses-label">Built from</span> ${t.uses.map(useLink).join(', ')}</p>`,
        `          <p class="doc-tpl-actions"><a href="../templates/${t.slug}.html">Open<span class="sr-only"> ${escapeHtml(t.title)}</span></a><a class="link-download" href="../templates/download/${t.slug}.html" download="${t.slug}.html">Download HTML<span class="sr-only"> of ${escapeHtml(t.title)}</span></a></p>`,
        '        </div>',
        '      </article>',
      ].join('\n');
    }),
    '    </div>',
  ].join('\n');
};

/* The style picker and its table come from tokens/styles.json, the same file
   build.mjs generates the CSS from, so the documentation cannot list a style
   that does not exist or miss one that does. */
/* The recipe demos are generated from tokens/recipes.json, so the Buttons page
   cannot show a recipe that does not ship or miss one that does. Each is the
   same markup under a different data-recipe, which is the point being made. */
/* The same generator for badges and alerts: one row per recipe, each stating
   its own so the row demonstrating the default does not follow whatever the
   reader picked in the header. */
/* The @ in an inner snippet is replaced by the recipe name, so a row that
   contains a label and a field gets a unique id pair rather than four
   controls all claiming the same one. */
/* The recipe comparisons sit in a grid, not a stack, and the generator emits
   the container rather than each page declaring one. Stacked, the four card
   recipes ran to 978px of preview with the code panel still to come, so
   opening the source pushed the button that closes it a screen and a half
   away. A comparison also reads better side by side than one above the
   other. The layout lives here because all five pages want the same answer,
   and one of them drifting would be a bug nobody would notice. */
function recipeGrid(rows) {
  return ['        <div class="doc-recipe-grid">', rows, '        </div>'].join('\n');
}

/* part names a recipe's own line for what it does to that component, such
   as "field": a recipe's name describes its buttons, and a field under
   "raised" sinks rather than rises, so the tile says so */
function recipeRows(inner, part) {
  return recipeGrid(Object.entries(recipeConfig.recipes).map(([name, recipe]) => [
    '        <div class="doc-recipe-demo">',
    '          <div class="doc-recipe-head">',
    `            <strong>${escapeHtml(recipe.label)}</strong>`,
    `            <code>${recipe.default ? 'no attribute' : `data-recipe="${name}"`}</code>`,
    '          </div>',
    ...(part && recipe[part] ? [`          <p class="doc-recipe-says">${escapeHtml(recipe[part])}</p>`] : []),
    `          <div class="stack-sm" data-recipe="${name}">`,
    inner.replaceAll('@', name),
    '          </div>',
    '        </div>',
  ].join('\n')).join('\n'));
}

const inputRecipeDemos = recipeRows([
  '            <label class="form-label" for="doc-rc-@">Reference number</label>',
  '            <input type="text" id="doc-rc-@" class="form-input" value="WZ-2026-0042" style="max-width:18rem;">',
].join('\n'), 'field');

const cardRecipeDemos = recipeRows([
  '            <div class="card" style="max-width:20rem;">',
  '              <div class="card-header"><h4 class="card-title">Order WZ-2026-0044</h4></div>',
  '              <div class="card-body">Placed on November 2 and waiting on payment.</div>',
  '            </div>',
].join('\n'));

const badgeRecipeDemos = recipeRows([
  '            <div class="cluster">',
  '              <span class="badge badge-blue">Paid</span>',
  '              <span class="badge badge-green">Delivered</span>',
  '              <span class="badge badge-amber">Backordered</span>',
  '              <span class="badge badge-red">Canceled</span>',
  '              <span class="badge badge-gray">Pending</span>',
  '            </div>',
].join('\n'));

const alertRecipeDemos = recipeRows([
  '            <div class="alert alert-info"><div>Prices for 12 products change on December 1, 2026.</div></div>',
  '            <div class="alert alert-danger"><div>The shipping label didn’t print. Check the printer and try again.</div></div>',
].join('\n'));

const recipeDemos = recipeGrid(Object.entries(recipeConfig.recipes).map(([name, recipe]) => [
  '        <div class="doc-recipe-demo">',
  `          <div class="doc-recipe-head">`,
  `            <strong>${escapeHtml(recipe.label)}</strong>`,
  `            <code>${recipe.default ? 'no attribute' : `data-recipe="${name}"`}</code>`,
  '          </div>',
  /* Every demo states its recipe, including flat. Otherwise the row showing
     the default would follow whatever the reader picked in the header and
     stop being a comparison. */
  `          <div class="cluster" data-recipe="${name}">`,
  '            <button type="button" class="btn btn-primary">Save changes</button>',
  '            <button type="button" class="btn btn-secondary">Secondary</button>',
  '            <button type="button" class="btn btn-danger">Delete</button>',
  '            <button type="button" class="btn btn-outline">Cancel</button>',
  '          </div>',
  '        </div>',
].join('\n')).join('\n'));

/* The recipe notes are 500-600 character paragraphs. Beside a demo in a
   two-column grid each one wrapped to thirteen lines and made the cell four
   times taller than the buttons it was describing -- the prose, not the
   components, was what made that example a screen and a half tall. They read
   better as a table below the comparison anyway, where they can be scanned
   against each other instead of hunted for. */
const recipeTable = [
  '    <div class="doc-table-scroll" tabindex="0" role="region" aria-label="Built-in recipes">',
  '      <table class="doc-prop-table">',
  '        <thead><tr><th>Recipe</th><th>Attribute</th><th>What it does</th></tr></thead>',
  '        <tbody>',
  ...Object.entries(recipeConfig.recipes).map(([name, recipe]) =>
    '          <tr>'
    + `<td><strong>${escapeHtml(recipe.label)}</strong></td>`
    + `<td><code>${recipe.default ? 'no attribute' : `data-recipe="${name}"`}</code></td>`
    + `<td>${escapeHtml(recipe.note)}</td>`
    + '</tr>'),
  '        </tbody>',
  '      </table>',
  '    </div>',
].join('\n');

const styleConfig = JSON.parse(readFileSync(path.join(root, 'tokens', 'styles.json'), 'utf8'));
const styleEntries = Object.entries(styleConfig.styles);

/* A radio segmented control, like the theme switch in the header: the label
   carries data-doc-style for docs.js, and the pill follows the checked radio
   in CSS. */
const stylePicker = [
  '    <div class="segmented" role="radiogroup" aria-label="Style for this site">',
  ...styleEntries.map(([name, style]) =>
    `      <label class="segmented-option" data-doc-style="${name}"><input type="radio" name="doc-site-style" value="${name}">`
    + `<span class="segmented-label">${escapeHtml(style.label)}</span></label>`),
  '    </div>',
].join('\n');

const styleTable = [
  '    <div class="doc-table-scroll" tabindex="0" role="region" aria-label="Built-in styles">',
  '      <table class="doc-prop-table">',
  '        <thead><tr><th>Style</th><th>Attribute</th><th>What it changes</th><th>Suits</th></tr></thead>',
  '        <tbody>',
  ...styleEntries.map(([name, style]) => {
    const tokens = Object.keys(style.tokens || {});
    const changes = tokens.length
      ? tokens.map((t) => `<code>${escapeHtml(t)}</code>`).join(' ')
      : '<em>nothing; this is the baseline</em>';
    return `      <tr>
        <td><strong>${escapeHtml(style.label)}</strong></td>
        <td>${style.default ? '<em>no attribute</em>' : `<code>data-style="${name}"</code>`}</td>
        <td>${changes}</td>
        <td class="desc">${escapeHtml(style.note)}</td>
      </tr>`;
  }),
  '        </tbody>',
  '      </table>',
  '    </div>',
].join('\n');

/* ----------  Styles side by side  ---------- */
/* The same card in every style at once. Each box carries the full set of
   values its style decides, the default's read from the light token block,
   so a box shows its own style whatever the page around it is set to. A
   data-style attribute would not do: the default style has no block of its
   own to reset a container to. */
const lightTokenValues = new Map(
  [...readFileSync(path.join(root, 'build', 'out', 'tokens-light.css'), 'utf8')
    .matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const styleTokenNames = [...new Set(styleEntries.flatMap(([, st]) => Object.keys(st.tokens || {})))];
const styleCompare = [
  '        <div class="doc-style-compare">',
  ...styleEntries.map(([name, style]) => {
    const vars = Object.fromEntries(styleTokenNames.map((t) =>
      [t, (style.tokens || {})[t] ?? lightTokenValues.get(t)]));
    return `          <div class="doc-style-box" data-style-vars="${escapeHtml(JSON.stringify(vars))}">
            <span class="doc-variant-label">${escapeHtml(style.label)} <code>${style.default ? 'no attribute' : `data-style="${name}"`}</code></span>
            <div class="card">
              <div class="card-body stack-sm">
                <div class="doc-style-head"><h3 class="card-title">Order WZ-2026-0041</h3><span class="badge badge-amber">Invoiced</span></div>
                <p class="doc-style-text">Thomas Brennan owes $1,284.00, due December 15. Record the payment when the check arrives.</p>
                <div class="form-group">
                  <label class="form-label" for="doc-style-ref-${name}">Payment reference</label>
                  <input type="text" class="form-input form-input-sm" id="doc-style-ref-${name}" placeholder="Check number">
                </div>
                <div class="cluster"><button type="button" class="btn btn-primary btn-sm">Record payment</button><button type="button" class="btn btn-outline btn-sm">Print invoice</button></div>
              </div>
            </div>
          </div>`;
  }),
  '        </div>',
].join('\n');

/* ----------  Color ramps  ---------- */
/* Every primitive ramp, from the same token file the stylesheet is built
   from. The hex is printed; the swatch's color is set by the page script
   from its data-swatch, which keeps style attributes out of the markup. */
const colorSource = JSON.parse(readFileSync(path.join(root, 'tokens', 'primitives', 'color.json'), 'utf8'));
const colorRoot = colorSource.color || colorSource;
const THEME_HUES = ['gray', 'blue', 'indigo', 'violet', 'teal', 'green', 'rose', 'red', 'amber'];
const rampRow = (hue) => {
  const steps = Object.entries(colorRoot[hue]).filter(([k]) => !k.startsWith('$'));
  return `      <div class="doc-ramp" role="group" aria-label="${hue}">
        <span class="doc-ramp-name">${hue}</span>
        <div class="doc-ramp-steps">
${steps.map(([step, t]) => `          <button type="button" class="doc-ramp-swatch" data-swatch="--${hue}-${step}" data-copy="var(--${hue}-${step})"><span class="sr-only">Copy var(--${hue}-${step}): </span><span class="doc-ramp-chip"></span><span class="doc-ramp-step">${step}</span><span class="doc-ramp-hex">${escapeHtml(String(t.$value).toLowerCase())}</span></button>`).join('\n')}
        </div>
      </div>`;
};
const otherHues = Object.keys(colorRoot).filter((k) => !k.startsWith('$') && !THEME_HUES.includes(k)
  && typeof colorRoot[k] === 'object' && !('$value' in colorRoot[k]));
const colorRamps = [
  '    <div class="doc-ramps">',
  ...THEME_HUES.map(rampRow),
  '    </div>',
  `    <details class="doc-ramps-more">`,
  `      <summary>${otherHues.length} more ramps, for charts, badges and your own components</summary>`,
  '      <div class="doc-ramps">',
  ...otherHues.map(rampRow),
  '      </div>',
  '    </details>',
].join('\n');

/* ----------  Scales, drawn  ---------- */
/* Spacing, corners, type, motion, layers and breakpoints, read from the
   primitive token files so the drawing cannot disagree with the stylesheet.
   Sizes are set by the page script from data-scale-*; rem values are shown
   in px at the default 16px root. */
const flatTokens = (file) => {
  const out = [];
  const walk = (o, prefix) => {
    for (const [k, v] of Object.entries(o)) {
      if (k.startsWith('$')) continue;
      if (v && typeof v === 'object' && '$value' in v) out.push([prefix + k, v.$value]);
      else if (v && typeof v === 'object') walk(v, prefix + k + '-');
    }
  };
  walk(JSON.parse(readFileSync(path.join(root, 'tokens', 'primitives', file), 'utf8')), '');
  return out;
};
const px = (v) => {
  const m = String(v).match(/^([\d.]+)rem$/);
  return m ? `${Math.round(parseFloat(m[1]) * 16 * 100) / 100}px` : String(v);
};
const dims = flatTokens('dimension.json');
const type = flatTokens('typography.json');
const motion = flatTokens('motion.json');
const remOf = (v) => (String(v).endsWith('rem') ? parseFloat(v) : 0);
const spacing = dims.filter(([k]) => k.startsWith('space-')).sort((a, b) => remOf(a[1]) - remOf(b[1]));
const radii = dims.filter(([k]) => k.startsWith('radius-'));
const breakpoints = dims.filter(([k]) => k.startsWith('breakpoint-'));
const sizes = type.filter(([k]) => k.startsWith('text-'));
const weights = type.filter(([k]) => /^font-(normal|medium|semibold|bold)$/.test(k));
const durations = motion.filter(([k]) => k.startsWith('duration-'));
const zTokens = motion.filter(([k]) => k.startsWith('z-'));
const tokenScales = `    <div class="doc-scales">
      <div class="doc-scale" id="scale-spacing">
        <h3 class="doc-sub-heading">Spacing</h3>
        <ul class="doc-scale-list">
${spacing.map(([k, v]) => `          <li class="doc-scale-row"><code>--${k}</code><span class="doc-scale-value">${px(v)}</span><span class="doc-scale-bar" data-scale-width="--${k}"></span></li>`).join('\n')}
        </ul>
      </div>
      <div class="doc-scale" id="scale-radius">
        <h3 class="doc-sub-heading">Corners</h3>
        <ul class="doc-scale-grid">
${radii.map(([k, v]) => `          <li class="doc-scale-cell"><span class="doc-scale-corner" data-scale-radius="--${k}"></span><code>--${k}</code><span class="doc-scale-value">${k === 'radius-full' ? 'full' : px(v)}</span></li>`).join('\n')}
        </ul>
        <p class="doc-scale-note">A style changes these four steps; <a href="styles.html#style-corners">the corner classes</a> do not, because they are fixed.</p>
      </div>
      <div class="doc-scale" id="scale-type">
        <h3 class="doc-sub-heading">Type</h3>
        <ul class="doc-scale-list">
${sizes.map(([k, v]) => `          <li class="doc-scale-type"><code>--${k}</code><span class="doc-scale-value">${px(v)}</span><span class="doc-scale-sample" data-scale-size="--${k}">Order 0041</span></li>`).join('\n')}
        </ul>
        <p class="doc-scale-weights">${weights.map(([k, v]) => `<span data-scale-weight="--${k}"><code>--${k}</code> ${v}</span>`).join(' ')}</p>
      </div>
      <div class="doc-scale" id="scale-motion">
        <h3 class="doc-sub-heading">Motion</h3>
        <ul class="doc-scale-list">
${durations.map(([k, v]) => `          <li class="doc-scale-motion"><code>--${k}</code><span class="doc-scale-value">${escapeHtml(String(v))}</span><span class="doc-scale-track"><span class="doc-scale-dot" data-scale-duration="--${k}"></span></span></li>`).join('\n')}
        </ul>
        <div class="cluster doc-scale-actions"><button type="button" class="btn btn-outline btn-sm" id="doc-scale-play">Play</button><span class="doc-scale-status" id="doc-scale-status" role="status"></span></div>
        <p class="doc-scale-note"><code>--ease-out</code> and <code>--ease-in-out</code> shape them; <code>--transition-fast</code> and <code>--transition-base</code> are a duration and the in-out curve together. Every one is zero under reduced motion.</p>
      </div>
      <div class="doc-scale" id="scale-layers">
        <h3 class="doc-sub-heading">Layers</h3>
        <ol class="doc-scale-layers" reversed>
${[...zTokens].sort((a, b) => Number(b[1]) - Number(a[1])).map(([k, v]) => `          <li><code>--${k}</code><span class="doc-scale-value">${v}</span></li>`).join('\n')}
        </ol>
        <p class="doc-scale-note">Highest first. Use the token, never a number, so a tooltip stays above a dialog and a toast above both.</p>
      </div>
      <div class="doc-scale" id="scale-breakpoints">
        <h3 class="doc-sub-heading">Breakpoints</h3>
        <ul class="doc-scale-list" data-scale-max="${Math.max(...breakpoints.map(([, v]) => parseFloat(v)))}">
${breakpoints.map(([k, v]) => `          <li class="doc-scale-row"><code>--${k}</code><span class="doc-scale-value">${v}</span><span class="doc-scale-bar doc-scale-bp" data-scale-at="${parseFloat(v)}"></span></li>`).join('\n')}
          <li class="doc-scale-row doc-scale-now-row"><span>This window</span><span class="doc-scale-value" id="doc-scale-width"></span><span class="doc-scale-bar doc-scale-bp doc-scale-now" id="doc-scale-now" data-scale-at="0"></span></li>
        </ul>
        <p class="doc-scale-note">Media queries cannot read custom properties, so these are for documentation and build scripts; the components use container queries where they can. The last bar is this window, and it follows you as you resize.</p>
      </div>
    </div>`;

/* ----------  Icon gallery  ---------- */
/* Built from the same manifest as webzicon-icons.css, so the page can never
   list an icon the stylesheet does not ship, or miss one it does. */
const iconManifest = JSON.parse(readFileSync(path.join(root, 'icons', 'icons.json'), 'utf8'));
/* The search reads the catalog's keywords (so "hammer" finds build), which
   build/icons.mjs writes before this script runs. */
const iconCatalog = JSON.parse(readFileSync(path.join(root, 'webzicon-icons.json'), 'utf8'));
const iconKeywords = new Map(iconCatalog.groups.flatMap((g) => g.icons.map((i) => [i.name, i.keywords])));
const iconGroupId = (title) => 'doc-ic-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/* Each tile is the library's copy button: selecting it puts the icon's
   markup on the clipboard and says so in a toast. */
const iconGallery = [
  `    <nav class="doc-ic-jump" aria-label="Icon groups"><ul>${iconManifest.groups.map((g) => `<li><a href="#${iconGroupId(g.title)}">${escapeHtml(g.title)}</a></li>`).join('')}</ul></nav>`,
  ...iconManifest.groups.map((g) => [
    `    <div class="doc-icon-section" data-icon-group>`,
    `    <h3 class="doc-icon-group" id="${iconGroupId(g.title)}">${escapeHtml(g.title)}</h3>`,
    '    <ul class="doc-icon-grid">',
    ...g.icons.map((i) => {
      const markup = `<span class="icon icon-${i.name}" aria-hidden="true"></span>`;
      const words = [i.name, i.label, g.title, ...(iconKeywords.get(i.name) || [])].join(' ').toLowerCase();
      return `      <li data-keywords="${escapeHtml(words)}"><button type="button" class="doc-icon-tile" data-icon="${i.name}" data-copy="${escapeHtml(markup)}" data-copy-toast="Copied the markup for icon-${i.name}"><span class="icon icon-${i.name} icon-lg" aria-hidden="true"></span><code>icon-${i.name}</code><span class="doc-icon-label">${escapeHtml(i.label)}</span></button></li>`;
    }),
    '    </ul>',
    '    </div>',
  ].join('\n')),
].join('\n');

/* ----------  Brand gallery  ---------- */
/* From icons/brands.json and the pinned Simple Icons data, like the stylesheet,
   so each tile shows the brand's real name and links its own guidelines. */
const brandManifest = JSON.parse(readFileSync(path.join(root, 'icons', 'brands.json'), 'utf8'));
const simpleIcons = await import(new URL('../node_modules/simple-icons/index.mjs', import.meta.url).href);
const siBySlug = new Map(Object.values(simpleIcons).filter((x) => x && x.slug).map((x) => [x.slug, x]));
/* Each tile shows the logo plain and with .brand-color; its class name is a
   copy button (the tile also holds the guidelines link, so the whole tile
   cannot be one button as on the Icons page), and the guidelines link says
   it leaves for the brand's own site. A wordmark (a logo that is the name
   spelled out, unreadable at icon size) is flagged. */
const brandCount = brandManifest.groups.reduce((n, g) => n + g.brands.length, 0);
const brandGallery = [
  `    <nav class="doc-ic-jump" aria-label="Logo groups"><ul>${brandManifest.groups.map((g) => `<li><a href="#${iconGroupId('brand ' + g.title)}">${escapeHtml(g.title)}</a></li>`).join('')}</ul></nav>`,
  ...brandManifest.groups.map((g) => [
    '    <div class="doc-icon-section" data-icon-group>',
    `    <h3 class="doc-icon-group" id="${iconGroupId('brand ' + g.title)}">${escapeHtml(g.title)}</h3>`,
    '    <ul class="doc-icon-grid">',
    ...g.brands.map((b) => {
      const si = siBySlug.get(b.from);
      const title = escapeHtml(si.title);
      const guide = si.guidelines
        ? `<a class="doc-icon-label doc-brand-guide" href="${escapeHtml(si.guidelines)}" rel="noopener noreferrer">Guidelines<span class="sr-only"> for ${title}, on ${title}'s site</span><span class="icon icon-external" aria-hidden="true"></span></a>`
        : '<span class="doc-icon-label">No published guidelines</span>';
      const markup = `<span class="icon brand-${b.name}" aria-hidden="true"></span>`;
      const copy = `<button type="button" class="doc-brand-copy" data-copy="${escapeHtml(markup)}" data-copy-toast="Copied the markup for brand-${b.name}" aria-label="Copy the markup for brand-${b.name}" data-tooltip-title="Copy the markup"><code>brand-${b.name}</code></button>`;
      const words = [b.name, si.title, b.from, g.title, b.wordmark ? 'wordmark' : ''].join(' ').toLowerCase();
      const wordmark = b.wordmark ? '<span class="doc-icon-label doc-brand-wordmark">Wordmark: icon-xl or larger</span>' : '';
      return `      <li class="doc-icon-tile" data-brand="${b.name}" data-keywords="${escapeHtml(words)}"><span class="doc-brand-pair"><span class="icon brand-${b.name} icon-lg" role="img" aria-label="${title}"></span><span class="icon brand-${b.name} brand-color icon-lg" aria-hidden="true"></span></span>${copy}<span class="doc-icon-label">${title}</span>${wordmark}${guide}</li>`;
    }),
    '    </ul>',
    '    </div>',
  ].join('\n')),
].join('\n');
/* Which color .brand-color gives a few logos in each theme, read from the
   generated stylesheet (a brand gets --brand-light or --brand-dark only where
   its official color keeps 3:1), so the Brand Logos page shows the fallback
   without anybody switching themes. */
const brandsCss = readFileSync(path.join(root, 'webzicon-brands.css'), 'utf8');
const brandColorTable = (names) => {
  const cell = (hex) => (hex
    ? `<td><span class="doc-brand-swatch" style="background:${hex}" aria-hidden="true"></span>Official, <code>${hex}</code></td>`
    : '<td>Text color (the official one is under 3:1 here)</td>');
  const rows = names.map((name) => {
    const entry = brandManifest.groups.flatMap((g) => g.brands).find((b) => b.name === name);
    if (!entry) throw new Error(`docs: BRAND_COLOR_TABLE names an unknown brand "${name}"`);
    const rule = brandsCss.match(new RegExp(`\\n\\.brand-${name} \\{([^}]*)\\}`));
    const light = rule && (rule[1].match(/--brand-light: (#[0-9A-Fa-f]{6});/) || [])[1];
    const dark = rule && (rule[1].match(/--brand-dark: (#[0-9A-Fa-f]{6});/) || [])[1];
    const si = siBySlug.get(entry.from);
    return `    <tr><th scope="row"><span class="icon brand-${name}" aria-hidden="true"></span> ${escapeHtml(si.title)}</th>${cell(light)}${cell(dark)}<td>Text color</td></tr>`;
  });
  return ['<div class="table-container doc-brand-colors"><table class="table">',
    '  <thead><tr><th scope="col">Logo</th><th scope="col">Light theme</th><th scope="col">Dark theme</th><th scope="col">High contrast</th></tr></thead>',
    '  <tbody>', ...rows, '  </tbody>', '</table></div>'].join('\n');
};
/* Every brand someone might look for and not find, or find with strings
   attached, in one table: not in Simple Icons, left out for its license, or
   included under a license that requires credit. */
const brandsCredited = brandManifest.groups.flatMap((g) => g.brands)
  .map((b) => siBySlug.get(b.from))
  .filter((si) => si.license && si.license.type !== 'CC0-1.0');
const brandsUnavailable = [
  '<div class="table-container doc-brand-missing"><table class="table">',
  '  <thead><tr><th scope="col">Brands</th><th scope="col">Why</th><th scope="col">What to do</th></tr></thead>',
  '  <tbody>',
  `    <tr><td>${brandManifest.notAvailable.brands.map(escapeHtml).join('; ')}</td><td>Not in Simple Icons: each owner asked for its logo to be removed, and its press kit sets its own terms.</td><td>Download it from the brand's own press or brand page and follow its terms there.</td></tr>`,
  ...brandManifest.excluded.brands.map((b) => {
    const si = siBySlug.get(b.slug);
    return `    <tr><td>${escapeHtml(si ? si.title : b.slug)}</td><td>Left out: ${escapeHtml(b.reason.charAt(0).toLowerCase() + b.reason.slice(1))}</td><td>Get it from the brand's own site and follow the license that comes with it.</td></tr>`;
  }),
  `    <tr><td>${brandsCredited.map((si) => `${escapeHtml(si.title)} (${escapeHtml(si.license.type)})`).join('; ')}</td><td>Included, under licenses that require credit.</td><td>Nothing: the credit travels in the stylesheet's header and in <code>third_party_notices.md</code>. Keep the header if you copy the file.</td></tr>`,
  '  </tbody>',
  '</table></div>',
].join('\n');

/* ----------  measured sizes  ---------- */
/* Every size the docs, the landing page and the README state is measured
   here, from the files this build just wrote, with the same gzip settings as
   tests/size-budget.spec.mjs. Nobody types a size by hand, so none can go
   stale. A page names a shipped file, such as {{GZ:theme.min.js}}, or a sum
   of them joined by +. Only names with a file extension count, so text that
   merely describes the placeholder (the changelog does) is left alone. */
const gzBytes = (rel) => gzipSync(readFileSync(path.join(root, rel))).length;
const fmtKb = (bytes) => {
  const kb = bytes / 1024;
  return (kb < 10 ? kb.toFixed(1) : kb.toFixed(0)) + ' KB';
};
const gzOf = (spec) => fmtKb(spec.split('+').reduce((sum, rel) => sum + gzBytes(rel.trim()), 0));
/* {{SIZE:file}} is a file's size on disk, for a download link, where what
   people save is the file itself rather than what travels over the wire */
const rawOf = (rel) => fmtKb(readFileSync(path.join(root, rel)).length);
const fillSizes = (text) => text
  .replace(/\{\{GZ:([\w./-]+\.(?:css|js)(?:\+[\w./-]+\.(?:css|js))*)\}\}/g, (m, spec) => gzOf(spec))
  .replace(/\{\{SIZE:([\w./-]+\.(?:css|js|ts|json|woff2|txt))\}\}/g, (m, rel) => rawOf(rel));
const coreBytes = gzBytes('packages/webzicon-core.min.css') + gzBytes('packages/webzicon-core.min.js');
const allBytes = gzBytes('webzicon-ui.min.css') + gzBytes('webzicon-ui.min.js');
const coreShare = Math.round((coreBytes / allBytes) * 100) + '%';
const sizeTableRows = [
  ['webzicon-ui.css', 'The whole stylesheet', 'webzicon-ui.css', 'webzicon-ui.min.css'],
  ['webzicon-ui.js', 'The whole behavior layer (optional)', 'webzicon-ui.js', 'webzicon-ui.min.js'],
  ['theme.js', 'Theme persistence (optional)', 'theme.js', 'theme.min.js'],
  ['webzicon-core', 'The core package, CSS and JavaScript together', null, 'packages/webzicon-core.min.css+packages/webzicon-core.min.js'],
].map(([name, what, readable, min]) => ({ name, what, readable: readable ? gzOf(readable) : '—', min: gzOf(min) }));
const fileSizeTable = `<div class="doc-table-scroll" tabindex="0" role="region" aria-label="File sizes over the wire"><table class="doc-prop-table">
  <thead><tr><th scope="col">File</th><th scope="col">What it is</th><th scope="col">Readable, gzipped</th><th scope="col">Minified, gzipped</th></tr></thead>
  <tbody>
${sizeTableRows.map((r) => `    <tr><td><code>${r.name}</code></td><td class="desc">${r.what}</td><td>${r.readable}</td><td>${r.min}</td></tr>`).join('\n')}
  </tbody>
</table></div>`;

/* The README's size table sits between two markers and is rewritten here, so
   the repository's front page states the same numbers as the docs. */
{
  const readmePath = path.join(root, 'README.md');
  const readme = readFileSync(readmePath, 'utf8');
  const begin = '<!-- sizes:begin (generated by build/docs.mjs) -->';
  const end = '<!-- sizes:end -->';
  const a = readme.indexOf(begin);
  const b = readme.indexOf(end);
  if (a < 0 || b < a) throw new Error('README.md: the sizes markers are missing');
  const md = [
    '| File | Readable, gzipped | Minified, gzipped |',
    '|---|---|---|',
    ...sizeTableRows.map((r) => '| `' + r.name + '` | ' + r.readable + ' | ' + r.min + ' |'),
    '',
    'Core is ' + coreShare + ' of the minified all-in-one pair over the wire.',
  ].join('\n');
  const next = readme.slice(0, a + begin.length) + '\n' + md + '\n' + readme.slice(b);
  if (next !== readme) writeFileSync(readmePath, next);
}

/* The README's counts sit between their own markers, for the same reason:
   the front page quoted 96 components while the introduction said 81,
   because one was typed and the other counted. Every figure here is counted
   from the file that defines it. */
{
  const readmePath = path.join(root, 'README.md');
  const readme = readFileSync(readmePath, 'utf8');
  const begin = '<!-- counts:begin (generated by build/docs.mjs) -->';
  const end = '<!-- counts:end -->';
  const a = readme.indexOf(begin);
  const b = readme.indexOf(end);
  if (a < 0 || b < a) throw new Error('README.md: the counts markers are missing');
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const say = (n) => words[n] || String(n);
  const themes = readdirSync(path.join(root, 'tokens', 'semantic')).filter((x) => x.endsWith('.json')).length;
  const accentCount = Object.keys(JSON.parse(readFileSync(path.join(root, 'tokens', 'accents.json'), 'utf8')).accents).length;
  const icons = iconManifest.groups.reduce((n, g) => n + g.icons.length, 0);
  const brands = brandManifest.groups.reduce((n, g) => n + g.brands.length, 0);
  const md = `${componentPageCount} documented components on ${pages.length} documentation pages, `
    + `${say(themes)} themes and ${say(accentCount)} accents, ${icons} interface icons and ${brands} brand logos.`;
  const next = readme.slice(0, a + begin.length) + '\n' + md + '\n' + readme.slice(b);
  if (next !== readme) writeFileSync(readmePath, next);
}

/* build/packages.json, for each page's Package line */
const packageManifest = JSON.parse(readFileSync(path.join(root, 'build', 'packages.json'), 'utf8'));

/* The Packages page: every package with its files, components and parts,
   measured from the files the package step just wrote (build/package-data.mjs),
   and the same figures as data for the page's picker. */
const pkgData = packageData(pages, READING_GROUPS);
const kbOf = (bytes) => (bytes ? fmtKb(bytes) : '—');
const packageSummary = `<div class="doc-table-scroll" tabindex="0" role="region" aria-label="Every package and its size"><table class="doc-prop-table doc-pkg-summary">
  <thead><tr><th scope="col">Package</th><th scope="col" class="table-num">Stylesheet</th><th scope="col" class="table-num">Script</th><th scope="col" class="table-num">Together</th><th scope="col" class="table-num">Components</th></tr></thead>
  <tbody>
${pkgData.map((p) => `    <tr><th scope="row"><a href="#pkg-${p.id}">${escapeHtml(p.title)}</a> <code>webzicon-${p.id}</code></th><td class="table-num" data-label="Stylesheet">${kbOf(p.files.css && p.files.css.gz)}</td><td class="table-num" data-label="Script">${kbOf(p.files.js && p.files.js.gz)}</td><td class="table-num" data-label="Together">${fmtKb(p.total)}</td><td class="table-num" data-label="Components">${p.components.length || `on ${p.variants.map((c) => `<a href="${c.slug}.html">${escapeHtml(c.title)}</a>`).join(', ')}`}</td></tr>`).join('\n')}
  </tbody>
</table></div>`;
const CORE_PARTS_SHOWN = 12;
const packageSections = pkgData.map((p) => {
  const shown = p.id === 'core' ? p.parts.slice(0, CORE_PARTS_SHOWN) : p.parts;
  const rest = p.parts.slice(shown.length);
  const restCss = rest.reduce((n, x) => n + x.css, 0);
  const restJs = rest.reduce((n, x) => n + x.js, 0);
  const needs = p.requires.length
    ? ` It needs ${p.requires.map((r) => `<a href="#pkg-${r}">webzicon-${r}</a>`).join(' and ')} loaded first.` : '';
  const sizes = [p.files.css ? `the stylesheet is ${fmtKb(p.files.css.gz)}` : '', p.files.js ? `the script is ${fmtKb(p.files.js.gz)}` : '']
    .filter(Boolean).join(' and ');
  /* the file names sit in the text, not the heading, so the On this page
     list shows each package by its title alone */
  const fileLink = (ext) => `<a class="link-download" href="../packages/webzicon-${p.id}.min.${ext}" download><code>webzicon-${p.id}.min.${ext}</code></a>`;
  const files = [p.files.css ? fileLink('css') : '', p.files.js ? fileLink('js') : ''].filter(Boolean);
  const links = (list) => list.map((c) => `<li><a href="${c.slug}.html">${escapeHtml(c.title)}</a></li>`).join('');
  return `  <div id="pkg-${p.id}" class="doc-subsection">
    <h2 class="doc-subsection-title">${escapeHtml(p.title)}</h2>
    <p class="doc-section-desc">${escapeHtml(p.description)} Download ${files.join(' and ')}. Minified and gzipped, ${sizes}: ${fmtKb(p.total)} together.${needs}</p>
    <div class="doc-pkg-detail">
      <div>
        <h3 class="doc-pkg-heading">${p.components.length ? `Components (${p.components.length})` : 'Components'}</h3>
        ${p.components.length ? `<ul class="doc-pkg-components">${links(p.components)}</ul>` : `<p class="doc-pkg-also">No page of its own: what it holds is documented on ${p.variants.map((c) => `<a href="${c.slug}.html">${escapeHtml(c.title)}</a>`).join(' and ')}.</p>`}
        ${p.components.length && p.variants.length ? `<p class="doc-pkg-also">Some variants on ${p.variants.map((c) => `<a href="${c.slug}.html">${escapeHtml(c.title)}</a>`).join(', ')} come from here too.</p>` : ''}
      </div>
      <div class="doc-table-scroll" tabindex="0" role="region" aria-label="What is inside ${escapeHtml(p.title)}"><table class="doc-prop-table doc-pkg-parts">
        <thead><tr><th scope="col">Part</th><th scope="col" class="table-num">Stylesheet</th><th scope="col" class="table-num">Script</th></tr></thead>
        <tbody>
${shown.map((x) => `          <tr><th scope="row">${escapeHtml(x.name)}</th><td class="table-num" data-label="Stylesheet">${x.css ? '≈ ' + fmtKb(x.css) : '—'}</td><td class="table-num" data-label="Script">${x.js ? '≈ ' + fmtKb(x.js) : '—'}</td></tr>`).join('\n')}
${rest.length ? `          <tr><th scope="row">${rest.length} smaller parts</th><td class="table-num" data-label="Stylesheet">≈ ${fmtKb(restCss)}</td><td class="table-num" data-label="Script">≈ ${fmtKb(restJs)}</td></tr>` : ''}
        </tbody>
      </table></div>
    </div>
  </div>`;
}).join('\n\n');
/* the picker's data, safe inside a script element */
const packageJson = JSON.stringify({
  bundle: gzBytes('webzicon-ui.min.css') + gzBytes('webzicon-ui.min.js'),
  packages: pkgData.map((p) => ({ id: p.id, title: p.title, requires: p.requires, css: p.files.css ? p.files.css.gz : 0, js: p.files.js ? p.files.js.gz : 0 })),
  components: pages.filter((p) => p.package || !READING_GROUPS.includes(p.group))
    .map((p) => ({ slug: p.slug, title: p.title, group: p.group, package: p.package || 'core', alsoUses: (p.alsoUses || []).filter((id) => id !== p.package) })),
}).replace(/</g, '\\u003c');

const changelogHtml = renderChangelog(
  readFileSync(path.join(root, 'changelog.md'), 'utf8'),
  {
    roadmap: readFileSync(path.join(root, 'roadmap.md'), 'utf8'),
    limit: 10,
    sourceUrl: repoUrl + '/blob/main/changelog.md',
    roadmapUrl: repoUrl + '/blob/main/roadmap.md',
  },
);

/* The landing page's figures come from the build, never from hand-typed
   numbers that go stale: the page count from the manifest, and core's weight
   from the packages, which is why the build script runs this after them. */
const coreKb = (coreBytes / 1024).toFixed(0);

/* The starter page sits in the templates gallery beside the templates. */
const STARTER_CARD = {
  slug: 'starter',
  kind: 'start',
  title: 'Starter page',
  summary: 'The smallest complete page: a header with the theme switch, a main region and a '
    + 'footer, ready to copy as a first screen.',
  uses: ['Navbar', 'Theme switch', 'Cards', 'Buttons'],
};

/* The landing page lists the templates from the same list the gallery uses. */
const landingTemplates = [...TEMPLATES, STARTER_CARD].map((t) => [
  '        <article class="card lp-tpl-card">',
  '          <div class="lp-tpl-preview" data-preview-frame inert>',
  `            <iframe src="templates/${t.slug}.html" title="${escapeHtml(t.title)} preview" loading="lazy" tabindex="-1" aria-hidden="true"></iframe>`,
  '          </div>',
  '          <div class="card-body">',
  `            <h3 class="card-title"><a href="templates/${t.slug}.html">${escapeHtml(t.title)}</a></h3>`,
  `            <p>${escapeHtml(t.summary)}</p>`,
  '          </div>',
  '        </article>',
].join('\n')).join('\n');

const landing = readFileSync(path.join(srcDir, 'landing.html'), 'utf8')
  .replace('{{SITE_HEADER}}', () => siteHeader('', 'home'))
  .replace('{{SITE_FOOTER}}', () => siteFooter('', version))
  .replace('{{SITE_HEADER_CSS}}', () => SITE_HEADER_CSS)
  .replace('{{TEMPLATE_CARDS}}', () => landingTemplates)
  .replaceAll('{{TEMPLATE_COUNT}}', String(TEMPLATES.length + 1))
  .replaceAll('{{VERSION}}', version)
  .replaceAll('{{PAGE_COUNT}}', String(pages.length))
  .replaceAll('{{COMPONENT_COUNT}}', String(componentPageCount))
  .replace('{{TOKEN_COUNT}}', String(tiers.primitive.size + tiers.semantic.size + tiers.component.size))
  .replace('{{CORE_KB}}', coreKb)
  .replaceAll('{{SITE_URL}}', siteUrl)
  .replaceAll('{{REPO_URL}}', repoUrl)
  .replaceAll('{{CDN_URL}}', cdnUrl);
writeFileSync(path.join(root, 'index.html'), landing);

/* The showcase is written by hand, but its header is the site's shared one,
   written between markers so the three site pages cannot drift apart. */
{
  const file = path.join(root, 'showcase.html');
  const page = readFileSync(file, 'utf8');
  const begin = '  <!-- site-header:begin (generated by build/docs.mjs) -->\n';
  const end = '  <!-- site-header:end -->';
  const a = page.indexOf(begin);
  const b = page.indexOf(end);
  if (a < 0 || b < a) throw new Error('showcase.html: the site-header markers are missing');
  let next = page.slice(0, a + begin.length) + siteHeader('', 'showcase') + '\n' + page.slice(b);
  const cssBegin = '    /* site-header-css:begin */\n';
  const cssEnd = '    /* site-header-css:end */';
  const c = next.indexOf(cssBegin);
  const d = next.indexOf(cssEnd);
  if (c < 0 || d < c) throw new Error('showcase.html: the site-header-css markers are missing');
  next = next.slice(0, c + cssBegin.length) + SITE_HEADER_CSS + '\n' + next.slice(d);
  if (next !== page) writeFileSync(file, next);
}

/* ----------  site.js  ---------- */
/* Shared chrome for the pages outside the docs SPA. The accent list is filled
   in from tokens/accents.json so the picker on the landing page and the
   showcase cannot fall behind the accents the stylesheet actually ships. */

const accentConfigRecipes = JSON.parse(readFileSync(path.join(root, 'tokens', 'recipes.json'), 'utf8'));
const siteAccents = Object.entries(accentConfig.accents)
  .map(([name, meta]) => ({ name, label: meta.label, step: meta.base }));
const siteRecipes = Object.entries(accentConfigRecipes.recipes)
  .map(([name, r]) => ({ name, label: r.label }));
const siteJs = readFileSync(path.join(srcDir, 'site.js'), 'utf8')
  .replace('{{ACCENTS}}', JSON.stringify(siteAccents, null, 2))
  .replace('{{RECIPES}}', JSON.stringify(siteRecipes, null, 2));
writeFileSync(path.join(root, 'site.js'), siteJs);

/* site.css: the settings every site page shares (the reading measure), linked
   after the library stylesheet so it overrides the library's defaults */
writeFileSync(path.join(root, 'site.css'), readFileSync(path.join(srcDir, 'site.css'), 'utf8'));

const CLASSES_MARK = '<!--wz-classes-->';

/* ----------  Keyboard  ---------- */
/* One source, docs/src/keyboard.json, for every component's keys. Each
   component page gets a Keyboard section from it, and the Accessibility page
   lists them all by group, so the two can never disagree. A row marked
   "browser" comes from the native element the component is built on rather
   than from webzicon-ui.js. */
const keyboard = JSON.parse(readFileSync(path.join(srcDir, 'keyboard.json'), 'utf8'));
const KEY_LABEL = {
  ArrowUp: ['↑', 'Up Arrow'], ArrowDown: ['↓', 'Down Arrow'],
  ArrowLeft: ['←', 'Left Arrow'], ArrowRight: ['→', 'Right Arrow'],
};
const NAMED_KEYS = new Set(['Tab', 'Enter', 'Space', 'Escape', 'Home', 'End', 'PageUp', 'PageDown', 'Delete', 'Backspace',
  'Shift', 'Ctrl', 'Alt', 'Cmd', 'CapsLock', 'ContextMenu', 'Printable characters', ...Object.keys(KEY_LABEL)]);
function kbdOne(key) {
  if (KEY_LABEL[key]) return `<kbd><span aria-hidden="true">${KEY_LABEL[key][0]}</span><span class="sr-only">${KEY_LABEL[key][1]}</span></kbd>`;
  if (key === 'Printable characters') return 'Typing';
  if (key === 'ContextMenu') return '<kbd>Menu</kbd>';
  if (key === 'CapsLock') return '<kbd>Caps Lock</kbd>';
  return `<kbd>${escapeHtml(key)}</kbd>`;
}
function kbdHtml(combo) {
  const parts = combo.split('+');
  for (const p of parts) {
    if (!NAMED_KEYS.has(p) && !/^([A-Z0-9?/*,.]|F\d{1,2})$/.test(p)) throw new Error(`keyboard.json: unknown key "${p}" in "${combo}"`);
  }
  return parts.length === 1 ? kbdOne(parts[0]) : `<kbd>${parts.map(kbdOne).join('')}</kbd>`;
}
function keyboardGroupsOf(slug) {
  const entry = keyboard[slug];
  if (!entry) return [];
  return entry.sections || [{ name: null, keys: entry.keys }];
}
function keyboardRows(keys) {
  return keys.map((k) => {
    if (!Array.isArray(k.keys) || !k.keys.length || !k.action) throw new Error('keyboard.json: a row needs keys and an action');
    if (/—/.test(k.action)) throw new Error(`keyboard.json: no em dashes ("${k.action.slice(0, 40)}…")`);
    const keysCell = k.keys.map(kbdHtml).join(' <span class="doc-kb-or">or</span> ');
    const from = k.browser ? ' <span class="badge badge-gray doc-kb-browser">Browser</span>' : '';
    return `        <tr><th scope="row" class="doc-kb-keys">${keysCell}</th><td class="desc">${noteHtml(k.action)}${from}</td></tr>`;
  });
}
function keyboardTable(label, keys) {
  return [
    `  <div class="doc-table-scroll" tabindex="0" role="region" aria-label="${escapeHtml(label)} keys">`,
    '    <table class="doc-prop-table doc-kb-table">',
    '      <thead><tr><th scope="col">Keys</th><th scope="col" class="desc">What happens</th></tr></thead>',
    '      <tbody>',
    ...keyboardRows(keys),
    '      </tbody>',
    '    </table>',
    '  </div>',
  ].join('\n');
}
for (const slug of Object.keys(keyboard)) {
  if (!pages.some((p) => p.slug === slug)) throw new Error(`keyboard.json: unknown page "${slug}"`);
}
function keyboardSection(page) {
  const entry = keyboard[page.slug];
  if (!entry) return '';
  const groups = keyboardGroupsOf(page.slug);
  const all = groups.flatMap((g) => g.keys);
  const native = all.every((k) => k.browser);
  const someNative = all.some((k) => k.browser);
  const lead = entry.intro ? noteHtml(entry.intro) + ' '
    : native ? 'The browser provides these keys, because the component is built on a native element. '
    : 'These keys work once <code>webzicon-ui.js</code> is loaded. ';
  const tail = someNative && !native ? 'A row marked Browser comes from the native element itself. ' : '';
  return [
    `<section id="${page.slug}-keyboard" class="doc-section">`,
    '  <h2 class="doc-section-title">Keyboard</h2>',
    `  <p class="doc-section-desc">${lead}${tail}The <a href="?page=accessibility#a11y-keyboard">Accessibility page</a> lists every component's keys in one place.</p>`,
    ...groups.map((g) => (g.name ? `  <h3 class="doc-kb-name">${escapeHtml(g.name)}</h3>\n` : '') + keyboardTable(g.name || entry.name, g.keys)),
    '</section>',
  ].join('\n');
}
/* The Accessibility page's reference: a group per sidebar group, a tbody per
   component so the filter shows or hides a component whole. */
const keyboardReference = (() => {
  const out = [];
  let count = 0;
  for (const g of manifest.groups) {
    if (READING_GROUPS.includes(g.title)) continue;
    const members = [...g.pages].sort(byTitle).filter((p) => keyboard[p.slug]);
    if (!members.length) continue;
    out.push(`<div class="doc-kb-group" data-kb-group>`, `  <h3 class="doc-kb-group-title">${escapeHtml(g.title)}</h3>`,
      `  <div class="doc-table-scroll" tabindex="0" role="region" aria-label="${escapeHtml(g.title)} keys">`,
      '    <table class="doc-prop-table doc-kb-table doc-kb-ref">',
      '      <thead><tr><th scope="col">Component</th><th scope="col">Keys</th><th scope="col" class="desc">What happens</th></tr></thead>');
    for (const p of members) {
      for (const sec of keyboardGroupsOf(p.slug)) {
        count++;
        const name = sec.name || keyboard[p.slug].name || p.title;
        const rows = keyboardRows(sec.keys).map((r) => r.replace('<th scope="row" class="doc-kb-keys">', '<td class="doc-kb-keys">').replace('</th><td class="desc">', '</td><td class="desc">'));
        rows[0] = rows[0].replace('<tr>', `<tr><th scope="rowgroup" rowspan="${rows.length}"><a href="${p.slug}.html#${p.slug}-keyboard">${escapeHtml(name)}</a></th>`);
        out.push(`      <tbody data-kb-item data-kb-text="${escapeHtml((name + ' ' + sec.keys.map((k) => k.keys.join(' ') + ' ' + k.action).join(' ')).toLowerCase())}">`, ...rows, '      </tbody>');
      }
    }
    out.push('    </table>', '  </div>', '</div>');
  }
  return { html: out.join('\n'), count };
})();

/* ----------  API and events index  ---------- */
/* Which namespaces each page's JavaScript reference documents, worked out once
   so the page loop and the index agree. The index lists every public name and
   every event in one place, each linked to the reference block that documents
   it, so a reader who knows a name can find its page without guessing. */
const pageApiNames = new Map(pages.map((page) => [page.slug, [...new Set([
  ...namespacesFor(pageInfo.get(page.slug).used, api),
  ...(page.jsApi || []).filter((n) => api.namespaces.has(n)),
])].sort()]));

const apiAnchor = (slug, name) => `${slug}.html#${slug}-js-${name.replace(/[^\w-]/g, '-')}`;
const apiPagesFor = (name) => pages.filter((p) => p.jsReference !== false && pageApiNames.get(p.slug).includes(name));
const apiPageLinks = (name) => apiPagesFor(name)
  .map((p) => `<a href="${apiAnchor(p.slug, name)}">${escapeHtml(p.title)}</a>`).join(', ') || '—';

function apiIndexHtml() {
  const names = [...api.namespaces.keys()].sort((a, b) => a.replace(/^[.]/, '').localeCompare(b.replace(/^[.]/, '')));
  const nsRows = names.map((name) => {
    const ns = api.namespaces.get(name);
    const label = ns.attributeOnly ? `<code>${escapeHtml(name)}</code>`
      : `<code>WebziconUI.${name}${ns.callable ? '()' : ''}</code>`;
    const reach = [];
    if (ns.hooks.length) reach.push('markup: ' + ns.hooks.map((h) => `<code>${escapeHtml(h)}</code>`).join(', '));
    const named = ns.methods.filter((m) => m.name).map((m) => `<code>${m.name}</code>`);
    if (named.length) reach.push('methods: ' + named.join(', '));
    if (ns.callable) reach.push('called directly');
    for (const inst of ns.instances) reach.push(`per element: <code>element.${inst.property}</code>`);
    if (ns.events.length) reach.push(`${ns.events.length} event${ns.events.length === 1 ? '' : 's'}`);
    const home = apiPagesFor(name)[0];
    const text = [name, ...ns.hooks, ...ns.methods.map((m) => m.name || ''), ...ns.events.map((e) => e.name)].join(' ').toLowerCase();
    return { group: home ? home.group : 'Other', row: `          <tr data-api-item data-api-text="${escapeHtml(text)}"><td>${label}</td><td class="desc">${reach.join('; ') || '—'}</td><td>${apiPageLinks(name)}</td></tr>` };
  });
  /* grouped as the sidebar groups the pages that document them */
  const groupOrder = [...manifest.groups.map((g) => g.title), 'Other'];
  const nsGroups = groupOrder.map((g) => ({ g, rows: nsRows.filter((r) => r.group === g).map((r) => r.row) })).filter((x) => x.rows.length);

  const eventRows = [...api.events.keys()].sort().map((eventName) => {
    const e = api.events.get(eventName);
    const owners = names.filter((n) => api.namespaces.get(n).events.some((x) => x.name === eventName));
    const detail = e.detail.length
      ? e.detail.map((d) => `<code>${d}</code>`).join(', ')
        + ((e.optional || []).length ? ', and sometimes ' + e.optional.map((d) => `<code>${d}</code>`).join(', ') : '')
      : 'no payload';
    const firedBy = owners.map((n) => {
      const ns = api.namespaces.get(n);
      return `<code>${escapeHtml(ns.attributeOnly ? n : 'WebziconUI.' + n)}</code>`;
    }).join(', ') || '—';
    const seen = new Set();
    const links = owners.flatMap((n) => apiPagesFor(n).filter((p) => !seen.has(p.slug) && seen.add(p.slug))
      .map((p) => `<a href="${apiAnchor(p.slug, n)}">${escapeHtml(p.title)}</a>`));
    return `          <tr data-api-item data-api-text="${escapeHtml((eventName + ' ' + e.detail.join(' ') + ' ' + owners.join(' ')).toLowerCase())}"><td><code>${eventName}</code></td><td>${detail}</td><td>${firedBy}</td><td>${links.join(', ') || '—'}</td></tr>`;
  });

  return [
    '  <div id="api-index-names" class="doc-subsection">',
    `    <h2 class="doc-subsection-title">Names (${names.length})</h2>`,
    '    <p class="doc-section-desc">Every member of <code>window.WebziconUI</code>, plus the components that have no namespace and are reached through an attribute alone, grouped as the sidebar groups the pages that document them. "Markup" is the selector the script initializes on its own, "methods" are what you call yourself, and "per element" is the handle the script puts on an initialized element. <code>WebziconUI.init(root)</code> is not listed because every component uses it; the <a href="install.html#install-lifecycle">lifecycle section</a> covers it with <code>destroy</code>, <code>observe</code> and <code>refresh</code>.</p>',
    '    <div class="doc-table-scroll" tabindex="0" role="region" aria-label="Every public name in webzicon-ui.js">',
    '      <table class="doc-prop-table">',
    '        <thead><tr><th scope="col">Name</th><th scope="col">How you reach it</th><th scope="col">Documented on</th></tr></thead>',
    ...nsGroups.flatMap(({ g, rows }) => [
      '        <tbody data-api-group>',
      `          <tr class="doc-api-group"><th scope="colgroup" colspan="3">${escapeHtml(g)}</th></tr>`,
      ...rows,
      '        </tbody>',
    ]),
    '      </table>',
    '    </div>',
    '  </div>',
    '  <div id="api-index-events" class="doc-subsection">',
    `    <h2 class="doc-subsection-title">Events (${eventRows.length})</h2>`,
    '    <p class="doc-section-desc">Every event the script fires. They all bubble, so you can listen on the component, on a container or on <code>document</code>. The <code>event.detail</code> column lists what each one carries; follow the link for when it fires.</p>',
    '    <div class="doc-table-scroll" tabindex="0" role="region" aria-label="Every event webzicon-ui.js fires">',
    '      <table class="doc-prop-table">',
    '        <thead><tr><th scope="col">Event</th><th scope="col">event.detail</th><th scope="col">Fired by</th><th scope="col">Documented on</th></tr></thead>',
    '        <tbody data-api-group>',
    ...eventRows,
    '        </tbody>',
    '      </table>',
    '    </div>',
    '  </div>',
  ].join('\n');
}
const apiIndex = apiIndexHtml();

/* ----------  spelling  ---------- */
/* The docs, the hand-written sources and the public Markdown use American
   spelling (build/spelling.mjs says why). The changelog is a historical
   record and is left as it was written. */
{
  const spellFiles = [
    ...readdirSync(path.join(srcDir, 'pages')).map((f) => path.join('docs', 'src', 'pages', f)),
    ...readdirSync(srcDir).filter((f) => /[.](html|json|js)$/.test(f)).map((f) => path.join('docs', 'src', f)),
    ...readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.css')).map((f) => path.join('src', f)),
    'webzicon-ui.js', 'theme.js', 'docs/docs.js', 'docs/docs.css',
    ...readdirSync(path.join(srcDir, 'templates')).map((f) => path.join('docs', 'src', 'templates', f)),
    ...readdirSync(path.join(root, 'tokens')).filter((f) => f.endsWith('.json')).map((f) => path.join('tokens', f)),
    /* the build scripts write text into the generated files (code samples,
       banners, package titles), so they are checked too; spelling.mjs lists
       the British forms on purpose */
    ...readdirSync(path.join(root, 'build')).filter((f) => /[.](mjs|json)$/.test(f) && f !== 'spelling.mjs').map((f) => path.join('build', f)),
    'README.md', 'CONTRIBUTING.md', 'maintainer_guide.md', 'SECURITY.md', 'dependencies.md',
    'SUPPORT.md', 'design_philosophy.md', 'third_party_notices.md', 'CODE_OF_CONDUCT.md',
    '.github/pull_request_template.md',
  ];
  const spellErrors = [];
  for (const rel of spellFiles) {
    for (const hit of britishForms(readFileSync(path.join(root, rel), 'utf8'))) {
      spellErrors.push(`${rel}:${hit.line}: "${hit.word}"`);
    }
  }
  if (spellErrors.length) {
    console.error(`docs: ${spellErrors.length} British spelling(s); the docs use American spelling:`);
    for (const e of spellErrors.slice(0, 40)) console.error('  ' + e);
    process.exit(1);
  }
}

/* ----------  Starter page  ---------- */
/* One complete page somebody can copy, save beside the three library files
   and open. The source in docs/src/starter.html is exactly what the docs
   page shows, so the copy and the original cannot drift. The build also
   writes a served copy to templates/, with its paths pointed one folder up,
   so the tests can open it, run axe on it and click its dialog open: what
   people paste is what the tests checked. */
const starterSource = readFileSync(path.join(srcDir, 'starter.html'), 'utf8');
const starterSample = escapeHtml(starterSource.replace(/\s+$/, ''));
let starterPreview = '';
const starterServed = (() => {
  let html = starterSource;
  for (const [attr, file] of [['href', 'webzicon-ui.css'], ['src', 'theme.js'], ['src', 'webzicon-ui.js']]) {
    const from = `${attr}="${file}"`;
    if (html.split(from).length !== 2) throw new Error(`starter.html: expected one ${from}`);
    html = html.replace(from, `${attr}="../${file}"`);
  }
  /* The Starter Page shows this version running in a frame: the source with
     its paths pointed up and nothing else, so the frame holds exactly the page
     people copy, without the site's way back to the gallery. */
  starterPreview = html;
  /* Site chrome on the served copy only, so it joins the gallery like the
     other templates: the site stylesheet, the page name the zoom from its
     card needs, and the way back. tests/starter.spec.mjs strips exactly
     these three and expects the source again. */
  const add = (from, to) => {
    if (html.split(from).length !== 2) throw new Error(`starter.html: expected one ${from}`);
    html = html.replace(from, to);
  };
  add('<html lang="en">', '<html lang="en" data-template-page>');
  add('<link rel="stylesheet" href="../webzicon-ui.css">', '<link rel="stylesheet" href="../webzicon-ui.css">\n  <link rel="stylesheet" href="../site.css">');
  add('<a class="navbar-brand" href="#main">My application</a>', `<a class="navbar-brand" href="#main">My application</a>\n    ${BACK_TO_TEMPLATES}`);
  return html;
})();

let built = 0;
const generated = new Map(); /* slug -> fragment html, for validation */
const documentedNamespaces = [];
let anatomyPages = 0;
for (const [pageIndex, page] of pages.entries()) {
  const source = readFileSync(path.join(srcDir, 'pages', page.slug + '.html'), 'utf8');
  /* Placeholders are filled in BEFORE processExamples, not after. The code
     panel under an example is extracted from that example's own markup, so
     substituting later meant a generated demo showed its placeholder rather
     than its markup -- the Buttons page displayed a literal {{RECIPE_DEMOS}}
     as the sample somebody was invited to copy. */
  const filled = source
    .replaceAll('{{VERSION}}', version)
    .replaceAll('{{CDN_URL}}', cdnUrl)
    .replaceAll('{{COMPONENT_PAGES}}', String(componentPageCount))
    .replaceAll('{{CSS_ONLY_COUNT}}', String(cssOnlyCount))
    .replaceAll('{{TEMPLATE_COUNT}}', String(TEMPLATES.length + 1))
    .replace('{{COMPONENT_GROUPS}}', () => componentGroupCards)
    .replace('{{CHANGELOG}}', () => changelogHtml)
    .replace('{{ICON_GALLERY}}', () => iconGallery)
    .replace('{{ICON_COUNT}}', () => String(iconManifest.groups.reduce((n, g) => n + g.icons.length, 0)))
    .replace('{{BRAND_GALLERY}}', () => brandGallery)
    .replace('{{BRANDS_UNAVAILABLE}}', () => brandsUnavailable)
    .replace('{{BRAND_COUNT}}', () => String(brandCount))
    .replace(/\{\{BRAND_COLOR_TABLE:([a-z0-9,-]+)\}\}/g, (m, list) => brandColorTable(list.split(',')))
    .replace('{{PACKAGE_SUMMARY}}', () => packageSummary)
    .replace('{{PACKAGE_SECTIONS}}', () => packageSections)
    .replace('{{PACKAGE_DATA}}', () => packageJson)
    .replace('{{FILE_SIZES}}', () => fileSizeTable)
    .replace('{{API_INDEX}}', () => apiIndex)
    .replaceAll('{{CORE_SHARE}}', coreShare)
    .replace('{{TEMPLATES}}', () => templateCards())
    .replace('{{STARTER}}', () => starterSample)
    .replace('{{RECIPE_DEMOS}}', () => recipeDemos)
    .replace('{{RECIPE_TABLE}}', () => recipeTable)
    .replace('{{BADGE_RECIPES}}', () => badgeRecipeDemos)
    .replace('{{ALERT_RECIPES}}', () => alertRecipeDemos)
    .replace('{{INPUT_RECIPES}}', () => inputRecipeDemos)
    .replace('{{CARD_RECIPES}}', () => cardRecipeDemos)
    .replace('{{STYLE_PICKER}}', () => stylePicker)
    .replace('{{STYLE_TABLE}}', () => styleTable)
    .replace('{{STYLE_COMPARE}}', () => styleCompare)
    .replace('{{COLOR_RAMPS}}', () => colorRamps)
    .replace('{{TOKEN_SCALES}}', () => tokenScales)
    .replace('{{SIZE_TABLE}}', () => sizeTableHtml)
    .replace('{{TOKEN_TIERS}}', () => tierTableHtml)
    .replace('{{TOKEN_KNOBS}}', () => componentTokenHtml)
    .replace('{{KEYBOARD_REFERENCE}}', () => keyboardReference.html)
    .replaceAll('{{KEYBOARD_COUNT}}', String(keyboardReference.count));

  const content = processExamples(fillSizes(filled))
    .replace(/href="([\w-]+)\.html(#[\w-]+)?"/g, 'href="?page=$1$2"')
    /* only a component page has a requirements and package line: the reading
       groups (Getting Started, Theming, Guides) are about using the library,
       and say in their own text when a page's feature needs a script */
    .replace(/<h2 class="doc-section-title">[\s\S]*?<\/h2>/, (heading) => !isComponentPage(page)
      ? heading : heading + '\n  ' + requiresLine(pageInfo.get(page.slug), page));
  /* A page may claim a namespace it documents but does not demonstrate
     imperatively — WebziconUI.tooltip.hide() on an otherwise CSS-only
     page, for instance. Explicit, so the coverage gate stays honest. */
  const apiNames = pageApiNames.get(page.slug);
  documentedNamespaces.push(...apiNames);
  const apiBlock = page.jsReference === false ? '' : apiSection(page.slug, apiNames);
  /* a component with fewer than three parts has no structure worth drawing */
  const parts = anatomySource ? anatomyOf(anatomySource.markup, known) : [];
  const anatomyBlock = page.anatomy === false || countParts(parts) < 3
    ? '' : anatomySection(page.slug, parts);
  if (anatomyBlock) anatomyPages++;
  if (!isGuide(page) && page.slug !== 'changelog') collectClassUse(page.slug, content);
  const fragment = [
    `<div class="doc-content" data-slug="${page.slug}" data-title="${escapeHtml(page.title)}">`,
    `  <h1 class="sr-only" tabindex="-1">${escapeHtml(page.title)} — Webzicon UI documentation</h1>`,
    content,
    /* only a page with keys gets the section; no line otherwise */
    ...(keyboard[page.slug] ? [keyboardSection(page)] : []),
    CLASSES_MARK,
    anatomyBlock,
    apiBlock,
    pageFooter(page),
    pagerSection(pageIndex),
    '</div>',
  ].join('\n');
  /* written after the loop, once every page's classes are known */
  generated.set(page.slug, fragment);
  built++;
}

/* Every page has been read, so every class can now be given its home page
   and each page its classes table. */
const classHomeOf = computeClassHomes();
for (const page of pages) {
  const html = generated.get(page.slug).replace(CLASSES_MARK, () => classesSection(page.slug, page.title, classHomeOf));
  writeFileSync(path.join(outDir, 'pages', page.slug + '.html'), html);
  generated.set(page.slug, html);
}

/* ----------  Page templates  ---------- */
/* Whole screens, built only from documented components, written out as
   standalone pages people can open and read the source of. Components
   documented one at a time never show how they compose, and composition is
   where most of the real decisions are. */

mkdirSync(path.join(root, 'templates'), { recursive: true });
writeFileSync(path.join(root, 'templates', 'starter.html'), starterServed);
writeFileSync(path.join(root, 'templates', 'starter-preview.html'), starterPreview);
/* the copies the gallery offers for download (see renderTemplateDownload) */
mkdirSync(path.join(root, 'templates', 'download'), { recursive: true });
writeFileSync(path.join(root, 'templates', 'download', 'starter.html'), readFileSync(path.join(srcDir, 'starter.html'), 'utf8'));
for (const template of TEMPLATES) {
  const body = readFileSync(path.join(srcDir, 'templates', template.slug + '.html'), 'utf8');
  writeFileSync(
    path.join(root, 'templates', template.slug + '.html'),
    renderTemplate({ ...template, body: body.replace(/\s+$/, ''), version }),
  );
  writeFileSync(path.join(root, 'templates', 'download', template.slug + '.html'),
    renderTemplateDownload({ ...template, body: body.replace(/\s+$/, ''), version }));
}
writeFileSync(path.join(root, 'templates', 'index.html'), renderGallery({ version, starter: STARTER_CARD }));

/* ----------  Sitemap  ---------- */
/* Absolute URLs built from the same siteUrl constant the social tags use.
   Every docs page is listed at its static address (docs/<slug>), which the
   stage script writes with the page's content, title and description already
   in place, so a crawler reads each page without running script. The
   addresses carry no ".html": Cloudflare Pages serves every page at its clean
   address and redirects the .html form there, so the sitemap and the
   canonical links name the address that answers without a redirect. */

/* No <lastmod>. We do not track a per-page modification date, so the only
   value available is "whenever the build ran" -- which claims every page
   changed today, is false, and is exactly the kind of untrustworthy signal a
   search engine learns to discount. It would also make the build
   non-deterministic: the sitemap would differ every day, and CI's
   "generated files are in sync" check would fail on a commit nobody made. */
const sitemapUrls = [
  { loc: `${siteUrl}/`, priority: '1.0' },
  { loc: `${siteUrl}/showcase`, priority: '0.6' },
  { loc: `${siteUrl}/docs/`, priority: '0.9' },
  ...pages
    .filter((p) => p.slug !== 'index')
    .map((p) => ({ loc: `${siteUrl}/docs/${p.slug}`, priority: '0.7' })),
  ...TEMPLATES.map((t) => ({ loc: `${siteUrl}/templates/${t.slug}`, priority: '0.6' })),
  { loc: `${siteUrl}/templates/`, priority: '0.7' },
  /* not the starter page: it is a file to copy, and the staged copy is noindex */
];

writeFileSync(path.join(root, 'sitemap.xml'), [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapUrls.map(({ loc, priority }) => [
    '  <url>',
    `    <loc>${loc.replace(/&/g, '&amp;')}</loc>`,
    `    <priority>${priority}</priority>`,
    '  </url>',
  ].join('\n')),
  '</urlset>',
  '',
].join('\n'));

/* A sitemap nothing points at is a sitemap nothing finds. */
writeFileSync(path.join(root, 'robots.txt'), [
  'User-agent: *',
  'Allow: /',
  '',
  `Sitemap: ${siteUrl}/sitemap.xml`,
  '',
].join('\n'));

/* ----------  Search index  ---------- */
/* Built from the fragments just generated, so it can never describe a page
   that is not there. Section-level, so a hit links to the part of the page
   that answers the question rather than the top of a long one. */

const searchIndex = buildSearchIndex(
  pages.map((p) => ({ slug: p.slug, title: p.title, html: generated.get(p.slug) || '' })),
);
writeFileSync(path.join(outDir, 'search-index.json'), JSON.stringify(searchIndex));
const searchSections = searchIndex.reduce((n, p) => n + p.sections.length, 0);

/* ----------  Validation: manifest coverage + internal links  ---------- */

const errors = [];

/* ----------  One page template  ---------- */
/* Every component page answers the same three questions in the same place:
   when to use the component (and when to use something else), how it works
   for people using assistive technology, and which classes or script calls
   it is made of. The first two are written by hand, so the build checks
   they are there; the third is generated. Problems join the other
   validation errors, so a missing section never hides a broken link. */
{
  const problems = errors;
  for (const page of pages) {
    if (READING_GROUPS.includes(page.group)) continue;
    const html = generated.get(page.slug);
    if (!/<h2 class="doc-subsection-title">When to use/.test(html)) problems.push(`${page.slug}: no "When to use" section`);
    if (!/<h2 class="doc-subsection-title">Accessibility/.test(html)) problems.push(`${page.slug}: no "Accessibility" section`);
    if (!html.includes(`id="${page.slug}-classes"`) && !html.includes(`id="${page.slug}-js-api"`)) {
      problems.push(`${page.slug}: neither a classes table nor a JavaScript reference`);
    }
  }
}


/* every fragment must be in the manifest (and the loop above already
   fails hard if a manifest entry has no fragment) */
const slugSet = new Set(pages.map((p) => p.slug));
for (const file of readdirSync(path.join(srcDir, 'pages'))) {
  const slug = file.replace(/\.html$/, '');
  if (file.endsWith('.html') && !slugSet.has(slug)) {
    errors.push(`orphan fragment not in manifest: docs/src/pages/${file}`);
  }
}

/* internal links must resolve: ?page= targets exist; #anchors exist */
const idsOf = (html) => new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
for (const [slug, html] of generated) {
  const ids = idsOf(html);
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|tel:|\.\.\/)/.test(href)) continue;
    const [target, anchor] = href.split('#');
    if (target === '') {
      if (anchor && !ids.has(anchor)) errors.push(`${slug}: broken anchor #${anchor}`);
    } else if (target.startsWith('?page=')) {
      const targetSlug = target.slice('?page='.length);
      if (!generated.has(targetSlug)) errors.push(`${slug}: broken link to ${target}`);
      else if (anchor && !idsOf(generated.get(targetSlug)).has(anchor)) {
        errors.push(`${slug}: broken anchor ${target}#${anchor}`);
      }
    } else if (target.endsWith('.html')) {
      errors.push(`${slug}: unrewritten page link ${href} (should be ?page=…)`);
    }
  }
}

/* every auto-init hook in webzicon-ui.js must be demonstrated live by some
   page (escaped samples don't count). Known gaps are listed explicitly so
   a future omission still fails the build. */
const KNOWN_UNDEMONSTRATED = new Set([
  'data-back-to-top',    /* the live one is the docs shell's own, not a page fragment's */
  'data-offline-banner', /* only appears while offline; needs a simulated demo */
  'data-exit-page',      /* a working one navigates the reader off the docs, and its
                            triple-Shift shortcut is global — the page shows the markup
                            as a sample instead, deliberately */
]);
const demonstrated = new Set([...pageInfo.values()].flatMap((i) => i.used));
for (const h of hooks) {
  const key = h.attrs[0] || ('.' + h.classes[0]);
  if (!demonstrated.has(key) && !KNOWN_UNDEMONSTRATED.has(key)) errors.push(`no docs page demonstrates the ${h.sel} hook`);
}

/* Every public namespace and every event must reach a page. A feature no
   page documents is a feature nobody can use, which is exactly the gap this
   generator exists to close — so it fails the build rather than going
   quietly missing again. Entries listed here are deliberately internal. */
const KNOWN_UNDOCUMENTED = new Set([
  'init',           /* WebziconUI.init(root) — covered on the Introduction page in prose */
]);
const documented = new Set(documentedNamespaces);
for (const [name, ns] of api.namespaces) {
  if (documented.has(name) || KNOWN_UNDOCUMENTED.has(name)) continue;
  if (KNOWN_UNDEMONSTRATED.has(name)) continue; /* documented as a sample; see above */
  errors.push(`no docs page documents WebziconUI.${name} (${ns.methods.map((m) => m.name || '()').join(', ') || 'attribute-only'})`);
}
const documentedEvents = new Set();
for (const name of documented) {
  for (const e of api.namespaces.get(name).events) documentedEvents.add(e.name);
}
for (const name of api.events.keys()) {
  if (!documentedEvents.has(name)) errors.push(`no docs page documents the ${name} event`);
}

/* Every example must carry its copy button (and, with a preview, its view
   switch). An example with no way to see or copy its markup is a screenshot -- the reader can look at it but cannot use
   it, which is the opposite of what the page is for. A count rather than a
   spot check, because the failure was silent: the generator was not visiting
   the block at all, so nothing looked wrong in the page source.

   data-no-source on the header opts one out. It is for a live tool whose
   markup is generated and would not run if pasted -- the theme generator and
   the style picker -- and it sits on the header rather than the example so
   the block is still processed and can still be the one the anatomy reads. */
for (const [slug, html] of generated) {
  const examples = (html.match(/<div class="doc-example">/g) || []).length;
  const bars = (html.match(/<button type="button" class="doc-copy copy-btn"/g) || []).length;
  /* matched as the header attribute, not as bare text -- the changelog page
     describes this marker in prose and would otherwise count itself out */
  const exempt = (html.match(/<div class="doc-example-header" data-no-source>/g) || []).length;
  if (examples - exempt !== bars) {
    errors.push(`${slug}: ${examples - exempt - bars} of ${examples} examples have no code to see and copy`);
  }
}

/* parts used outside the container they need */
errors.push(...structuralProblems(generated));

if (errors.length) {
  console.error('docs validation failed:');
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}

const tally = {};
for (const info of pageInfo.values()) tally[info.tier] = (tally[info.tier] || 0) + 1;
console.log(`docs: sitemap.xml written with ${sitemapUrls.length} URLs, plus robots.txt.`);
console.log(`docs: search index built for ${searchIndex.length} pages and ${searchSections} sections (${Math.round(JSON.stringify(searchIndex).length / 1024)} KB).`);
console.log(`docs: landing page + shell + ${built} page fragments generated (v${version}); links + manifest + hooks validated. Tiers: ${JSON.stringify(tally)}`);
const noteTotal = notesHit + notesMiss;
console.log(`docs: JavaScript reference generated for ${new Set(documentedNamespaces).size}/${api.namespaces.size} namespaces and ${api.events.size} events; ${notesHit}/${noteTotal} entries described (${Math.round((notesHit / noteTotal) * 100)}%).`);
const anatomyTotal = anatomyHit + anatomyMiss;
console.log(`docs: token tiers classified — ${tiers.primitive.size} primitive, ${tiers.semantic.size} semantic, ${knobCount} component knobs, ${tiers.component.size - knobCount} internal; all component-level properties described.`);
console.log(`docs: anatomy generated for ${anatomyPages} pages; ${anatomyHit}/${anatomyTotal} parts described (${anatomyTotal ? Math.round((anatomyHit / anatomyTotal) * 100) : 100}%).`);
console.log(`docs: classes tables generated; ${classesDescribed}/${classesListed} classes have a note (${classesListed ? Math.round((classesDescribed / classesListed) * 100) : 100}%).`);
