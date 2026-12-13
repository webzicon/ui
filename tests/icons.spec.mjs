/*  Icons (webzicon-icons.css): each promise the Icons page makes has a test
 *  here. The glyphs are data-URI masks, which fail silently -- a bad URI or a
 *  wrong mask property just paints nothing -- so one test decodes and draws
 *  every glyph rather than trusting that the CSS parsed. */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../icons/icons.json', import.meta.url), 'utf8'));
const names = manifest.groups.flatMap((g) => g.icons.map((i) => i.name));
const css = readFileSync(new URL('../webzicon-icons.css', import.meta.url), 'utf8');
const FIXTURE = '/tests/fixtures/icons.html';

test('the stylesheet ships exactly the icons the manifest lists, with every source\'s licence notice', async () => {
  const shipped = [...css.matchAll(/^\.icon-([a-z0-9-]+) \{ --icon-image:/gm)].map((m) => m[1]);
  expect(shipped).toEqual(names);
  const used = new Set(manifest.groups.flatMap((g) => g.icons.map((i) => i.source || manifest.defaultSource)));
  for (const key of used) {
    const src = manifest.sources[key];
    const license = readFileSync(new URL(`../node_modules/${src.package}/LICENSE`, import.meta.url), 'utf8');
    expect(css, `${src.package} is not named in the header`).toContain(`----- ${src.package} ${src.version} -----`);
    /* the first line of every paragraph of the upstream licence is in the header */
    for (const line of license.split(/\n\s*\n/).map((p) => p.split('\n')[0].trim()).filter(Boolean)) {
      expect(css, `${src.package} licence text is incomplete`).toContain(line);
    }
  }
});

/* The earlier "decodes and draws" test passed while Lucide's <line> elements
   had silently lost their coordinates, because the circles alone painted
   enough pixels. This test closes that gap: it draws each icon's upstream SVG
   (at the same 1.5 stroke) and the library's mask at the same size and
   requires the two drawings to cover the same pixels. */
test('every icon draws the same picture as its upstream glyph', async ({ page }) => {
  await page.goto('/docs/index.html?page=icons');
  await page.locator('body[data-page="icons"]').waitFor();
  const originals = manifest.groups.flatMap((g) => g.icons).map((icon) => {
    const src = manifest.sources[icon.source || manifest.defaultSource];
    const raw = readFileSync(new URL(`../node_modules/${src.package}/${src.set}/${icon.from}.svg`, import.meta.url), 'utf8');
    const svg = raw.replace(/<!--[\s\S]*?-->/g, '')
      .replace(/stroke-width="[\d.]+"/, 'stroke-width="1.5"')
      .replace(/currentColor/g, 'black')
      .replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(width|height)="[^"]*"/g, '').replace(/<svg\b/, '<svg width="48" height="48"'));
    return { name: icon.name, url: 'data:image/svg+xml,' + encodeURIComponent(svg) };
  });
  const results = await page.evaluate(async (list) => {
    const draw = async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 48;
      c.getContext('2d').drawImage(img, 0, 0, 48, 48);
      const a = c.getContext('2d').getImageData(0, 0, 48, 48).data;
      const on = new Uint8Array(48 * 48);
      for (let i = 0; i < on.length; i++) on[i] = a[i * 4 + 3] > 64 ? 1 : 0;
      return on;
    };
    const out = [];
    for (const { name, url } of list) {
      const el = document.querySelector(`.doc-icon-tile[data-icon="${name}"] .icon`);
      const mask = getComputedStyle(el).maskImage.match(/^url\("(.*)"\)$/)[1];
      const [a, b] = [await draw(url), await draw(mask)];
      let both = 0, either = 0;
      for (let i = 0; i < a.length; i++) { both += a[i] & b[i]; either += a[i] | b[i]; }
      out.push({ name, overlap: either ? both / either : 0 });
    }
    return out;
  }, originals);
  for (const r of results) {
    expect(r.overlap, `${r.name} does not match its upstream glyph`).toBeGreaterThan(0.95);
  }
});

test('every glyph is redrawn at the same stroke width, whichever set it comes from', async () => {
  const strokes = [...css.matchAll(/^\.icon-[a-z0-9-]+ \{ --icon-image: url\("[^"]*stroke-width='([\d.]+)'/gm)].map((m) => m[1]);
  expect(strokes).toHaveLength(names.length);
  expect(new Set(strokes)).toEqual(new Set(['1.5']));
});

test('every icon decodes and draws, and the gallery shows each one', async ({ page }) => {
  await page.goto('/docs/index.html?page=icons');
  await page.locator('body[data-page="icons"]').waitFor();
  await expect(page.locator('.doc-icon-tile')).toHaveCount(names.length);
  const results = await page.evaluate(async (list) => {
    const out = [];
    for (const name of list) {
      const el = document.querySelector(`.doc-icon-tile[data-icon="${name}"] .icon`);
      const m = getComputedStyle(el).maskImage.match(/^url\("(.*)"\)$/);
      const rect = el.getBoundingClientRect();
      let painted = 0;
      if (m) {
        const img = new Image();
        img.src = m[1];
        try { await img.decode(); } catch { /* counted as nothing painted */ }
        const c = document.createElement('canvas');
        c.width = c.height = 24;
        const ctx = c.getContext('2d');
        if (img.naturalWidth) ctx.drawImage(img, 0, 0, 24, 24);
        const a = ctx.getImageData(0, 0, 24, 24).data;
        for (let i = 3; i < a.length; i += 4) if (a[i] > 0) painted++;
      }
      out.push({ name, hasMask: !!m, painted, w: rect.width, h: rect.height });
    }
    return out;
  }, names);
  for (const r of results) {
    expect(r.hasMask, `${r.name} has no mask image`).toBe(true);
    expect(r.painted, `${r.name} decodes to an empty image`).toBeGreaterThan(20);
    expect(r.w, `${r.name} has no width`).toBeGreaterThan(0);
    expect(r.h, `${r.name} has no height`).toBeGreaterThan(0);
  }
});

test('an icon takes the text colour, including the colour of its control', async ({ page }) => {
  await page.goto(FIXTURE);
  for (const id of ['#t-text', '#t-primary']) {
    const [color, bg] = await page.locator(`${id} .icon`).evaluate((el) =>
      [getComputedStyle(el.parentElement).color, getComputedStyle(el).backgroundColor]);
    expect(bg, `${id}: the icon is not painted in its text colour`).toBe(color);
  }
});

test('sizes: text-relative default, size classes, the custom property, and container defaults', async ({ page }) => {
  await page.goto(FIXTURE);
  const width = (sel) => page.locator(sel).evaluate((el) => Math.round(el.getBoundingClientRect().width));
  expect(await width('#t-default .icon')).toBe(20);   /* 1.25em of 16px */
  expect(await width('#t-heading .icon')).toBe(40);   /* follows the text */
  expect(await width('#t-xs')).toBe(12);
  expect(await width('#t-xl')).toBe(32);
  expect(await width('#t-var .icon')).toBe(40);       /* a container value reaches the icon */
  expect(await width('#t-btn .icon')).toBe(16);
  expect(await width('#t-btn-lg .icon')).toBe(24);    /* an explicit size beats the container */
  expect(await width('#t-icon-btn .icon')).toBe(20);
  expect(await width('#t-icon-btn-sm .icon')).toBe(16);
});

/* The first version of the forced-colors rule only opted the icon out of
   repainting and relied on currentcolor. This test caught that an opted-out
   element inherits its parent's original colour, not the forced one: the
   primary button's icon stayed white on a white High Contrast page. */
test('in forced-colors mode an icon takes the forced colour of its context instead of vanishing', async ({ page, browserName }) => {
  /* forced colours is a Windows feature that Chromium and Firefox implement;
     WebKit has neither the mode nor forced-color-adjust */
  test.skip(browserName === 'webkit', 'WebKit does not implement forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto(FIXTURE);
  for (const id of ['#t-primary', '#t-plain', '#t-link', '#t-disabled']) {
    const s = await page.locator(`${id} .icon`).evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        adjust: cs.forcedColorAdjust,
        bg: cs.backgroundColor,
        color: getComputedStyle(el.parentElement).color,
        behind: getComputedStyle(el.parentElement).backgroundColor,
      };
    });
    expect(s.adjust, id).toBe('none');
    expect(s.bg, `${id}: the icon does not match its forced text colour`).toBe(s.color);
    expect(s.bg, `${id}: the icon is the colour of what is behind it`).not.toBe(s.behind);
  }
});

/* ---------- the Icons page ---------- */

async function gotoIcons(page) {
  await page.goto('/docs/index.html?page=icons');
  await page.locator('body[data-page="icons"]').waitFor();
}

test('icons that point along the text mirror in right-to-left text, and only those', async ({ page }) => {
  const mirrored = manifest.groups.flatMap((g) => g.icons).filter((i) => i.mirror).map((i) => i.name);
  expect(mirrored).toEqual(expect.arrayContaining(['back', 'forward', 'chevron-left', 'chevron-right', 'undo', 'send']));
  const catalog = JSON.parse(readFileSync(new URL('../webzicon-icons.json', import.meta.url), 'utf8'));
  const marked = catalog.groups.flatMap((g) => g.icons).filter((i) => i.mirror).map((i) => i.name);
  expect(marked.sort()).toEqual([...mirrored].sort());
  await gotoIcons(page);
  const r = await page.evaluate((list) => {
    const host = document.createElement('div');
    const icon = document.createElement('span');
    host.appendChild(icon);
    document.body.appendChild(host);
    const scaleOf = (name, dir) => {
      host.dir = dir;
      icon.className = `icon icon-${name}`;
      return getComputedStyle(icon).scale;
    };
    const out = {
      mirroredRtl: list.map((n) => scaleOf(n, 'rtl')),
      mirroredLtr: list.map((n) => scaleOf(n, 'ltr')),
      playRtl: scaleOf('play-media', 'rtl'),
      cartRtl: scaleOf('cart', 'rtl'),
    };
    host.remove();
    return out;
  }, mirrored);
  for (const s of r.mirroredRtl) expect(s).toBe('-1 1');
  for (const s of r.mirroredLtr) expect(s).toBe('none');
  expect(r.playRtl).toBe('none');
  expect(r.cartRtl).toBe('none');
  /* the page's own demo: the same Back icon faces each way */
  const demo = await page.locator('#icons-a11y .doc-ic-dirs .icon-back').evaluateAll((els) => els.map((e) => getComputedStyle(e).scale));
  expect(demo).toEqual(['none', '-1 1']);
});

test('the icon picker names each option in a tooltip, and the tooltip follows the arrow keys', async ({ page }) => {
  await gotoIcons(page);
  const options = page.locator('#icons-picker .icon-picker-option');
  await expect(options.first()).toHaveAttribute('data-tooltip-title', 'Cart');
  await page.locator('#icons-picker .icon-picker-search').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('.tooltip')).toHaveText('Cart');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#icons-picker input[value="package"]')).toBeFocused();
  await expect(page.locator('.tooltip')).toHaveText('Package');
  /* the radio is not described by its own name a second time */
  expect(await page.locator('#icons-picker input[value="package"]').getAttribute('aria-describedby')).toBeNull();
  /* options built by render() are named too, and one with its own tooltip keeps it */
  const titles = await page.evaluate(() => {
    const host = document.createElement('div');
    host.className = 'icon-picker';
    const grid = document.createElement('div');
    grid.className = 'icon-picker-grid';
    host.appendChild(grid);
    document.body.appendChild(host);
    WebziconUI.iconPicker.render(host, [{ name: 'cart', label: 'Cart' }, { name: 'gift', label: 'Gift' }], { name: 'render-test' });
    const out = [...host.querySelectorAll('.icon-picker-option')].map((o) => o.getAttribute('data-tooltip-title'));
    const own = document.createElement('div');
    own.className = 'icon-picker';
    const opt = document.createElement('label');
    opt.className = 'icon-picker-option';
    opt.setAttribute('data-tooltip', 'Custom');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'own';
    const name = document.createElement('span');
    name.className = 'sr-only';
    name.textContent = 'Own';
    opt.append(radio, name);
    own.appendChild(opt);
    document.body.appendChild(own);
    WebziconUI.iconPicker.init(own);
    out.push(opt.getAttribute('data-tooltip-title'));
    host.remove();
    own.remove();
    return out;
  });
  expect(titles).toEqual(['Cart', 'Gift', null]);
});

test('the set: search filters by name and meaning, hides empty groups and counts what shows', async ({ page }) => {
  await gotoIcons(page);
  const total = names.length;
  await expect(page.locator('#doc-ic-count')).toHaveText(`${total} icons`);
  await page.locator('#doc-ic-search').fill('truck');
  await expect(page.locator('#doc-ic-count')).toHaveText(`1 of ${total} icons`);
  await expect(page.locator('.doc-icon-grid > li:visible .doc-icon-tile')).toHaveAttribute('data-icon', 'shipping');
  await expect(page.locator('[data-icon-group]:visible')).toHaveCount(1);
  await expect(page.locator('.doc-ic-jump li:visible')).toHaveText(['Commerce']);
  await page.locator('#doc-ic-search').fill('zzzz');
  await expect(page.locator('#doc-ic-empty')).toBeVisible();
  await expect(page.locator('#doc-ic-count')).toHaveText(`0 of ${total} icons`);
  await page.locator('#doc-ic-search').fill('');
  await expect(page.locator('.doc-icon-grid > li:visible')).toHaveCount(total);
  await expect(page.locator('#doc-ic-empty')).toBeHidden();
  /* every group has a jump link that reaches its heading */
  const links = await page.locator('.doc-ic-jump a').evaluateAll((as) => as.map((a) => !!document.getElementById(a.hash.slice(1))));
  expect(links).toHaveLength(manifest.groups.length);
  expect(links.every(Boolean)).toBe(true);
});

test('the set: each tile is a button that copies its markup, lines up with its heading, and shows its name as plain text', async ({ page, browserName }) => {
  await gotoIcons(page);
  const tile = page.locator('.doc-icon-tile[data-icon="cart"]');
  await expect(tile).toHaveJSProperty('tagName', 'BUTTON');
  await expect(tile).toHaveAttribute('data-copy', '<span class="icon icon-cart" aria-hidden="true"></span>');
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await tile.click();
    await expect(page.locator('.toast').first()).toContainText('Copied the markup for icon-cart');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('<span class="icon icon-cart" aria-hidden="true"></span>');
  }
  for (const width of [375, 1440, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    const r = await page.evaluate(() => {
      const grid = document.querySelector('.doc-icon-grid');
      const head = document.querySelector('.doc-icon-group');
      const cs = getComputedStyle(document.querySelector('.doc-icon-tile code'));
      /* a name that wraps breaks only after a hyphen */
      const badBreaks = [...document.querySelectorAll('.doc-icon-tile code')].filter((c) => {
        const range = document.createRange();
        const text = c.firstChild;
        let top = null;
        for (let i = 0; i < text.length; i++) {
          range.setStart(text, i);
          range.setEnd(text, i + 1);
          const t = Math.round(range.getBoundingClientRect().top);
          if (top !== null && t > top + 2 && text.data[i - 1] !== '-') return true;
          top = t;
        }
        return false;
      }).map((c) => c.textContent);
      return {
        indent: Math.round(grid.getBoundingClientRect().left - head.getBoundingClientRect().left),
        border: cs.borderTopWidth,
        bg: cs.backgroundColor,
        badBreaks,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    expect(r.indent, `${width}`).toBe(0);
    expect(r.border).toBe('0px');
    expect(r.bg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    expect(r.badBreaks, `${width}`).toEqual([]);
    expect(r.overflow, `${width}`).toBe(false);
  }
});

test('the page practises what it says: tooltips on icon-only buttons, labeled sizes, and labeled standalone icons', async ({ page }) => {
  await gotoIcons(page);
  for (const btn of await page.locator('#icons-components .btn-icon').all()) {
    expect(await btn.getAttribute('aria-label')).toBeTruthy();
    expect(await btn.getAttribute('data-tooltip-title')).toBeTruthy();
  }
  await expect(page.locator('#icons-size .doc-ic-sizes li code')).toHaveText(['icon-xs', 'icon-text', 'icon-sm', 'icon-md', 'icon-lg', 'icon-xl']);
  const sizes = await page.locator('#icons-size .doc-ic-sizes .icon').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  expect(sizes).toEqual([12, 14, 16, 20, 24, 32]);
  for (const icon of await page.locator('#icons-alone tbody .icon').all()) {
    await expect(icon).toHaveAttribute('role', 'img');
    expect(await icon.getAttribute('aria-label')).toBeTruthy();
  }
  /* each payment state has its own shape */
  const states = await page.locator('#icons-alone tbody .icon').evaluateAll((els) => new Set(els.map((e) => e.getAttribute('aria-label') + ':' + [...e.classList].find((c) => c !== 'icon'))).size);
  expect(states).toBe(3);
});

test('the icon research additions ship, and no two meanings that differ share a drawing by accident', async () => {
  const byName = new Map(manifest.groups.flatMap((g) => g.icons).map((i) => [i.name, i]));
  /* a sample of the interface icons */
  for (const name of ['note', 'reply', 'mention', 'pending', 'blocked', 'invoice', 'refund', 'board', 'sidebar', 'collapse-all', 'restore', 'audit-log', 'product', 'weather-clear']) {
    expect(byName.has(name), name).toBe(true);
  }
  const glyph = (name) => { const i = byName.get(name); return `${i.source || manifest.defaultSource}:${i.from}`; };
  expect(glyph('history')).not.toBe(glyph('undo'));
  expect(glyph('motion-full')).not.toBe(glyph('ai'));
  expect(glyph('save')).not.toBe(glyph('task-done'));
  expect(glyph('note')).not.toBe(glyph('document'));
  expect(glyph('product')).not.toBe(glyph('package'));
  /* the panels and the reply arrow face the other way in right-to-left text */
  for (const name of ['reply', 'sidebar', 'details-panel', 'bulleted-list']) expect(byName.get(name).mirror, name).toBe(true);
  /* a numbered list keeps its numerals readable, so it is not mirrored */
  expect(byName.get('numbered-list').mirror).toBeUndefined();
});
