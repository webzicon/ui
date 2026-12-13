/*  ============================================================
 *  Webzicon UI — stage the publishable site
 *  ============================================================
 *  Copies just the files the website needs into _site/, which is
 *  what the Pages workflow uploads.
 *
 *      npm run stage
 *
 *  Deploying the repository root would work — the paths are all
 *  relative — but it would also publish the token sources, the
 *  build scripts, the tests and the documentation sources. None
 *  of that is secret, and all of it is already on GitHub, but a
 *  published site should be the thing people came for rather
 *  than a copy of the workspace.
 *
 *  Run it locally to see exactly what a deploy would put live,
 *  which is the only reliable way to catch a missing asset before
 *  it 404s in production rather than after.
 *  ============================================================ */

import { cpSync, existsSync, mkdirSync, rmSync, readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { minifyCss, minifyJs } from './minify.mjs';
import { siteHeader, SITE_HEADER_CSS } from './templates.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, '_site');

/* Everything the site serves. A missing entry here is a 404 in production, so
   the list is explicit rather than an exclude pattern — a new asset should
   have to be named, not slip in because it happened to sit in the root. */
const FILES = [
  'index.html',
  'showcase.html',
  'webzicon-ui.css',
  'webzicon-icons.css',
  'webzicon-brands.css',
  'webzicon-ui.js',
  'theme.js',
  'webzicon-ui.min.css',
  'webzicon-icons.min.css',
  'webzicon-brands.min.css',
  'webzicon-ui.min.js',
  'theme.min.js',
  /* downloads the Installation page offers: the type declarations and the
     icon catalog, so the site can stand in for the repository */
  'webzicon-ui.d.ts',
  'webzicon-icons.json',
  'site.js',
  'site.css',
  'favicon.svg',
  'favicon.ico',
  'social-preview.png',
  'sitemap.xml',
  'robots.txt',
];

/* docs/src is the source the documentation is generated from, not part of it. */
const DIRS = [
  { from: 'docs', exclude: ['src'] },
  { from: 'dist' },
  { from: 'templates' },
  /* photos the templates and the docs examples show */
  { from: 'images' },
  /* the Hyperlegible reading font, which theme.js loads from beside itself */
  { from: 'fonts' },
  /* the split packages, which the Installation and Packages pages link for
     download */
  { from: 'packages' },
];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const missing = [];
for (const file of FILES) {
  const src = path.join(root, file);
  if (!existsSync(src)) { missing.push(file); continue; }
  cpSync(src, path.join(out, file));
}

for (const { from, exclude = [] } of DIRS) {
  const src = path.join(root, from);
  if (!existsSync(src)) { missing.push(from + '/'); continue; }
  cpSync(src, path.join(out, from), {
    recursive: true,
    filter: (entry) => {
      const rel = path.relative(src, entry);
      if (!rel) return true;
      return !exclude.some((ex) => rel === ex || rel.startsWith(ex + path.sep));
    },
  });
}

if (missing.length) {
  console.error('stage: these files are referenced by the site but do not exist:');
  for (const m of missing) console.error(`  - ${m}`);
  console.error("  Run 'npm run build' first; social-preview.png comes from 'npm run social'.");
  process.exit(1);
}

/* ----------  The published site is minified  ---------- */
/* Every staged page links the .min files instead of the readable ones, and
   the docs' own script and styles are minified in place. The repository keeps
   the readable files, which the tests and the local preview use. Both forms
   are staged, so a page that links either one still works. */
const MIN_SWAP = /((?:href|src)="(?:\.\.\/)*)(webzicon-ui|webzicon-icons|webzicon-brands|theme)\.(css|js)"/g;
for (const file of ['docs/docs.js', 'site.js']) {
  const dest = path.join(out, file);
  writeFileSync(dest, minifyJs(readFileSync(dest, 'utf8'), { filename: file }));
}
for (const file of ['docs/docs.css', 'site.css']) {
  writeFileSync(path.join(out, file), minifyCss(readFileSync(path.join(out, file), 'utf8'), { filename: file }));
}

/* ----------  Static documentation pages  ---------- */
/* The docs load each page into one shell by script (?page=<slug>), which a
   crawler, a link preview or a reader without script never sees. Here every
   page also gets its own file, docs/<slug>.html: the shell with that page's
   content already in the workspace, its own title, description and
   canonical address, and plain <slug>.html links. docs.js reads the file
   name as the route and loads later pages as fragments, as before; the old
   ?page= links still work, because docs.js honors the query first. */
const siteUrl = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).homepage.replace(/[/]$/, '');
const PAGE_LINK = /href="((?:\.\.\/)*docs\/)?(?:index\.html)?\?page=([\w-]+)(#[^"]*)?"/g;
const staticHref = (prefix, slug, hash) => `href="${prefix || ''}${slug}.html${hash || ''}"`;

const htmlFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  /* templates/download holds files to save, not pages: they stay exactly as built */
  e.isDirectory() ? (e.name === 'download' ? [] : htmlFiles(path.join(dir, e.name))) : e.name.endsWith('.html') ? [path.join(dir, e.name)] : []);
for (const file of htmlFiles(out)) {
  const html = readFileSync(file, 'utf8')
    .replace(MIN_SWAP, '$1$2.min.$3"')
    .replace(PAGE_LINK, (m, prefix, slug, hash) => staticHref(prefix, slug, hash));
  writeFileSync(file, html);
}

const escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/* a search result summary, cut at a word near 160 characters */
function describe(summary) {
  const text = (summary || '').replace(/\s+/g, ' ').trim();
  if (text.length <= 160) return text;
  return text.slice(0, 157).replace(/\s+\S*$/, '') + '…';
}

const shell = readFileSync(path.join(out, 'docs', 'index.html'), 'utf8');
const summaries = new Map(JSON.parse(readFileSync(path.join(out, 'docs', 'search-index.json'), 'utf8'))
  .map((p) => [p.slug, p.summary]));
const navPages = [...shell.matchAll(/class="doc-nav-link" data-slug="([\w-]+)"[^>]*data-title="([^"]*)"/g)]
  .map((m) => ({ slug: m[1], title: m[2] }))
  /* the nav lists each page twice, grouped and A to Z */
  .filter((p, i, all) => all.findIndex((q) => q.slug === p.slug) === i);
if (!navPages.length) throw new Error('stage: no docs pages found in the shell nav (data-slug missing?)');

for (const { slug, title } of navPages) {
  const fragment = readFileSync(path.join(out, 'docs', 'pages', `${slug}.html`), 'utf8').trim();
  const description = describe(summaries.get(slug));
  /* the clean address Cloudflare Pages answers at, as in the sitemap */
  const canonical = `${siteUrl}/docs/${slug === 'index' ? '' : slug}`;
  const pageTitle = slug === 'index' ? 'Webzicon UI — Documentation' : `${title} — Webzicon UI`;
  let html = shell
    .replace('<html lang="en">', '<html lang="en" data-docs-static>')
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeAttr(pageTitle)}</title>`)
    .replace(/<span class="current">[^<]*<\/span>/, () => `<span class="current">${title}</span>`)
    /* the wrapper holds only the noscript note; the Back to Top button
       follows it inside the workspace and stays where it is */
    .replace(/(<div class="doc-content-wrapper">)\s*<noscript>[\s\S]*?<\/noscript>\s*(<\/div>)/, (m, open, close) => `${open}\n${fragment}\n  ${close}`);
  if (!html.includes(`<div class="doc-content" data-slug="${slug}"`)) {
    throw new Error(`stage: the ${slug} content did not go into the docs shell's wrapper`);
  }
  if (description) {
    html = html.replace(/<meta name="description" content="[^"]*">/,
      () => `<meta name="description" content="${escapeAttr(description)}">`);
  }
  html = html.replace('</title>', () => `</title>\n  <link rel="canonical" href="${canonical}">`);
  writeFileSync(path.join(out, 'docs', slug === 'index' ? 'index.html' : `${slug}.html`), html);
}
console.log(`stage: ${navPages.length} static docs pages written; pages link the minified files.`);

/* ----------  Not-found page  ---------- */
/* Cloudflare Pages serves 404.html, with a 404 status, for any address that
   matches no file. Without it, an unknown address answered 200 with the
   landing page, which search engines index as a real page and which gives a
   mistyped link no explanation. It can be served at any depth, so every
   address in it is root-relative. */
const SEARCH_ICON = '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>';
writeFileSync(path.join(out, '404.html'), `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Page not found — Webzicon UI</title>
  <meta name="description" content="There is no page at this address on the Webzicon UI site.">
  <meta name="robots" content="noindex">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="stylesheet" href="/webzicon-ui.min.css">
  <script src="/theme.min.js"></script>
  <style>
${SITE_HEADER_CSS}
    .nf-main { padding: clamp(var(--space-8), 8vw, var(--space-24, 6rem)) clamp(var(--space-4), 5vw, 6rem); }
    .nf-main h1 { font-size: clamp(var(--text-2xl), 1.4rem + 1.5vw, 2.25rem); }
  </style>
</head>
<body>
  <a href="#main" class="skip-link">Skip to main content</a>

${siteHeader('/', null)}

  <main id="main" class="nf-main" tabindex="-1">
    <div class="empty-state">
      ${SEARCH_ICON}
      <h1 class="empty-title">Page not found</h1>
      <p class="empty-description">There is no page at this address. It may have been mistyped, or the page may have moved. The documentation's search (Ctrl+K) finds any component or section.</p>
      <div class="empty-actions">
        <a class="btn btn-primary" href="/docs/index.html">Open the documentation</a>
        <a class="btn btn-outline" href="/index.html">Go to the home page</a>
      </div>
    </div>
  </main>

  <script src="/webzicon-ui.min.js"></script>
  <script src="/site.js"></script>
</body>
</html>
`);

/* ----------  Clean addresses, canonical links and share previews  ---------- */
/* Cloudflare Pages serves every page at its clean address and redirects the
   .html form there, so a link written as "buttons.html" costs a redirect on
   every click. The published copy links the clean form instead ("buttons",
   and "docs/" for "docs/index.html"); the repository keeps .html, which works
   on any server. Every page except the not-found page and the starter (a file
   to copy, not a page to find) also gets a canonical link and the tags a link
   preview reads; those two are kept out of search instead. */
const NOINDEX = new Set(['404.html', 'templates/starter.html']);
function cleanUrl(url) {
  if (/^([a-z][\w+.-]*:|\/\/|#)/i.test(url)) return url;
  const [, file, rest] = url.match(/^([^?#]*)(.*)$/);
  if (!file.endsWith('.html')) return url;
  let clean;
  if (file === 'index.html') clean = './';
  else if (file.endsWith('/index.html')) clean = file.slice(0, -'index.html'.length);
  else clean = file.slice(0, -'.html'.length);
  return clean + rest;
}
const pagePath = (rel) => cleanUrl(rel).replace(/^\.\/$/, '');
const metaContent = (html, re) => (html.match(re) || [])[1];

let previews = 0;
for (const file of htmlFiles(out)) {
  const rel = path.relative(out, file).split(path.sep).join('/');
  let html = readFileSync(file, 'utf8');
  /* the docs fragments are pieces of a page, not pages */
  if (!rel.startsWith('docs/pages/')) {
    const head = html.slice(0, html.indexOf('</head>'));
    if (NOINDEX.has(rel)) {
      if (!head.includes('name="robots"')) html = html.replace('</title>', () => '</title>\n  <meta name="robots" content="noindex">');
    } else {
      const url = `${siteUrl}/${pagePath(rel)}`;
      const title = metaContent(head, /<title>([^<]*)<\/title>/);
      const description = metaContent(head, /<meta name="description" content="([^"]*)">/);
      const tags = [];
      if (!head.includes('rel="canonical"')) tags.push(`<link rel="canonical" href="${url}">`);
      if (!head.includes('property="og:')) {
        tags.push('<meta property="og:type" content="website">',
          `<meta property="og:url" content="${url}">`,
          `<meta property="og:title" content="${title}">`,
          ...(description ? [`<meta property="og:description" content="${description}">`] : []),
          `<meta property="og:image" content="${siteUrl}/social-preview.png">`,
          '<meta name="twitter:card" content="summary_large_image">');
        previews++;
      }
      if (tags.length) html = html.replace('</title>', () => `</title>\n  ${tags.join('\n  ')}`);
    }
  }
  html = html.replace(/((?:href|src)=")([^"]*)"/g, (m, attr, url) => `${attr}${cleanUrl(url)}"`);
  writeFileSync(file, html);
}
console.log(`stage: links use clean addresses; ${previews} pages given share previews; 404.html written.`);

/* ----------  Security headers  ---------- */
/* Cloudflare Pages reads _headers from the site root and sends these on every
   response. Everything the site loads is its own (no CDN, fonts or analytics),
   so the policy allows only the site itself. Scripts and styles still allow
   'unsafe-inline' because the docs examples and the showcase carry inline
   handlers and style attributes; moving those out is what a strict policy
   needs next. The test server on port 4518 sends the same headers from
   build/out/serve-site.json, so a page the policy would break fails a test
   here rather than in production. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};
writeFileSync(path.join(out, '_headers'),
  ['/*', ...Object.entries(SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`), ''].join('\n'));
mkdirSync(path.join(root, 'build', 'out'), { recursive: true });
writeFileSync(path.join(root, 'build', 'out', 'serve-site.json'), JSON.stringify({
  headers: [{ source: '**', headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })) }],
}, null, 2) + '\n');

const count = (dir) => readdirSync(dir, { withFileTypes: true })
  .reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0);
const bytes = (dir) => readdirSync(dir, { withFileTypes: true })
  .reduce((n, e) => n + (e.isDirectory()
    ? bytes(path.join(dir, e.name))
    : statSync(path.join(dir, e.name)).size), 0);

console.log(`_site staged: ${count(out)} files, ${Math.round(bytes(out) / 1024)} KB.`);
