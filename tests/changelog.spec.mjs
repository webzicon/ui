/*  ============================================================
 *  Webzicon UI — changelog and roadmap rendering
 *  ============================================================
 *  The Changelog page is generated from changelog.md and
 *  roadmap.md (build/changelog.mjs). These tests render a draft
 *  changelog in the form the file takes from 1.0.0 on
 *  ("## In progress", "## 1.0.0, released 12/08/2026"), so the
 *  page is checked before the real file switches at the cut, and
 *  they check that the build refuses headings it cannot place.
 *  They need no browser.
 *  ============================================================ */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parseChangelog, renderChangelog, headingProblems, readHeading } from '../build/changelog.mjs';

const draft = readFileSync(new URL('./fixtures/changelog-draft.md', import.meta.url), 'utf8');
const roadmap = readFileSync(new URL('../roadmap.md', import.meta.url), 'utf8');

test('a draft in the 1.0 form parses into in progress and releases, newest first', () => {
  const { progress, releases } = parseChangelog(draft);
  expect(progress.heading).toBe('In progress');
  expect(releases.map((r) => r.version)).toEqual(['1.0.1', '1.0.0']);
  expect(releases[0].date).toBe('12/20/2026');
  expect(releases[0].title).toBe('1.0.1, released 12/20/2026');
  /* a summary may wrap over several quote lines */
  expect(releases[1].summary).toBe('The first public release: 94 documented components, light, dark and high contrast themes, and no build step or dependencies.');
});

test('only the two heading forms are read', () => {
  expect(readHeading('In progress')).toEqual({ kind: 'progress' });
  expect(readHeading('[Unreleased]')).toBeNull();
  expect(readHeading('[1.0.0] — 2026-12-08')).toBeNull();
  expect(readHeading('1.0.0, released 12/08/2026')).toEqual({ kind: 'release', version: '1.0.0', date: '12/08/2026' });
  expect(readHeading('1.0.0 — 12/08/2026')).toBeNull();
});

test('the page puts the latest release first, then in progress, the roadmap and earlier releases', () => {
  const html = renderChangelog(draft, {
    roadmap, sourceUrl: 'https://example.com/changelog.md', roadmapUrl: 'https://example.com/roadmap.md',
  });
  const ids = [...html.matchAll(/<div id="([^"]+)" class="doc-subsection">/g)].map((m) => m[1]);
  const roadmapIds = [...roadmap.matchAll(/^## (.+)$/gm)]
    .map((m) => 'cl-' + m[1].toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  expect(ids).toEqual(['cl-latest', 'cl-progress', ...roadmapIds, 'cl-earlier']);
  expect(roadmapIds.slice(0, 2)).toEqual(['cl-planned', 'cl-requested']);

  /* The latest release, under its own heading with its summary. */
  const latest = html.slice(html.indexOf('id="cl-latest"'), html.indexOf('id="cl-progress"'));
  expect(latest).toContain('<h3 id="cl-1-0-1" class="doc-changelog-release">1.0.1, released 12/20/2026</h3>');
  expect(latest).toContain('Fixes a tooltip that stayed open');
  expect(latest).toContain('<h4 class="doc-changelog-kind">Fixed</h4>');

  /* In progress has its entries, with its kind headings one level up. */
  const progress = html.slice(html.indexOf('id="cl-progress"'), html.indexOf('id="cl-planned"'));
  expect(progress).toContain('<h3 class="doc-changelog-kind">Fixed</h3>');
  expect(progress).toContain('keeps the typed date');

  /* Earlier releases: a table row each, linked to the full entry below. */
  const earlier = html.slice(html.indexOf('id="cl-earlier"'));
  expect(earlier).toContain('<td><a href="#cl-1-0-0">1.0.0</a></td><td>12/08/2026</td>');
  expect(earlier).toContain('<h3 id="cl-1-0-0" class="doc-changelog-release">1.0.0, released 12/08/2026</h3>');

  /* Markdown is rendered, and code keeps what it holds. */
  expect(html).toContain('<strong>Everything.</strong>');
  expect(html).toContain('<code>**bold**</code>');
  expect(html).toContain('href="https://example.com/roadmap.md"');
});

test('an empty in progress says so instead of showing an empty section', () => {
  const empty = draft.replace(/## In progress[\s\S]*?(?=## 1\.0\.1)/, '## In progress\n\n');
  const html = renderChangelog(empty, { roadmap });
  expect(html).toContain('Nothing has changed since 1.0.1 yet.');
});

test('only the latest release with nothing earlier leaves out Earlier releases', () => {
  const first = draft.replace(/## 1\.0\.1[\s\S]*?(?=## 1\.0\.0)/, '');
  const html = renderChangelog(first, { roadmap });
  expect(html).toContain('id="cl-latest"');
  expect(html).not.toContain('id="cl-earlier"');
});

test('the build refuses headings it cannot place', () => {
  const at = (...headings) => headingProblems(headings.map((heading) => ({ heading })));
  expect(at('In progress', '1.0.1, released 12/20/2026', '1.0.0, released 12/08/2026')).toEqual([]);
  expect(at('Unreleased')).toHaveLength(1);
  expect(at('1.0.0, released 2026-12-08')).toHaveLength(1);
  expect(at('1.0.0, released 02/30/2026'), 'no such date').toHaveLength(1);
  expect(at('1.0.0, released 12/08/2026', 'In progress'), 'in progress first').toHaveLength(1);
  expect(at('1.0.0, released 12/08/2026', '1.0.1, released 12/20/2026'), 'newest first').toHaveLength(1);
  expect(() => renderChangelog(draft, { roadmap: '# Roadmap\n\n## Planned\n\nNothing.\n' })).toThrow(/Requested/);
});
