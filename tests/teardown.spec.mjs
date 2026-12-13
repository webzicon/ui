/*  Teardown contract: destroy() takes out everything init() added
 *  outside the component's own element, for every component, so an app that
 *  mounts and unmounts views (Blazor, React, HTMX, Turbo) does not pile up
 *  listeners, timers or observers.
 *
 *  An init script counts what is live outside any component element:
 *  listeners on window, document, <html>, <body> and media queries, running
 *  intervals, and observers that are observing. For each docs page, every
 *  example preview is put into an empty stage, initialized, destroyed and
 *  removed, three times. The first round is a warm-up, because some
 *  components bind one shared document listener on first use and keep it on
 *  purpose. After that, a round must leave the counts exactly as it found
 *  them: anything that grows per round is a per-instance leak.
 *
 *  The components created from script (session timeout, command palette,
 *  shortcuts) have no markup to destroy, so they are checked through the
 *  handle their init returns. */

import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = '/tests/fixtures/lifecycle.html';

/* every docs page that has at least one example preview */
const pages = readdirSync(path.join(root, 'docs', 'pages'))
  .filter((f) => f.endsWith('.html'))
  .filter((f) => readFileSync(path.join(root, 'docs', 'pages', f), 'utf8').includes('class="doc-example-preview'))
  .map((f) => f.replace(/\.html$/, ''));

/* Runs in the page before any script. Wraps the browser APIs that reach
   outside an element and keeps a set of what is live. */
function instrument() {
  const live = new Map();
  const ids = new WeakMap();
  let next = 0;
  const idOf = (o) => { if (!ids.has(o)) ids.set(o, ++next); return ids.get(o); };
  const where = (t) => {
    if (t === window) return 'window';
    if (t === document) return 'document';
    if (t === document.documentElement) return 'html';
    if (document.body && t === document.body) return 'body';
    if (typeof MediaQueryList !== 'undefined' && t instanceof MediaQueryList) return 'media';
    return null;
  };
  const capture = (o) => (typeof o === 'boolean' ? o : !!(o && o.capture));
  const key = (t, type, fn, o) => 'listener ' + where(t) + ' ' + type + (capture(o) ? ' capture' : '') +
    ' #' + idOf(fn) + (fn.name ? ' ' + fn.name : '');

  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    /* a once listener removes itself when it fires; it cannot pile up */
    if (fn && where(this) && !(o && typeof o === 'object' && o.once)) live.set(key(this, type, fn, o), true);
    return add.call(this, type, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, o) {
    if (fn && where(this)) live.delete(key(this, type, fn, o));
    return remove.call(this, type, fn, o);
  };

  const setI = window.setInterval;
  const clearI = window.clearInterval;
  window.setInterval = function () {
    const handle = setI.apply(window, arguments);
    live.set('interval ' + handle, true);
    return handle;
  };
  window.clearInterval = function (handle) {
    live.delete('interval ' + handle);
    return clearI.call(window, handle);
  };

  for (const name of ['MutationObserver', 'ResizeObserver', 'IntersectionObserver']) {
    const Ctor = window[name];
    if (!Ctor) continue;
    const observe = Ctor.prototype.observe;
    const disconnect = Ctor.prototype.disconnect;
    Ctor.prototype.observe = function () {
      live.set(name + ' #' + idOf(this), true);
      return observe.apply(this, arguments);
    };
    Ctor.prototype.disconnect = function () {
      live.delete(name + ' #' + idOf(this));
      return disconnect.apply(this, arguments);
    };
  }

  window.__wzLive = () => [...live.keys()].sort();
}

/* what one round left behind compared with before it */
function grown(before, after) {
  return after.filter((k) => !before.includes(k));
}

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.__errors = errors;
  await page.addInitScript(instrument);
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('Lifecycle fixture');
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

for (const slug of pages) {
  test(`init then destroy leaves nothing behind: ${slug}`, async ({ page }) => {
    const rounds = await page.evaluate(async (slug) => {
      const html = await (await fetch('/docs/pages/' + slug + '.html')).text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const previews = [...doc.querySelectorAll('.doc-example-preview')];
      const stage = document.getElementById('stage');
      const frame = () => new Promise((r) => setTimeout(r, 30));
      const counts = [window.__wzLive()];
      for (let round = 0; round < 3; round++) {
        for (const p of previews) stage.appendChild(document.importNode(p, true));
        WebziconUI.init(stage);
        await frame();
        WebziconUI.destroy(stage);
        stage.replaceChildren();
        await frame();
        counts.push(window.__wzLive());
      }
      return { previews: previews.length, counts };
    }, slug);
    expect(rounds.previews).toBeGreaterThan(0);
    const [, warm, second, third] = rounds.counts;
    expect(grown(warm, second), 'left behind by the second round').toEqual([]);
    expect(grown(second, third), 'left behind by the third round').toEqual([]);
  });
}

test('script-created components: destroy() takes out what init() added', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const frame = () => new Promise((r) => setTimeout(r, 30));
    const out = {};
    const cases = {
      sessionTimeout: () => WebziconUI.sessionTimeout.init({ timeout: 60000, warning: 30000 }),
      commandPalette: () => {
        WebziconUI.commandPalette.init({ commands: [{ label: 'Open', action: () => {} }] });
        return { destroy: () => WebziconUI.commandPalette.destroy() };
      },
      shortcuts: () => {
        WebziconUI.shortcuts.init({ shortcuts: [{ keys: ['?'], description: 'Help' }] });
        return { destroy: () => WebziconUI.shortcuts.destroy() };
      },
    };
    for (const [name, make] of Object.entries(cases)) {
      const before = window.__wzLive();
      for (let round = 0; round < 2; round++) {
        const handle = make();
        await frame();
        handle.destroy();
        await frame();
      }
      out[name] = window.__wzLive().filter((k) => !before.includes(k));
    }
    return out;
  });
  expect(result).toEqual({ sessionTimeout: [], commandPalette: [], shortcuts: [] });
});

test('session timeout destroyed while its warning shows releases the page', async ({ page }) => {
  await page.evaluate(() => {
    window.session = WebziconUI.sessionTimeout.init({ timeout: 400, warning: 300 });
  });
  await expect(page.locator('[role="alertdialog"]')).toBeVisible();
  const after = await page.evaluate(() => {
    window.session.destroy();
    return {
      dialogs: document.querySelectorAll('[role="alertdialog"]').length,
      overflow: document.body.style.overflow,
    };
  });
  expect(after).toEqual({ dialogs: 0, overflow: '' });
});

test('loading the script twice keeps the first copy', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const first = window.WebziconUI;
    const before = window.__wzLive().length;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/webzicon-ui.js?again';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return { same: window.WebziconUI === first, added: window.__wzLive().length - before };
  });
  expect(result).toEqual({ same: true, added: 0 });
});
