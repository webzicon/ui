/*  Release safety: checks on the repository itself, not on a page.
 *
 *  - The package lists exactly what it would publish. Without a "files"
 *    allowlist, `npm pack` takes everything git's ignore rules do not name,
 *    and it does not read a machine's global ignore file, so local working
 *    folders would be published.
 *  - Generated files have LF line endings. They are committed, and CI fails
 *    when a fresh build on Linux differs from them, which a CRLF file
 *    written on Windows would cause. */

import { test, expect } from '@playwright/test';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseChangelog } from '../build/changelog.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

test('package.json has a files allowlist of shipped files only, and each entry exists', () => {
  expect(Array.isArray(pkg.files) && pkg.files.length > 0).toBe(true);
  for (const entry of pkg.files) {
    expect(existsSync(path.join(root, entry)), entry + ' exists').toBe(true);
    /* nothing hidden, and none of the maintainer-only folders */
    expect(entry.startsWith('.'), entry).toBe(false);
    expect(/^(tests|build|docs|tokens|src|icons|design|templates|node_modules|_site)(\/|$)/.test(entry), entry).toBe(false);
    expect(/(srs|todo|session_log|changelog|checklist|review|candidates|analysis)/i.test(entry), entry).toBe(false);
  }
  /* the library's own files are all in it */
  for (const needed of ['webzicon-ui.css', 'webzicon-ui.min.css', 'webzicon-ui.js', 'webzicon-ui.min.js', 'webzicon-ui.d.ts', 'theme.js', 'packages/']) {
    expect(pkg.files, needed).toContain(needed);
  }
});

test('generated files have LF line endings', () => {
  const files = [
    'webzicon-ui.css', 'webzicon-ui.min.css', 'webzicon-ui.js', 'webzicon-ui.d.ts',
    'webzicon-icons.css', 'webzicon-brands.css', 'index.html', 'site.js', 'sitemap.xml',
    'docs/index.html', 'docs/search-index.json',
    ...readdirSync(path.join(root, 'docs', 'pages')).map((f) => 'docs/pages/' + f),
    ...readdirSync(path.join(root, 'packages')).map((f) => 'packages/' + f),
    ...readdirSync(path.join(root, 'dist')).map((f) => 'dist/' + f),
  ];
  const crlf = files.filter((f) => readFileSync(path.join(root, f), 'utf8').includes('\r'));
  expect(crlf).toEqual([]);
});

test('the version agrees everywhere a release states it', () => {
  /* package.json is the one source of the version, and the newest release
     in the changelog is that version. The release procedure in
     maintainer_guide.md changes the two together. */
  const { releases } = parseChangelog(readFileSync(path.join(root, 'changelog.md'), 'utf8'));
  expect(releases[0].version, 'newest release in changelog.md').toBe(pkg.version);
});

/* Wording that was true before the first public release and false after it.
   The public files speak as of the current release, so none of them may say
   the project is pre-1.0 or 0.x, or that the repository is (still) private. */
test('public files carry no pre-release wording', () => {
  const files = [
    'README.md', 'SECURITY.md', 'SUPPORT.md', 'CONTRIBUTING.md', 'maintainer_guide.md',
    'docs/src/landing.html',
    ...readdirSync(path.join(root, 'docs', 'src', 'pages')).filter((f) => f.endsWith('.html')).map((f) => 'docs/src/pages/' + f),
  ].filter((f) => existsSync(path.join(root, f)));
  const stale = [
    /pre-1\.0/i,
    /\b0\.x\b/,
    /repository is private/i,
    /(until|once|before) the (library's )?repository is public/i,
    /not a deployed application/i,
  ];
  const hits = [];
  for (const f of files) {
    const text = readFileSync(path.join(root, f), 'utf8');
    for (const re of stale) if (re.test(text)) hits.push(`${f}: ${re}`);
  }
  expect(hits).toEqual([]);
});

/* The floor (Chrome and Edge 111) predates unprefixed masks, and every icon is
   a mask. build/prefix.mjs adds the -webkit- twins; this keeps it wired in. */
test('shipped stylesheets carry the -webkit- twin of every mask, readable and minified', () => {
  for (const f of ['webzicon-ui.css', 'webzicon-ui.min.css', 'webzicon-icons.css', 'webzicon-icons.min.css', 'packages/webzicon-core.css']) {
    const css = readFileSync(path.join(root, f), 'utf8');
    const plain = (css.match(/(?<![-\w])mask(-image)?\s*:/g) || []).length;
    const webkit = (css.match(/-webkit-mask(-image)?\s*:/g) || []).length;
    expect(plain, f + ' uses masks').toBeGreaterThan(0);
    expect(webkit, f + ' prefixes them').toBeGreaterThanOrEqual(plain);
  }
});
