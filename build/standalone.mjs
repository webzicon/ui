/*  Webzicon UI — standalone component builds
 *  ---------------------------------------------------------------
 *  Some components are also shipped on their own for sites that don't
 *  use the library. The library stays the single source: the component's
 *  JS is sliced out of webzicon-ui.js and its CSS out of
 *  src/components.css between @standalone:start/end markers, then wrapped
 *  so it runs alone:
 *    dist/webzicon-toc.esm.js  ESM: named exports init/extract/version,
 *                           no globals, no auto-init (for bundlers)
 *    dist/webzicon-toc.js   IIFE exposing window.WebziconToc (+ auto-init
 *                           of [data-toc]); registers into WebziconUI.toc
 *                           when the library is present
 *    dist/webzicon-toc.css  the rules verbatim, preceded by scoped
 *                           defaults for every design token they use
 *                           (light values, with a dark block) so it works
 *                           unthemed and can be restyled by overriding
 *                           the custom properties
 *  Run via `npm run build` (after build.mjs, which produces the token
 *  values this reads).
 */

import { readFileSync, writeFileSync, mkdirSync } from './fs.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { prefixCss } from './prefix.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* The repository address lives once, in package.json's repository field. */
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const repoUrl = pkg.repository.url.replace('git+', '').replace(/[.]git$/, '');
const dist = path.join(root, 'dist');
mkdirSync(dist, { recursive: true });

function slice(source, name, file) {
  const start = source.indexOf(`/* @standalone:start ${name} */`);
  const end = source.indexOf(`/* @standalone:end ${name} */`);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`standalone markers for "${name}" not found in ${file}`);
  }
  return source.slice(source.indexOf('\n', start) + 1, end);
}

/* ----------  token values from the built stylesheet  ---------- */

const builtCss = readFileSync(path.join(root, 'webzicon-ui.css'), 'utf8');

function tokenBlock(selector) {
  const idx = builtCss.indexOf(`${selector} {`);
  if (idx === -1) throw new Error(`token block "${selector}" not found in webzicon-ui.css`);
  const body = builtCss.slice(idx, builtCss.indexOf('\n}', idx));
  const map = new Map();
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) map.set(m[1], m[2].trim());
  return map;
}

const lightTokens = tokenBlock(':root');
const darkTokens = tokenBlock('[data-theme="dark"]');

function resolve(name, themeMap, seen = new Set()) {
  if (seen.has(name)) return null;
  seen.add(name);
  const raw = themeMap.get(name) ?? lightTokens.get(name);
  if (raw === undefined) return null;
  /* follow var(--x) chains down to literals; leave other values as-is */
  return raw.replace(/var\(--([\w-]+)\)/g, (_, ref) => resolve(ref, themeMap, seen) ?? `var(--${ref})`);
}

/* ----------  In-Page Nav (progress-nav scrollspy)  ---------- */

const jsSource = readFileSync(path.join(root, 'webzicon-ui.js'), 'utf8');
const cssSource = readFileSync(path.join(root, 'src', 'components.css'), 'utf8');

const tocJs = slice(jsSource, 'toc', 'webzicon-ui.js');
const tocCss = slice(cssSource, 'toc', 'src/components.css');

const js = `/*! Webzicon In-Page Nav (progress-nav scrollspy) v${version} — standalone build
 *  Generated from webzicon-ui.js by build/standalone.mjs — do not edit.
 *  MIT License. ${repoUrl} */
(function () {
  'use strict';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

${tocJs.replace(/\n$/, '')}

  var api = {
    version: '${version}',
    init: tocInit,
    extract: tocExtract,
  };
  window.WebziconToc = api;
  /* inside the library, register as its toc component if that slot is empty */
  if (window.WebziconUI && !window.WebziconUI.toc) window.WebziconUI.toc = { init: tocInit };

  function boot() {
    document.querySelectorAll('[data-toc]').forEach(function (nav) { if (!nav.wzToc) tocInit(nav); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
`;

/* every design token the CSS references gets a scoped default */
const used = [...new Set([...tocCss.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]))]
  .filter((name) => !name.startsWith('toc-')); /* the component's own knobs are defined by its rules */
const missing = used.filter((name) => resolve(name, lightTokens) === null);
if (missing.length) throw new Error(`standalone toc: no token value for ${missing.join(', ')}`);

const decl = (themeMap) => used
  .map((name) => `  --${name}: ${resolve(name, themeMap)};`)
  .join('\n');

const css = `/*! Webzicon In-Page Nav (progress-nav scrollspy) v${version} — standalone build
 *  Generated from src/components.css by build/standalone.mjs — do not edit.
 *  MIT License. ${repoUrl}
 *
 *  Theming: the rules use design-token custom properties; the defaults
 *  below are scoped to .toc-nav so they never leak into your page.
 *  Override any of them (or --toc-indicator / --toc-track / --toc-stroke)
 *  on .toc-nav to restyle. The dark block applies under
 *  [data-theme="dark"], a .dark ancestor, or .dark on the nav itself. */

.toc-nav {
${decl(lightTokens)}
}

[data-theme="dark"] .toc-nav,
.dark .toc-nav,
.toc-nav.dark {
${decl(darkTokens)}
}

${tocCss.trim()}

/* The library's global reduced-motion rule isn't part of this build, so
   honor the preference for the component's own transitions here. */
@media (prefers-reduced-motion: reduce) {
  .toc-nav *,
  .toc-nav *::before,
  .toc-nav *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
`;

/* ESM variant for bundlers (the React wrapper imports this): same core,
   named exports, no auto-init and no globals */
const esm = `/*! Webzicon In-Page Nav (progress-nav scrollspy) v${version} — standalone ESM build
 *  Generated from webzicon-ui.js by build/standalone.mjs — do not edit.
 *  MIT License. ${repoUrl} */

function el(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

${tocJs.replace(/\n$/, '').replace(/^ {2}/gm, '')}

export const version = '${version}';
export const init = tocInit;
export const extract = tocExtract;
export default { version, init, extract };
`;

writeFileSync(path.join(dist, 'webzicon-toc.js'), js);
writeFileSync(path.join(dist, 'webzicon-toc.esm.js'), esm);
writeFileSync(path.join(dist, 'webzicon-toc.css'), prefixCss(css, 'webzicon-toc.css'));
console.log(`dist/webzicon-toc.{js,esm.js,css} built (v${version}; ${used.length} token defaults inlined).`);
