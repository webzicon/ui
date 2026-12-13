/*  ============================================================
 *  Webzicon UI — page templates
 *  ============================================================
 *  Wraps each file in docs/src/templates/ in a shared application
 *  frame and writes it to templates/ as a standalone page.
 *
 *  Components documented one at a time do not show how they
 *  compose, and composition is where most of the real decisions
 *  are: what goes in the header, where the actions live, how a
 *  filter bar sits above a table. These are whole screens, built
 *  only from documented components, that somebody can open, read
 *  the source of, and copy.
 *
 *  The frame lives here rather than in each file so the chrome
 *  has one definition — three copies of a navbar would disagree
 *  within a month.
 *  ============================================================ */

import { readFileSync } from 'node:fs';

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* One entry per template. `nav` marks which sidebar link is current, so each
   template looks like a page inside a real application rather than a demo. */
/* A clear way back to the gallery from any template, beside the brand: a
   button rather than the browser's Back, which also plays the zoom in
   reverse. On a phone it keeps only its arrow (site.css), with the label
   still read out. Exported so the served starter page carries it too. */
export const BACK_TO_TEMPLATES = '<a class="btn btn-outline btn-sm tpl-back" href="index.html"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" /></svg><span class="tpl-back-label">Back to templates</span></a>';

export const TEMPLATES = [
  {
    slug: 'dashboard',
    kind: 'overviews',
    title: 'Dashboard',
    summary: 'An overview screen: figures with their trends at the top, a chart '
      + 'and the latest orders, and a column of activity and things needing attention.',
    uses: ['App shell', 'Stat cards', 'Charts', 'Tables', 'Timeline', 'Badges', 'Empty states'],
  },
  {
    slug: 'records',
    kind: 'records',
    title: 'Record list',
    summary: 'The screen most administrative work happens on: search and filter '
      + 'above a sortable table, with pagination beneath it.',
    uses: ['App shell', 'Filter bar', 'Button group', 'Tables', 'Pagination', 'Page header', 'Chips'],
  },
  {
    slug: 'application-form',
    kind: 'forms',
    title: 'Application form',
    summary: 'A long form broken into fieldsets, with an error summary, help '
      + 'text and a save-or-submit footer.',
    uses: ['App shell', 'Form layout', 'Fieldsets', 'Validation', 'Error summary', 'Stepper'],
  },
  {
    slug: 'record-detail',
    kind: 'records',
    title: 'Record detail',
    summary: 'One record in full: its status and main action in the header, '
      + 'details in tabs, and its history beside them.',
    uses: ['Breadcrumb', 'Page header', 'Menu', 'Tabs', 'Summary list', 'Timeline', 'Avatar'],
  },
  {
    slug: 'settings',
    kind: 'forms',
    title: 'Settings',
    summary: 'Account settings in tabs that each save on their own, with '
      + 'switches, sign-in details and a closing action kept apart.',
    uses: ['Tabs', 'Form layout', 'Switch', 'Radio buttons', 'Summary list', 'Callout'],
  },
  {
    slug: 'task-board',
    kind: 'work',
    title: 'Task board',
    summary: 'Work in columns by stage: side by side on a desktop, swiped '
      + 'through on a phone, filtered by person, and moved by dragging or from a menu.',
    uses: ['Board', 'Drag and drop', 'Cards', 'Avatar', 'Menu', 'Button group', 'Tooltip', 'Badges'],
  },
  {
    slug: 'states',
    kind: 'start',
    title: 'Empty and error states',
    summary: 'The five ways a panel shows no data — nothing yet, nothing '
      + 'matched, failed to load, still loading, no access — each with an '
      + 'action that works.',
    uses: ['Empty states', 'Alerts', 'Skeletons', 'Copy button', 'List group', 'Avatar', 'Tables', 'Auto grid', 'Cards'],
  },
  {
    slug: 'documents',
    kind: 'records',
    title: 'Document library',
    summary: 'Folders, a file list or grid with bulk actions, upload, and a '
      + "file's details and version history beside it.",
    uses: ['Tree view', 'Breadcrumb', 'Tables', 'Bulk action bar', 'File upload', 'Meter', 'Timeline'],
  },
  {
    slug: 'users',
    kind: 'account',
    title: 'Users and permissions',
    summary: 'The people with access and their roles, an invitation dialog, '
      + 'and what each role may do.',
    uses: ['Tabs', 'Tables', 'Bulk action bar', 'Permission matrix', 'Avatar', 'Modals'],
  },
  {
    slug: 'approvals',
    kind: 'work',
    title: 'Approvals',
    summary: 'Requests waiting for a decision, approved or rejected one at a '
      + 'time with a comment or in bulk.',
    uses: ['Tables', 'Bulk action bar', 'Summary list', 'Stepper', 'Comment thread'],
  },
  {
    slug: 'help-desk',
    kind: 'work',
    title: 'Help desk ticket',
    summary: "A support ticket's conversation with internal notes, its details "
      + 'and service-level clock, and the queue beside it.',
    uses: ['Comment thread', 'Page header', 'Select', 'Meter', 'List group', 'Badges'],
  },
  {
    slug: 'reports',
    kind: 'overviews',
    title: 'Reports',
    summary: 'Figures compared with the last period, charts, and a breakdown '
      + 'table with totals, for a chosen period.',
    uses: ['Stat cards', 'Charts', 'Tables', 'Auto grid', 'Select'],
  },
  {
    slug: 'grant-application',
    kind: 'forms',
    title: 'Guided application',
    summary: 'A step-by-step application with required documents, a readiness '
      + 'check before submitting, and tracking afterward.',
    uses: ['Stepper', 'Wizard', 'Readiness checklist', 'File upload', 'Summary list', 'Timeline'],
  },
  {
    slug: 'sign-in',
    kind: 'account',
    title: 'Sign in',
    summary: 'A sign-in page with a panel about the app beside the form: field errors, a failure and a password reset that reveal no '
      + 'account, a signed-out notice and a Caps Lock warning.',
    uses: ['Cards', 'Password input', 'Validation', 'Buttons', 'Alerts', 'Checkbox', 'Modals'],
  },
];

/* The template links and the library links, written once and used both in
   the shell drawer (tablet and up) and in the off-canvas menu (phones). */
function templateNav(current) {
  return `      <nav class="sidebar-section" aria-label="Template pages">
${navLinks(current)}
      </nav>
      <nav class="sidebar-section" aria-label="Library">
        <a class="sidebar-link" href="index.html">All templates</a>
        <a class="sidebar-link" href="../docs/index.html?page=templates">About these templates</a>
        <a class="sidebar-link" href="../docs/index.html">Documentation</a>
      </nav>`;
}

function navLinks(current) {
  return TEMPLATES.map((t) => {
    const active = t.slug === current;
    return `        <a class="sidebar-link" href="${t.slug}.html"`
      + `${active ? ' aria-current="page"' : ''}>${escapeHtml(t.title)}</a>`;
  }).join('\n');
}

export function renderTemplate({ slug, title, summary, body, version }) {
  /* A template that needs layout rules of its own (the sign-in page's two
     panels) opens its source with a <style> block, which moves into the head
     where a style element belongs. */
  let own = '';
  body = body.replace(/^\s*<style>\n?([\s\S]*?)\s*<\/style>\n?/, (m, css) => { own = css; return ''; });
  return `<!DOCTYPE html>
<html lang="en" data-template-page>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} — Webzicon UI template</title>
  <meta name="description" content="${escapeHtml(summary)}">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <link rel="icon" href="../favicon.ico" sizes="any">
  <link rel="stylesheet" href="../webzicon-ui.css">
  <link rel="stylesheet" href="../site.css">
  <script src="../theme.js"></script>
  <style>
    /* On a phone the drawer would squeeze the page into a sliver, so
       .app-shell-collapse hides it and shows the menu button, which opens the
       same links in an off-canvas drawer, as the app shell documentation
       recommends. */
    @media (max-width: 47.99rem) {
      .tpl-badge { display: none; }
      /* tighter gaps keep the theme switch on the same row at 375 px */
      .shell-header.navbar { gap: var(--space-2); }
    }
${own ? own + '\n' : ''}  </style>
</head>
<body class="app-shell app-shell-collapse" data-expand-left="bottom">
  <a href="#main" class="skip-link">Skip to main content</a>

  <header class="shell-header navbar">
    <button type="button" class="btn-icon shell-menu-button" data-modal-open="tpl-menu" aria-label="Templates menu"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" /></svg></button>
    <a class="navbar-brand" href="../index.html">Webzicon UI</a>
    <span class="badge badge-gray badge-sm tpl-badge">Template — ${escapeHtml(title)}</span>
    ${BACK_TO_TEMPLATES}
    <span data-accent-picker style="margin-left:auto;"></span>
    <div class="theme-switch theme-switch-compact" role="radiogroup" aria-label="Theme" data-theme-switch>
      <label class="theme-switch-option"><input type="radio" value="system"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 17.25v1.007a3 3 0 0 1-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0 1 15 18.257V17.25m6-12V15a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 15V5.25m18 0A2.25 2.25 0 0 0 18.75 3H5.25A2.25 2.25 0 0 0 3 5.25m18 0V12a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 12V5.25" /></svg><span class="theme-switch-label">System</span></label>
      <label class="theme-switch-option"><input type="radio" value="light"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z" /></svg><span class="theme-switch-label">Light</span></label>
      <label class="theme-switch-option"><input type="radio" value="dark"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z" /></svg><span class="theme-switch-label">Dark</span></label>
    </div>
  </header>

  <aside class="shell-left sidebar" aria-label="Templates">
    <div class="sidebar-header">
      <div class="sidebar-title">Templates</div>
      <div class="sidebar-subtitle">v${version}</div>
    </div>
    <div class="sidebar-body">
${templateNav(slug)}
    </div>
  </aside>

  <main class="shell-workspace" id="main" tabindex="-1">
    <div style="padding:var(--space-6) clamp(var(--space-4), 3vw, var(--space-12));">
${body}
    </div>
${BACK_TO_TOP('    ')}
  </main>

  <div id="tpl-menu" class="drawer-backdrop hidden">
    <div class="drawer drawer-left sidebar">
      <div class="drawer-header">
        <h2 class="drawer-title" id="tpl-menu-title">Templates</h2>
        <button type="button" class="btn-icon btn-sm" aria-label="Close the menu" data-modal-close>&times;</button>
      </div>
      <div class="drawer-body">
${templateNav(slug).replace(/^/gm, '  ')}
      </div>
    </div>
  </div>

  <script src="../webzicon-ui.js"></script>
  <script src="../site.js"></script>
</body>
</html>
`;
}

/* How the gallery on the Page Templates docs page groups the templates. */
export const TEMPLATE_KINDS = [
  { id: 'start', title: 'Basics' },
  { id: 'overviews', title: 'Overviews' },
  { id: 'records', title: 'Records' },
  { id: 'forms', title: 'Forms' },
  { id: 'work', title: 'Work' },
  { id: 'account', title: 'Account' },
];

/* The copy of a template offered for download: the same screen in a plain
   app shell, with the library files linked from beside the page and none of
   this site's frame (no gallery links, no site.css or site.js), so it opens
   as a page of your own once webzicon-ui.css, theme.js and webzicon-ui.js
   sit in the same folder. */
export function renderTemplateDownload({ title, summary, body, version }) {
  let own = '';
  body = body.replace(/^\s*<style>\n?([\s\S]*?)\s*<\/style>\n?/, (m, css) => { own = css; return ''; });
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- ${escapeHtml(title)}, a Webzicon UI ${version} page template. Put webzicon-ui.css,
       theme.js and webzicon-ui.js beside this file, or change the three paths. -->
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(summary)}">
  <link rel="stylesheet" href="webzicon-ui.css">
  <script src="theme.js"></script>
${own ? `  <style>\n${own}\n  </style>\n` : ''}</head>
<body class="app-shell">
  <a href="#main" class="skip-link">Skip to main content</a>

  <header class="shell-header navbar">
    <a class="navbar-brand" href="#main">Order Desk</a>
    <div class="navbar-end">
${THEME_SWITCH.replace(/^ {4}/gm, '      ')}
    </div>
  </header>

  <main class="shell-workspace" id="main" tabindex="-1">
    <div style="padding:var(--space-6) clamp(var(--space-4), 3vw, var(--space-12));">
${body}
    </div>
  </main>

  <script src="webzicon-ui.js"></script>
</body>
</html>
`;
}

/* ----------  Site header and the templates gallery  ---------- */

/* The theme switch the site pages share, taken from the template frame above
   so the two cannot drift apart. */
const THEME_SWITCH = renderTemplate({ slug: '', title: '', summary: '', body: '', version: '' })
  .match(/ *<div class="theme-switch[\s\S]*?\n {4}<\/div>/)[0];

/* The Webzicon UI mark: the favicon's W in a rounded square, drawn with the
   theme's own tokens so it follows the accent and the theme. */
export function siteMark(size = 28) {
  return `<svg class="site-mark" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true" focusable="false">`
    + '<rect width="32" height="32" rx="7" style="fill:var(--color-primary)"/>'
    + '<path d="M7 10.5 11 21.5 16 13 21 21.5 25 10.5" style="fill:none;stroke:var(--color-primary-contrast)" '
    + 'stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

/* The rules the shared header needs, written into each page's own <style>
   (the pages carry no site stylesheet of their own). Below 64rem the button
   style picker steps aside so the theme switch keeps its room. */
export const SITE_HEADER_CSS = `    /* site header (generated by build/templates.mjs) */
    .site-brand { display: inline-flex; align-items: center; gap: var(--space-2); }
    .site-tools { display: flex; align-items: center; gap: var(--space-2); margin-left: auto; }
    @media (max-width: 64rem) { .site-header [data-recipe-picker] { display: none; } }
    /* on a phone the links open below the bar from the menu button; the
       site's header holds more than links, so it folds them below 48rem
       rather than the navbar's own 40rem */
    @media (max-width: 767px) { .site-header { column-gap: var(--space-1); } .site-header .navbar-nav { order: 1; } .site-tools { gap: var(--space-1); } }
    /* the narrowest phones keep the mark and drop the name from sight (it
       still names the link), so the display controls and the menu button
       stay on one row */
    @container navbar (max-width: 20.99rem) {
      .site-brand > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    }
    @container navbar (max-width: 47.99rem) {
      .site-header .navbar-toggle { display: inline-flex; }
      .site-header .navbar-nav { display: none; flex-direction: column; align-items: stretch; width: 100%; padding-block: var(--space-1) var(--space-2); }
      .site-header .navbar-nav.is-open { display: flex; animation: navbar-open var(--duration-base) var(--ease-out); }
    }`;

/* The repository, linked from the header and the footer. Its address lives
   once, in package.json's repository field. */
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
export const REPO_URL = pkg.repository.url.replace('git+', '').replace(/[.]git$/, '');

/* The text size menu the documentation's header carries, so every page of
   the site offers the same three display choices: button style, text size
   and accent. It is the library's own icon-only text size control. */
const TEXT_SIZE_MENU = `      <div class="menu" data-menu>
        <button type="button" class="btn-icon btn-sm menu-trigger" aria-label="Text size"
                data-tooltip-title="Text size" data-tooltip="Make the text larger or smaller, remembered on this device">
          <span class="text-size-glyph" aria-hidden="true"><span>A</span><span>A</span></span>
        </button>
        <div class="menu-list hidden" role="menu" aria-label="Text size" data-font-size-control>
          <button type="button" class="menu-item" data-menu-radio="site-text-size" data-menu-close data-value="normal"><span class="text-size-sample text-size-sample-normal" aria-hidden="true">A</span><span class="menu-label">Normal</span></button>
          <button type="button" class="menu-item" data-menu-radio="site-text-size" data-menu-close data-value="large"><span class="text-size-sample text-size-sample-large" aria-hidden="true">A</span><span class="menu-label">Large</span></button>
          <button type="button" class="menu-item" data-menu-radio="site-text-size" data-menu-close data-value="xl"><span class="text-size-sample text-size-sample-extra-large" aria-hidden="true">A</span><span class="menu-label">Extra large</span></button>
        </div>
      </div>`;

/* The footer of the landing page and the templates gallery: the version and
   license at the start, the links at the end in the library's own legal
   links group, which spaces them apart and wraps them on a phone. */
export function siteFooter(prefix, version, indent = '  ') {
  const ext = (href, label) => `<a class="link-external" href="${href}" target="_blank" rel="noopener">${label}<span class="sr-only"> (opens in new tab)</span></a>`;
  return [
    '<footer class="footer">',
    '  <div class="footer-legal">',
    `    <span>Webzicon UI v${version}, MIT licensed.</span>`,
    '    <div class="footer-legal-links">',
    `      <a href="${prefix}docs/index.html">Documentation</a>`,
    `      <a href="${prefix}docs/index.html?page=changelog">Changelog</a>`,
    `      <a href="${prefix}docs/index.html?page=install#install-privacy">Privacy</a>`,
    `      ${ext(REPO_URL, 'Source')}`,
    `      ${ext(REPO_URL + '/blob/main/CONTRIBUTING.md', 'Contributing')}`,
    `      ${ext(REPO_URL + '/blob/main/SECURITY.md', 'Security')}`,
    '    </div>',
    '  </div>',
    '</footer>',
  ].map((l) => indent + l).join('\n');
}

/* The header of the landing page and the templates gallery. `prefix` leads
   from the page to the site root; `current` marks the section being shown. */
export function siteHeader(prefix, current) {
  const link = (href, label, key) => `      <a class="navbar-link" href="${prefix}${href}"`
    + `${key === current ? ' aria-current="page"' : ''}>${label}</a>`;
  return `  <header class="navbar site-header">
    <a class="navbar-brand site-brand" href="${prefix}index.html">${siteMark()}<span>Webzicon UI</span></a>
    <nav class="navbar-nav" aria-label="Primary">
${link('docs/index.html', 'Documentation', 'docs')}
${link('templates/index.html', 'Templates', 'templates')}
${link('showcase.html', 'Showcase', 'showcase')}
      <a class="navbar-link link-external" href="${REPO_URL}" target="_blank" rel="noopener">GitHub<span class="sr-only"> (opens in new tab)</span></a>
    </nav>
    <div class="site-tools">
      <span data-recipe-picker></span>
${TEXT_SIZE_MENU}
      <span data-accent-picker></span>
${THEME_SWITCH.replace(/^ */, '      ').replace(/\n/g, '\n  ')}
    </div>
    <button type="button" class="btn-icon navbar-toggle" data-navbar-toggle aria-label="Menu">
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" /></svg>
    </button>
  </header>`;
}

/* The Back to Top button every long site page carries. In an App Shell it
   goes last in the workspace, where it sticks to the workspace's corner. */
export function BACK_TO_TOP(indent) {
  return [
    "<button type=\"button\" class=\"back-to-top hidden\" data-back-to-top data-back-to-top-after=\"200\">",
    "  <svg xmlns=\"http://www.w3.org/2000/svg\" fill=\"none\" viewBox=\"0 0 24 24\" stroke-width=\"2\" stroke=\"currentColor\" aria-hidden=\"true\"><path stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"m4.5 15.75 7.5-7.5 7.5 7.5\" /></svg>",
    "  Back to top",
    "</button>",
  ].map((l) => indent + l).join('\n');
}

/* The templates gallery, templates/index.html: every template and the starter
   page with a live, scaled preview. The previews are the real pages in
   frames, so they cannot fall behind the templates; site.js scales them to
   their cards and keeps their theme and accent in step with this page. */
export function renderGallery({ version, starter }) {
  const items = [...TEMPLATES, starter];
  const cards = items.map((t) => `      <article class="tpl-card">
        <div class="tpl-preview" data-preview-frame inert>
          <iframe src="${t.slug}.html" title="${escapeHtml(t.title)} preview" loading="lazy" tabindex="-1" aria-hidden="true"></iframe>
        </div>
        <div class="tpl-card-body">
          <h2 class="tpl-card-title"><a href="${t.slug}.html">${escapeHtml(t.title)}</a></h2>
          <p>${escapeHtml(t.summary)}</p>
          <p class="tpl-card-uses">${t.uses.map(escapeHtml).join(' · ')}</p>
        </div>
      </article>`).join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <script>
    /* The previews and links are relative to this folder. Served at
       ".../templates" without the trailing slash they would resolve one
       folder up, so add the slash before anything else is requested. */
    if (/[/]templates$/.test(location.pathname)) {
      location.replace(location.pathname + '/' + location.search + location.hash);
    }
  </script>
  <title>Page templates — Webzicon UI</title>
  <meta name="description" content="Whole screens built only from Webzicon UI components: open one, resize it, switch the theme, and copy the source.">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <link rel="icon" href="../favicon.ico" sizes="any">
  <link rel="stylesheet" href="../webzicon-ui.css">
  <link rel="stylesheet" href="../site.css">
  <script src="../theme.js"></script>
  <!-- site.js loads here, not at the end of the body, because coming back
       from a template its pagereveal listener names the card the page
       shrinks into, and pagereveal fires before the first render: on a slow
       device that render can come before the parser reaches the body's end.
       Its other work waits for DOMContentLoaded. -->
  <script src="../site.js"></script>
  <style>
${SITE_HEADER_CSS}
    /* Gallery-only layout; everything visible is a library component. */
    .tpl-main { padding: var(--space-8) clamp(var(--space-4), 5vw, var(--space-16)) var(--space-16); }
    .tpl-intro { max-width: var(--measure); margin-bottom: var(--space-8); }
    .tpl-intro h1 { font-size: clamp(var(--text-2xl), 1.4rem + 1.5vw, 2.25rem); margin: 0 0 var(--space-3); }
    .tpl-intro p { font-size: var(--prose-size); line-height: 1.7; color: var(--text-secondary); margin: 0 0 var(--space-3); }
    .tpl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); gap: var(--space-6); }
    .tpl-card { position: relative; display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: var(--radius-xl); background: var(--surface-raised); overflow: hidden; transition: transform var(--duration-base) var(--ease-out), box-shadow var(--duration-base) var(--ease-out); }
    .tpl-card:hover, .tpl-card:focus-within { transform: translateY(-2px); box-shadow: var(--shadow-lg); }
    .tpl-preview { position: relative; aspect-ratio: 16 / 10; overflow: hidden; border-bottom: 1px solid var(--border); background: var(--surface); }
    .tpl-preview iframe { position: absolute; top: 0; left: 0; width: 1280px; height: 800px; border: 0; transform-origin: 0 0; transform: scale(var(--preview-scale, 0.25)); pointer-events: none; }
    .tpl-card-body { padding: var(--space-4) var(--space-5) var(--space-5); }
    .tpl-card-title { font-size: var(--text-lg); margin: 0 0 var(--space-2); }
    .tpl-card-title a { color: inherit; text-decoration: none; }
    /* the whole card is the link's target */
    .tpl-card-title a::after { content: ""; position: absolute; inset: 0; border-radius: inherit; }
    .tpl-card-title a:focus-visible { outline: none; }
    .tpl-card:focus-within { outline: 2px solid var(--color-primary-ring); outline-offset: var(--focus-ring-offset, 1px); }
    .tpl-card-body p { color: var(--text-secondary); margin: 0 0 var(--space-2); font-size: var(--text-sm); }
    .tpl-card-uses { font-size: var(--text-xs); }
  </style>
</head>
<body>
  <a href="#main" class="skip-link">Skip to main content</a>

${siteHeader('../', 'templates')}

  <main id="main" class="tpl-main" tabindex="-1">
    <div class="tpl-intro">
      <h1>Page templates</h1>
      <p>Whole screens built only from documented components. Each one opens as a real page: resize it, tab through it, switch the theme, then read the source and copy what you need.</p>
      <p>The previews below follow this page's theme and accent. The <a href="../docs/index.html?page=templates">templates guide</a> explains how they are put together.</p>
    </div>
    <div class="tpl-grid">
${cards}
    </div>
  </main>

${BACK_TO_TOP('  ')}

${siteFooter('../', version)}

  <script src="../webzicon-ui.js"></script>
</body>
</html>
`;
}
