/*  ============================================================
 *  Webzicon UI — changelog page
 *  ============================================================
 *  Renders changelog.md and roadmap.md into the documentation
 *  page, so the history and the plans somebody reads before
 *  upgrading are the same files the repository keeps rather than
 *  a second copy that drifts.
 *
 *  The page reads top to bottom as a reader asks: what is the
 *  latest release, what has changed since, what is planned, what
 *  people have asked for, and what came before.
 *
 *    changelog.md   "## In progress" first, then one
 *                   "## 1.0.0, released mm/dd/yyyy" per release,
 *                   newest first. Each release opens with a
 *                   one-line summary written as a quote ("> ...");
 *                   the build fails when a release has none.
 *    roadmap.md     one "## " section each for Planned and
 *                   Requested (and any others, such as Considered
 *                   for later), shown after In progress.
 *
 *  This is not a general Markdown renderer and should not become
 *  one. It handles exactly what the two files use — headings,
 *  bullets, paragraphs, and inline code, bold and links — and
 *  anything else passes through as text. Reaching for a Markdown
 *  library to render two files we write ourselves would add a
 *  dependency to a project whose entire argument is not having
 *  any.
 *  ============================================================ */

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* Escape first, then apply inline markup, so a code span containing angle
   brackets survives and nothing in the source can inject markup. Code spans
   are set aside while bold and links are applied, so `**` or `[x](y)` inside
   one stays literal, then put back. */
/* a private-use character, which neither file ever contains */
const MARK = String.fromCharCode(0xE000);
const MARKED = new RegExp(`${MARK}(\\d+)${MARK}`, 'g');

function inline(text) {
  const code = [];
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, (_, c) => `${MARK}${code.push(c) - 1}${MARK}`)
    /* lazy, and not [^*]+: a bold run may legitimately contain an asterisk,
       which every `--corner-*`-style token name does. The old pattern left
       those runs unrendered as literal ** on the page. */
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(MARKED, (_, i) => `<code>${code[i]}</code>`);
}

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/* A release's anchor: 1.0.0 -> cl-1-0-0 */
const anchorFor = (version) => 'cl-' + slug(version);

/* ----------  Headings  ---------- */

const IN_PROGRESS = /^In progress$/i;
const RELEASE = /^(\d+\.\d+\.\d+), released (\d{2})\/(\d{2})\/(\d{4})$/;

/* What a "## " heading in changelog.md is: in progress, a release with its
   version and mm/dd/yyyy date, or null when it is neither. */
export function readHeading(heading) {
  if (IN_PROGRESS.test(heading)) return { kind: 'progress' };
  const m = heading.match(RELEASE);
  if (m) return { kind: 'release', version: m[1], date: `${m[2]}/${m[3]}/${m[4]}` };
  return null;
}

const validDate = (mdy) => {
  const [mm, dd, yyyy] = mdy.split('/').map(Number);
  const d = new Date(Date.UTC(yyyy, mm - 1, dd));
  return d.getUTCFullYear() === yyyy && d.getUTCMonth() === mm - 1 && d.getUTCDate() === dd;
};

const compareVersions = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};

/* ----------  Checks  ---------- */

/* What a summary must be: one short line a reader outside the project can
   follow. Internal tracking numbers mean nothing to a reader outside the project,
   so a summary may not carry one; they can stay in the entries. */
const SUMMARY_MAX = 200;
const INTERNAL_ID = /\b(?:TR-\d+|R\d+|REQ-[\w.-]+|G\d+)\b/;

export function releaseSummaryProblems(releases) {
  const problems = [];
  for (const r of releases) {
    const read = readHeading(r.heading);
    if (read && read.kind === 'progress') continue;
    if (!r.summary) problems.push(`changelog: ${r.heading} has no summary line ("> ...")`);
    else if (r.summary.length > SUMMARY_MAX) problems.push(`changelog: ${r.heading} summary is ${r.summary.length} characters (at most ${SUMMARY_MAX})`);
    else if (INTERNAL_ID.test(r.summary)) problems.push(`changelog: ${r.heading} summary names an internal request (${r.summary.match(INTERNAL_ID)[0]})`);
  }
  return problems;
}

/* The order and form of the headings: In progress at most once and first,
   every other heading a release with a real date, newest version first. */
export function headingProblems(sections) {
  const problems = [];
  let previous = null;
  sections.forEach((s, i) => {
    const read = readHeading(s.heading);
    if (!read) {
      problems.push(`changelog: "## ${s.heading}" is neither "In progress" nor "1.2.3, released mm/dd/yyyy"`);
      return;
    }
    if (read.kind === 'progress') {
      if (i !== 0) problems.push('changelog: "In progress" must be the first section');
      return;
    }
    if (!validDate(read.date)) problems.push(`changelog: ${s.heading} has no such date`);
    if (previous && compareVersions(read.version, previous) >= 0) {
      problems.push(`changelog: ${read.version} comes after ${previous} but is not older`);
    }
    previous = read.version;
  });
  return problems;
}

/* ----------  Parsing  ---------- */

/* The "## " sections of a file, skipping its own front matter: the H1 and its
   description are the file's header, not content.
   With quotes, the quote before anything else in a section is its summary. */
function sectionsOf(markdown, { quotes = false } = {}) {
  const lines = markdown.split(/\r?\n/);
  let start = lines.findIndex((l) => l.startsWith('## '));
  if (start === -1) start = lines.length;

  const sections = [];
  let current = null;
  for (const line of lines.slice(start)) {
    if (line.startsWith('## ')) {
      current = { heading: line.slice(3).trim(), body: [], summary: '' };
      sections.push(current);
    } else if (current) {
      if (quotes && line.startsWith('> ') && !current.body.some((l) => l.trim())) {
        current.summary += (current.summary ? ' ' : '') + line.slice(2).trim();
        continue;
      }
      current.body.push(line);
    }
  }
  return sections;
}

/* The changelog as the page uses it: what is in progress, and the releases
   newest first, each with its version, date, summary and entries. */
export function parseChangelog(markdown) {
  const sections = sectionsOf(markdown, { quotes: true });
  const problems = [...headingProblems(sections), ...releaseSummaryProblems(sections)];
  if (problems.length) throw new Error(problems.join('\n'));

  let progress = null;
  const releases = [];
  for (const s of sections) {
    const read = readHeading(s.heading);
    if (read.kind === 'progress') progress = s;
    else releases.push({ ...read, title: `${read.version}, released ${read.date}`, summary: s.summary, body: s.body });
  }
  return { progress, releases };
}

/* ----------  Rendering  ---------- */

const hasContent = (body) => body.some((l) => l.trim());

/* The entries under a heading: "### " kind headings (Added, Fixed) at the
   given level, bullets, wrapped bullet lines and paragraphs. */
function renderBody(body, kindLevel, indent = '    ') {
  const parts = [];
  let list = null;
  let para = [];

  const flushPara = () => {
    if (!para.length) return;
    parts.push(`${indent}<p class="doc-section-desc">${inline(para.join(' '))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    parts.push(`${indent}<ul class="prose">`);
    for (const item of list) parts.push(`${indent}  <li>${inline(item)}</li>`);
    parts.push(`${indent}</ul>`);
    list = null;
  };

  for (const raw of body) {
    const line = raw.trimEnd();

    if (!line.trim()) { flushPara(); continue; }

    if (line.startsWith('### ')) {
      flushPara(); flushList();
      parts.push(`${indent}<h${kindLevel} class="doc-changelog-kind">${inline(line.slice(4).trim())}</h${kindLevel}>`);
      continue;
    }

    if (/^[-*] /.test(line)) {
      flushPara();
      if (!list) list = [];
      list.push(line.slice(2).trim());
      continue;
    }

    /* A continuation line of the bullet above, wrapped in the source. */
    if (list && /^\s+\S/.test(raw)) {
      list[list.length - 1] += ' ' + line.trim();
      continue;
    }

    flushList();
    para.push(line.trim());
  }
  flushPara();
  flushList();
  return parts;
}

/* One release: its heading, its summary, then its entries. */
function renderRelease(release) {
  return [
    `    <h3 id="${anchorFor(release.version)}" class="doc-changelog-release">${escapeHtml(release.title)}</h3>`,
    `    <p class="doc-section-desc doc-changelog-summary">${inline(release.summary)}</p>`,
    ...renderBody(release.body, 4),
  ];
}

const section = (id, title, parts) => [
  `  <div id="${id}" class="doc-subsection">`,
  `    <h2 class="doc-subsection-title">${escapeHtml(title)}</h2>`,
  ...parts,
  '  </div>',
];

/* The page. `limit` is how many releases are shown in full, the latest
   included; the table under Earlier releases lists every one. */
export function renderChangelog(markdown, { roadmap = '', limit = 10, sourceUrl, roadmapUrl } = {}) {
  const { progress, releases } = parseChangelog(markdown);
  if (!releases.length) throw new Error('changelog: no release yet');

  const [latest, ...earlier] = releases;
  const shown = earlier.slice(0, Math.max(0, limit - 1));
  const out = [];

  out.push(...section('cl-latest', 'Latest release', renderRelease(latest)));

  out.push(...section('cl-progress', 'In progress', progress && hasContent(progress.body)
    ? [
      '    <p class="doc-section-desc">Changes made since ' + escapeHtml(latest.version)
        + ' that are not released yet. They arrive in the next release, and may still change before it.</p>',
      ...renderBody(progress.body, 3),
    ]
    : [`    <p class="doc-section-desc">Nothing has changed since ${escapeHtml(latest.version)} yet. Changes appear here as they are made, before the release that ships them.</p>`]));

  /* roadmap.md: every "## " section, Planned and Requested at least. */
  const plans = sectionsOf(roadmap);
  for (const required of ['Planned', 'Requested']) {
    if (!plans.some((s) => s.heading === required)) throw new Error(`roadmap: no "## ${required}" section`);
  }
  plans.forEach((s, i) => {
    const parts = renderBody(s.body, 3);
    if (i === plans.length - 1 && roadmapUrl) {
      parts.push(`    <p class="doc-section-desc">These plans are kept in <a href="${roadmapUrl}">roadmap.md</a>, `
        + 'which this page is generated from. Nothing in it is a promise or has a date.</p>');
    }
    out.push(...section('cl-' + slug(s.heading), s.heading, parts));
  });

  if (earlier.length) {
    const parts = [
      '    <p class="doc-section-desc">One line per release, newest first. '
        + (shown.length ? `The full entries for the latest ${shown.length} follow the table.` : '') + '</p>',
      '    <div class="doc-table-scroll" tabindex="0" role="region" aria-label="Earlier releases">',
      '      <table class="doc-prop-table doc-changelog-glance">',
      '        <thead><tr><th scope="col">Release</th><th scope="col">Released</th><th scope="col">Summary</th></tr></thead>',
      '        <tbody>',
    ];
    for (const r of earlier) {
      const href = shown.includes(r) ? `#${anchorFor(r.version)}` : sourceUrl;
      const name = href ? `<a href="${href}">${escapeHtml(r.version)}</a>` : escapeHtml(r.version);
      parts.push(`          <tr><td>${name}</td><td>${r.date}</td><td class="desc">${inline(r.summary)}</td></tr>`);
    }
    parts.push('        </tbody>', '      </table>', '    </div>');
    for (const r of shown) parts.push(...renderRelease(r));
    const older = earlier.length - shown.length;
    if (older > 0 && sourceUrl) {
      parts.push(`    <p class="doc-section-desc">The entries for the ${older} release${older === 1 ? '' : 's'} before those `
        + `are in <a href="${sourceUrl}">changelog.md</a>, which this page is generated from.</p>`);
    }
    out.push(...section('cl-earlier', 'Earlier releases', parts));
  }

  return out.join('\n');
}
