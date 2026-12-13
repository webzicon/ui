/*  The generated reference: what build/api.mjs reads out of webzicon-ui.js,
 *  and the classes tables build/docs.mjs writes onto each page. Both are
 *  derived rather than typed, so these tests pin the cases that once went
 *  wrong: attributes read in a document-level listener or in a private helper
 *  were missed, and following helpers once leaked every attribute in the
 *  library into a handful of namespaces.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { extractApi } from '../build/api.mjs';

const api = extractApi(readFileSync(new URL('../webzicon-ui.js', import.meta.url), 'utf8'));
const attrs = (name) => api.namespaces.get(name).attrs;
const page = (slug) => readFileSync(new URL(`../docs/pages/${slug}.html`, import.meta.url), 'utf8');
const classRow = (html, cls) => {
  const m = html.match(new RegExp(`<tr><td><code>\\.${cls.replace('*', '\\*')}</code></td><td>(.*?)</td>`));
  return m ? m[1].replace(/<[^>]+>/g, '') : null;
};

test('attributes read by a document-level listener belong to the component it drives', () => {
  expect(attrs('modal')).toEqual(expect.arrayContaining(['data-modal-open', 'data-modal-close', 'data-static']));
  expect(attrs('drawer')).toEqual(expect.arrayContaining(['data-modal-open', 'data-modal-close']));
  expect(attrs('tooltip')).toEqual(expect.arrayContaining(['data-tooltip', 'data-tooltip-title', 'data-tooltip-pos']));
  expect(attrs('menu')).toContain('data-menu-checkbox');
});

test('a delegated attribute with no namespace gets an entry of its own, named after the current name', () => {
  expect(attrs('data-copy')).toEqual(expect.arrayContaining(['data-copy', 'data-copy-target', 'data-copy-toast']));
  /* a chip's value, its row's return target and a message's return target
     are read by the helpers the handler calls, and its events are found
     there too */
  expect(attrs('data-wz-dismiss')).toEqual(['data-chips-return', 'data-dismiss-return', 'data-value', 'data-wz-dismiss']);
  expect(api.namespaces.get('data-wz-dismiss').events.map((e) => e.name).sort()).toEqual(['webzicon:alert-dismiss', 'webzicon:callout-dismiss', 'webzicon:chip-remove', 'webzicon:site-banner-dismiss']);
  expect(attrs('data-wz-clear-chips')).toEqual(['data-chips-return', 'data-wz-clear-chips']);
  expect(api.namespaces.get('data-wz-clear-chips').events.map((e) => e.name)).toEqual(['webzicon:chips-clear']);
  /* reading a chip's data-value in passing does not make the handler a dropdown's */
  expect(attrs('dropdown')).not.toContain('data-wz-dismiss');
  expect(api.namespaces.has('data-dismiss')).toBe(false);
  /* the copy handler shows a toast; that does not make data-copy a toast option */
  expect(attrs('toast')).not.toContain('data-copy');
});

test('options read in a private helper are found', () => {
  expect(attrs('autocomplete')).toEqual(expect.arrayContaining(['data-autocomplete-filter', 'data-options', 'data-description']));
});

test('no namespace inherits the whole library through a shared helper', () => {
  for (const ns of api.namespaces.values()) {
    expect(ns.attrs.length, `${ns.name} reads ${ns.attrs.length} attributes`).toBeLessThan(30);
  }
});

test('the classes table names the component, its parts and its modifiers', () => {
  const buttons = page('buttons');
  expect(classRow(buttons, 'btn')).toBe('Component');
  expect(classRow(buttons, 'btn-primary')).toBe('Modifier, with .btn');
  expect(classRow(buttons, 'btn-sm')).toBe('Modifier, with .btn');
  const modals = page('modals');
  expect(classRow(modals, 'modal-body')).toBe('Part, inside .modal');
  expect(classRow(modals, 'modal-lg')).toBe('Modifier, with .modal');
  /* a family member that always sits inside its root is a part, or a
     modifier of the part it shares an element with, never a modifier of
     the root it sits inside */
  const cards = page('cards');
  expect(classRow(cards, 'flip-card-face')).toBe('Part, inside .flip-card');
  expect(classRow(cards, 'flip-card-front')).toBe('Modifier, with .flip-card-face');
  expect(classRow(page('menu'), 'menu-item-danger')).toBe('Modifier, with .menu-item');
  /* a stat card needs no .card-body, so it is a component of its own */
  expect(classRow(cards, 'stat-card')).toBe('Component');
  expect(classRow(cards, 'stat-value')).toBe('Part, inside .stat-card');
});

test('layout and text helpers are utilities, and only the classes that belong here are listed on the page', () => {
  const lu = page('layout-utilities');
  /* a helper that happens to sit inside a stack in a demo is not a part of it */
  for (const c of ['stack', 'cluster', 'scroll-area', 'text-danger', 'text-mono', 'line-clamp', 'text-break', 'text-nowrap', 'hidden']) {
    expect(classRow(lu, c), c).toBe('Utility');
  }
  expect(classRow(lu, 'container-narrow')).toBe('Modifier, with .container');
  expect(classRow(lu, 'auto-grid-lg')).toBe('Modifier, with .auto-grid');
  /* help text and the table's emphasized cell live with their components */
  expect(classRow(lu, 'form-help')).toBeNull();
  expect(classRow(lu, 'text-primary')).toBeNull();
  expect(classRow(page('inputs'), 'form-help')).not.toBeNull();
  expect(classRow(page('tables'), 'text-primary')).not.toBeNull();
  /* a page of helpers has no single component to take apart */
  expect(lu).not.toContain('id="layout-utilities-anatomy"');
});

test('each class is listed on one page only, and catalogs collapse to one row', () => {
  /* .btn appears in demos all over the docs, but only Buttons lists it */
  expect(classRow(page('modals'), 'btn')).toBeNull();
  expect(classRow(page('brand-logos'), 'brand-*')).not.toBeNull();
  expect(classRow(page('brand-logos'), 'brand-github')).toBeNull();
  expect(classRow(page('layout-utilities'), 'stack')).not.toBeNull();
});
