/*  ============================================================
 *  build/minify.mjs: production (.min) builds of every shipped file.
 *  ============================================================
 *  Runs after the other build steps. CSS goes through Lightning CSS and
 *  JavaScript through esbuild, both with syntax lowering off, so the output
 *  keeps the same modern CSS (layers, :has, @starting-style) and the same
 *  script behavior, only smaller. Maintainer-only: consumers use the files.
 *
 *  License notices survive: a file whose header carries third-party notices
 *  (the icon and brand stylesheets) keeps that header as a /*! comment, and
 *  every other file gets a one-line banner naming the library, the version
 *  and the license. The unminified files stay the readable source of truth.
 *  ============================================================ */

import { readFileSync, writeFileSync, existsSync } from './fs.mjs';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { transform: cssTransform, browserslistToTargets, Features } = require('lightningcss');
const browserslist = require('browserslist');
/* Targets from package.json's "browserslist", so the minifier keeps the
   -webkit- twins build/prefix.mjs added (without targets it merges them
   away). Every feature except vendor prefixes is excluded, so nothing is
   lowered: the minified file stays the same modern CSS as the readable one. */
const cssTargets = browserslistToTargets(browserslist(undefined, { path: root }));
const noLowering = Object.entries(Features)
  .filter(([name]) => !['VendorPrefixes', 'Selectors', 'MediaQueries', 'Colors'].includes(name))
  .reduce((all, [, bit]) => all | bit, 0);
/* The repository address lives once, in package.json's repository field. */
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const repoUrl = pkg.repository.url.replace('git+', '').replace(/[.]git$/, '');
const BANNER = `/*! Webzicon UI v${version} | MIT License | ${repoUrl} */\n`;

/* the file's leading comment, made legal (/*!) so the minifier keeps it */
function legalHeader(source) {
  const m = source.match(/^\/\*[\s\S]*?\*\//);
  return m ? m[0].replace(/^\/\*!?/, '/*!') + '\n' : '';
}

export function minifyCss(source, { keepHeader = false, filename = 'file.css' } = {}) {
  const header = keepHeader ? legalHeader(source) : BANNER;
  const body = keepHeader ? source.replace(/^\/\*[\s\S]*?\*\/\s*/, '') : source;
  const out = cssTransform({ filename, code: Buffer.from(body), minify: true, targets: cssTargets, exclude: noLowering });
  if (out.warnings.length) {
    throw new Error(`${filename}: Lightning CSS warnings:\n${out.warnings.map((w) => `  ${w.message}`).join('\n')}`);
  }
  return header + out.code.toString() + '\n';
}

export function minifyJs(source, { filename = 'file.js' } = {}) {
  const out = transformSync(source, { minify: true, legalComments: 'none', target: 'es2020', sourcefile: filename });
  return BANNER + out.code;
}

/* Minify one shipped file next to itself: name.css -> name.min.css. Returns
   the sizes for the build line. */
export function minifyFile(relPath, opts = {}) {
  const src = path.join(root, relPath);
  if (!existsSync(src)) throw new Error(`minify: ${relPath} does not exist`);
  const source = readFileSync(src, 'utf8');
  const isCss = relPath.endsWith('.css');
  const min = isCss ? minifyCss(source, { ...opts, filename: relPath }) : minifyJs(source, { filename: relPath });
  const dest = relPath.replace(/\.(css|js)$/, '.min.$1');
  writeFileSync(path.join(root, dest), min);
  return { file: dest, raw: Buffer.byteLength(source), min: Buffer.byteLength(min), gz: gzipSync(min).length };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const jobs = [
    ['webzicon-ui.css'],
    ['webzicon-ui.js'],
    ['theme.js'],
    ['webzicon-icons.css', { keepHeader: true }],
    ['webzicon-brands.css', { keepHeader: true }],
  ];
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  for (const [file, opts] of jobs) {
    const r = minifyFile(file, opts);
    console.log(`${r.file}: ${kb(r.raw)} -> ${kb(r.min)} (${kb(r.gz)} gzipped)`);
  }
}
