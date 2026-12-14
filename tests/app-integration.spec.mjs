/*  How the library behaves inside real applications: markup a framework
 *  renders or re-renders, controlled components, phone layouts, and the
 *  details an app depends on when it builds whole screens from the library. */

import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const FIXTURE = '/tests/fixtures/app-integration.html';

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await page.goto(FIXTURE);
  await expect(page.locator('h1')).toHaveText('App integration fixture');
  page.__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
});

test('a menu item rendered after setup gets its role on refresh and on open', async ({ page }) => {
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'menu-item'; b.id = 'added'; b.textContent = 'Second page';
    document.querySelector('#history .menu-list').appendChild(b);
    WebziconUI.refresh(document.getElementById('history'));
  });
  await expect(page.locator('#added')).toHaveAttribute('role', 'menuitem');
  await expect(page.locator('#added')).toHaveAttribute('tabindex', '-1');
  /* and one added with no refresh at all is set up when the menu opens */
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'menu-item'; b.id = 'late'; b.textContent = 'Third page';
    document.querySelector('#history .menu-list').appendChild(b);
  });
  await page.click('#history .menu-trigger');
  await expect(page.locator('#late')).toHaveAttribute('role', 'menuitem');
});

test('the library icon in a search field is 1rem in the tertiary colour', async ({ page }) => {
  const r = await page.evaluate(() => {
    const icon = document.querySelector('#search .icon');
    const probe = document.createElement('span');
    probe.style.color = 'var(--text-tertiary)';
    document.body.appendChild(probe);
    return { w: icon.getBoundingClientRect().width, color: getComputedStyle(icon).backgroundColor, want: getComputedStyle(probe).color };
  });
  expect(r.w).toBe(16);
  expect(r.color).toBe(r.want);
});

test('a combobox option leads with its icon; an unsafe name is ignored', async ({ page }) => {
  await page.click('#objects');
  await page.keyboard.press('ArrowDown');
  const rows = page.locator('[role="option"]');
  await expect(rows.nth(0).locator('.icon.icon-table')).toHaveCount(1);
  await expect(rows.nth(0).locator('.dropdown-item-text .dropdown-item-description')).toHaveText('Table');
  await expect(rows.nth(2).locator('.icon')).toHaveCount(0);
});

test('a tooltip adds its id to aria-describedby and removes only its own', async ({ page }) => {
  await page.focus('#email');
  await expect.poll(() => page.locator('#email').getAttribute('aria-describedby')).toMatch(/^email-help wz-tooltip-\d+$/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#email')).toHaveAttribute('aria-describedby', 'email-help');
});

test('a tooltip hides when a framework removes its owner, even through an ancestor', async ({ page }) => {
  /* keyboard focus shows a tooltip; a click would not */
  await page.evaluate(() => document.querySelector('#history .menu-trigger').setAttribute('data-tooltip', 'History'));
  await page.focus('#history .menu-trigger');
  await expect(page.locator('.tooltip[role="tooltip"]')).toHaveCount(1);
  await page.evaluate(() => document.getElementById('history').remove());
  await expect(page.locator('.tooltip[role="tooltip"]')).toHaveCount(0);
  /* and the next tooltip still works */
  await page.focus('#email');
  await expect(page.locator('.tooltip[role="tooltip"]')).toHaveCount(1);
});

test('a close by the library bubbles webzicon:modal-close, and close() waits for the same exit', async ({ page }) => {
  await page.click('#open-dialog');
  const r = await page.evaluate(async () => {
    const seen = [];
    let exited = null;
    document.addEventListener('webzicon:modal-close', (e) => { seen.push(e.target.id); exited = e.detail.exited; });
    document.getElementById('dialog-x').click();
    const again = WebziconUI.modal.close('dialog');
    return { seen, same: again === exited, isPromise: exited instanceof Promise };
  });
  expect(r).toEqual({ seen: ['dialog'], same: true, isPromise: true });
});

test('a keyed item reports its value and label; an app-owned trigger is left alone', async ({ page }) => {
  const detail = page.evaluate(() => new Promise((r) => document.getElementById('status')
    .addEventListener('webzicon:dropdown-change', (e) => r({ value: e.detail.value, label: e.detail.label, item: e.detail.item.className }), { once: true })));
  await page.click('#status .dropdown-trigger');
  await page.click('#status .dropdown-item');
  expect(await detail).toEqual({ value: 'u-1', label: 'Dana Mitchell', item: 'dropdown-item' });
  await expect(page.locator('#status .placeholder')).toHaveText('Dana Mitchell');
  await expect(page.locator('#status .placeholder')).toHaveClass(/is-chosen/);
  await expect(page.locator('#status .placeholder')).not.toHaveAttribute('style');

  await page.click('#owned .dropdown-trigger');
  await page.click('#owned .dropdown-item');
  await expect(page.locator('#owned-text')).toHaveText('Sky');
  await expect(page.locator('#owned .dropdown-trigger .swatch.tint-sky')).toHaveCount(1);
});

test('a controlled tag input proposes changes and never touches the chips', async ({ page }) => {
  const events = page.evaluate(() => new Promise((r) => {
    const seen = [];
    document.getElementById('tags').addEventListener('webzicon:tags-change', (e) => {
      seen.push(e.detail);
      if (seen.length === 2) r(seen.map((d) => ({ tags: d.tags, added: d.added, removed: d.removed })));
    });
  }));
  await page.fill('#tags .tag-input-field', 'Escalated');
  await page.press('#tags .tag-input-field', 'Enter');
  await page.click('#tags .tag-remove');
  expect(await events).toEqual([
    { tags: ['Priority', 'Escalated'], added: 'Escalated', removed: null },
    { tags: [], added: null, removed: 'Priority' },
  ]);
  /* the app owns the chips and the form value */
  await expect(page.locator('#tags .tag-chip')).toHaveCount(1);
  await expect(page.locator('#tags input[type="hidden"]')).toHaveCount(0);
});

test('in a narrow column a long segmented label wraps inside its own segment', async ({ page }) => {
  const r = await page.evaluate(() => {
    const opts = [...document.querySelectorAll('#narrow .segmented-option')];
    return opts.map((o) => {
      const box = o.getBoundingClientRect();
      const label = o.querySelector('.segmented-label').getBoundingClientRect();
      return { inside: label.left >= box.left - 0.5 && label.right <= box.right + 0.5, width: Math.round(box.width) };
    });
  });
  expect(r.every((x) => x.inside)).toBe(true);
  /* the segments stay equal, so the CSS-only pill still lines up */
  expect(new Set(r.map((x) => x.width)).size).toBe(1);
});

test('the motion icons exist', async ({ page }) => {
  const sizes = await page.evaluate(() => ['motion-full', 'motion-reduced'].map((n) => {
    const s = document.createElement('span');
    s.className = 'icon icon-' + n;
    document.body.appendChild(s);
    return getComputedStyle(s).getPropertyValue('--icon-image').includes('url(');
  }));
  expect(sizes).toEqual([true, true]);
});

/* a lazily loaded tree rendered by a framework */

const treeEvents = () => {
  window.__tree = [];
  for (const t of ['webzicon:tree-toggle', 'webzicon:tree-activate']) {
    document.addEventListener(t, (e) => window.__tree.push({ type: t.slice(14), value: e.detail.value, expanded: e.detail.expanded, item: e.detail.item === e.target }));
  }
};

test('an item with aria-expanded and no group is expandable, and opening it asks the app', async ({ page }) => {
  await page.evaluate(treeEvents);
  const tables = page.locator('#tree [data-value="db1.tables"]');
  const readme = page.locator('#tree [data-value="db1.readme"]');
  const arrow = (l) => l.evaluate((el) => getComputedStyle(el, '::before').visibility);
  expect(await arrow(tables)).toBe('visible');
  expect(await arrow(readme)).toBe('hidden');
  await tables.click();
  await expect(tables).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(tables).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight');
  await readme.click();
  expect(await page.evaluate(() => window.__tree)).toEqual([
    { type: 'toggle', value: 'db1.tables', expanded: true, item: true },
    { type: 'toggle', value: 'db1.tables', expanded: false, item: true },
    { type: 'toggle', value: 'db1.tables', expanded: true, item: true },
    { type: 'activate', value: 'db1.readme', item: true },
  ]);
  /* a cancelled toggle keeps the state */
  await page.evaluate(() => document.addEventListener('webzicon:tree-toggle', (e) => e.preventDefault(), { once: true }));
  await tables.click();
  await expect(tables).toHaveAttribute('aria-expanded', 'true');
});

test('the script writes nothing inside items and no classes, and sets up nodes added later', async ({ page }) => {
  const before = await page.evaluate(() => [...document.querySelectorAll('#tree .tree-item, #tree ul')]
    .map((el) => el.className + '|' + (el.matches('.tree-item') ? el.innerHTML : '')));
  expect(before).toContain('tree-item|Tables');
  expect(before).toContain('tree-item|Readme');
  expect(before).toContain('|');  /* the audit_db group carries no hidden class */
  await page.evaluate(() => {
    const tables = document.querySelector('#tree [data-value="db1.tables"]');
    tables.setAttribute('aria-expanded', 'true');
    tables.insertAdjacentHTML('afterend', '<ul><li><button type="button" class="tree-item" data-value="db1.t.orders">orders</button></li></ul>');
  });
  const orders = page.locator('#tree [data-value="db1.t.orders"]');
  await expect(orders).toHaveAttribute('role', 'treeitem');
  await expect(orders).toHaveAttribute('tabindex', '-1');
  await expect(orders.locator('xpath=ancestor::ul[1]')).toHaveAttribute('role', 'group');
  await expect(orders).toBeVisible();
  /* closing hides the group from aria-expanded, even after the app rewrites its class */
  await page.evaluate(() => {
    const t = document.querySelector('#tree [data-value="db1.tables"]');
    t.setAttribute('aria-expanded', 'false');
    t.nextElementSibling.className = 'app-group';
  });
  await expect(orders).toBeHidden();
  expect(await page.locator('#tree [tabindex="0"]').count()).toBe(1);
});

test('when the app removes the tab stop it moves to the parent, and focus follows', async ({ page }) => {
  const tables = page.locator('#tree [data-value="db1.tables"]');
  await tables.focus();
  await expect(tables).toHaveAttribute('tabindex', '0');
  await page.evaluate(() => document.querySelector('#tree [data-value="db1.tables"]').parentElement.remove());
  const parent = page.locator('#tree [data-value="db1"]');
  await expect(parent).toHaveAttribute('tabindex', '0');
  await expect(parent).toBeFocused();
  expect(await page.locator('#tree [tabindex="0"]').count()).toBe(1);
});

test('a controlled tree only reports the state asked for, and adopts an app-rendered arrow', async ({ page }) => {
  await page.evaluate(treeEvents);
  const server = page.locator('#ctree [data-value="c1"]');
  await server.click();
  await page.keyboard.press('ArrowRight');
  await expect(server).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => window.__tree)).toEqual([
    { type: 'toggle', value: 'c1', expanded: true, item: true },
    { type: 'toggle', value: 'c1', expanded: true, item: true },
  ]);
  expect(await server.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('none');
  expect(await server.locator('.tree-arrow').evaluate((el) => getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage)).toContain('svg');
  /* the app renders the new state, and reveal() does not open anything for it */
  await page.evaluate(() => {
    const s = document.querySelector('#ctree [data-value="c1"]');
    s.insertAdjacentHTML('afterend', '<ul><li><button type="button" class="tree-item" data-value="c1.a">alpha</button></li></ul>');
  });
  const alpha = page.locator('#ctree [data-value="c1.a"]');
  await expect(alpha).toBeHidden();
  await page.evaluate(() => WebziconUI.tree.reveal(document.querySelector('#ctree [data-value="c1.a"]')));
  await expect(server).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => document.querySelector('#ctree [data-value="c1"]').setAttribute('aria-expanded', 'true'));
  await expect(alpha).toBeVisible();
  await expect(page.locator('#ctree [data-value="c2"]')).toHaveAttribute('tabindex', '-1');
});

test('expand, collapse and reveal work without asking, and reveal leaves focus alone', async ({ page }) => {
  await page.evaluate(treeEvents);
  const audit = page.locator('#tree [data-value="db2"]');
  const log = page.locator('#tree [data-value="db2.log"]');
  await expect(log).toBeHidden();
  await page.focus('#email');
  await page.evaluate(() => WebziconUI.tree.reveal(document.querySelector('#tree [data-value="db2.log"]')));
  await expect(audit).toHaveAttribute('aria-expanded', 'true');
  await expect(log).toBeVisible();
  await expect(log).toHaveAttribute('tabindex', '0');
  await expect(page.locator('#email')).toBeFocused();
  await page.evaluate(() => WebziconUI.tree.collapse(document.querySelector('#tree [data-value="db2"]')));
  await expect(log).toBeHidden();
  /* the stop climbs out of the closed group */
  await expect(audit).toHaveAttribute('tabindex', '0');
  await page.evaluate(() => WebziconUI.tree.expand(document.querySelector('#tree [data-value="db2"]')));
  await expect(log).toBeVisible();
  expect(await page.evaluate(() => window.__tree)).toEqual([]);
});

/* splitters and stacked tables on a phone */

test('a splitter stacks below its data-splitter-stack width and comes back as it was', async ({ page }) => {
  const split = page.locator('#split');
  const handle = split.locator('.splitter-handle');
  await expect(split).not.toHaveClass(/is-stacked/);
  await expect(handle).toHaveAttribute('tabindex', '0');
  await handle.focus();
  await page.keyboard.press('ArrowRight');
  const sized = await page.evaluate(() => document.getElementById('split').wzSplitter.getSize());
  expect(sized).toBe(216);
  await page.evaluate(() => {
    window.splitEvents = [];
    document.getElementById('split').addEventListener('webzicon:splitter-change', (e) => window.splitEvents.push(e.detail.stacked));
    document.getElementById('split').wzSplitter.collapse('a');
  });

  /* narrower than 48rem: stacked, natural heights, gutter gone */
  await page.evaluate(() => { document.getElementById('split-wrap').style.width = '30rem'; });
  await expect(split).toHaveClass(/is-stacked/);
  const r = await page.evaluate(() => {
    const s = document.getElementById('split');
    const a = document.getElementById('split-a');
    const b = document.getElementById('split-b');
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return {
      direction: getComputedStyle(s).flexDirection,
      inline: a.style.flex + b.style.flex,
      aboveBelow: rb.top >= ra.bottom - 1,
      natural: Math.abs(ra.height - a.scrollHeight) <= 1,
      fullWidth: Math.abs(ra.width - s.getBoundingClientRect().width) <= 1,
      gutter: getComputedStyle(s.querySelector('.splitter-gutter')).display,
      tabindex: s.querySelector('.splitter-handle').getAttribute('tabindex'),
      aCollapsed: a.classList.contains('is-collapsed'),
      api: s.wzSplitter.isStacked(),
      events: window.splitEvents.slice(),
    };
  });
  expect(r).toEqual({
    direction: 'column', inline: '', aboveBelow: true, natural: true, fullWidth: true,
    gutter: 'none', tabindex: '-1', aCollapsed: false, api: true, events: [false, true],
  });

  /* wide again: the size and the collapsed pane come back */
  await page.evaluate(() => { document.getElementById('split-wrap').style.width = '60rem'; });
  await expect(split).not.toHaveClass(/is-stacked/);
  const back = await page.evaluate(() => {
    const s = document.getElementById('split');
    return {
      collapsed: document.getElementById('split-a').classList.contains('is-collapsed'),
      tabindex: s.querySelector('.splitter-handle').getAttribute('tabindex'),
      api: s.wzSplitter.isStacked(),
      events: window.splitEvents.slice(),
    };
  });
  expect(back).toEqual({ collapsed: true, tabindex: '0', api: false, events: [false, true, false] });
  await page.evaluate(() => document.getElementById('split').wzSplitter.expand());
  expect(await page.evaluate(() => document.getElementById('split').wzSplitter.getSize())).toBe(216);
});

test('a splitter already narrower than its stack width starts stacked, sizes a percentage once side by side, and destroy undoes it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(FIXTURE);
  const split = page.locator('#split');
  await expect(split).toHaveClass(/is-stacked/);
  await expect(split.locator('.splitter-handle')).toHaveAttribute('tabindex', '-1');
  /* a percentage size is worked out when the panes first sit side by side */
  await page.evaluate(() => {
    const s = document.getElementById('split');
    s.wzSplitter.destroy();
    s.firstElementChild.setAttribute('data-size', '40%');
    WebziconUI.splitter.init(s);
  });
  await expect(split).toHaveClass(/is-stacked/);
  await page.setViewportSize({ width: 1400, height: 700 });
  await expect(split).not.toHaveClass(/is-stacked/);
  const ratio = await page.evaluate(() => {
    const s = document.getElementById('split');
    return s.wzSplitter.getSize() / s.getBoundingClientRect().width;
  });
  expect(ratio).toBeGreaterThan(0.38);
  expect(ratio).toBeLessThan(0.42);
  await page.evaluate(() => document.getElementById('split').wzSplitter.destroy());
  await expect(split).not.toHaveClass(/is-stacked/);
});

test('a stacked table hides its header without making the page scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const r = await page.evaluate(() => {
    const head = document.querySelector('#stacked-wide thead');
    return {
      headWidth: head.getBoundingClientRect().width,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      readable: head.textContent.includes('Authentication method'),
    };
  });
  expect(r.headWidth).toBeLessThanOrEqual(1);
  expect(r.overflow).toBeLessThanOrEqual(0);
  expect(r.readable).toBe(true);
});

test('line numbers keep the line breaks and indents of a highlighted pre with no code child', async ({ page }) => {
  const r = await page.evaluate(() => {
    const pre = document.getElementById('sql-lines');
    const code = pre.querySelector(':scope > code.code-rows');
    const rows = [...code.querySelectorAll('.code-line')];
    const line = parseFloat(getComputedStyle(pre).lineHeight);
    return {
      children: Array.from(pre.childNodes).map((n) => n.nodeName),
      text: rows.map((row) => row.querySelector('.code-text').textContent),
      highlighted: code.querySelectorAll('.code-text span').length > 0,
      numbers: rows.map((row) => row.querySelector('.code-num').textContent),
      lines: Math.round(code.getBoundingClientRect().height / line),
    };
  });
  expect(r.children).toEqual(['CODE']);
  expect(r.text).toEqual(['CREATE VIEW x', 'AS', '    SELECT 1']);
  expect(r.highlighted).toBe(true);
  expect(r.numbers).toEqual(['1', '2', '3']);
  expect(r.lines).toBe(3);
});

test('a checkbox keeps its size and sits beside the first line of a wrapped label', async ({ page }) => {
  const r = await page.evaluate(() => {
    const label = document.getElementById('wrap-label');
    const box = label.querySelector('input').getBoundingClientRect();
    const l = label.getBoundingClientRect();
    const line = parseFloat(getComputedStyle(label).lineHeight);
    return { w: box.width, h: box.height, lines: l.height / line, offset: box.top + box.height / 2 - (l.top + line / 2) };
  });
  /* the library-drawn box is 20px by default since 11/30/2026 (16 with -sm) */
  expect(r.w).toBe(20);
  expect(r.h).toBe(20);
  expect(r.lines).toBeGreaterThan(1.5);
  expect(Math.abs(r.offset)).toBeLessThanOrEqual(1.5);
});

test('.auto-columns flows cards down columns at their own heights', async ({ page }) => {
  const measure = () => page.evaluate(() => {
    const cards = [...document.querySelectorAll('#cols > .card')].map((c) => c.getBoundingClientRect());
    return {
      heights: cards.map((r) => Math.round(r.height)),
      lefts: [...new Set(cards.map((r) => Math.round(r.left)))].length,
      /* in one column, each card starts one gap below the one above it */
      gaps: cards.slice(1).map((r, i) => Math.round(r.left) === Math.round(cards[i].left) ? Math.round(r.top - cards[i].bottom) : null).filter((g) => g !== null),
    };
  });
  await page.setViewportSize({ width: 1400, height: 900 });
  let r = await measure();
  expect(r.heights).toEqual([100, 400, 100, 150]);
  expect(r.lefts).toBeGreaterThan(1);
  r.gaps.forEach((g) => expect(g).toBe(16));
  /* the column cap works as on .auto-grid */
  await page.evaluate(() => document.getElementById('cols').style.setProperty('--auto-columns-max-columns', '1'));
  r = await measure();
  expect(r.lefts).toBe(1);
  expect(r.gaps).toEqual([16, 16, 16]);
  /* and a phone gets one column */
  await page.evaluate(() => document.getElementById('cols').style.removeProperty('--auto-columns-max-columns'));
  await page.setViewportSize({ width: 375, height: 800 });
  r = await measure();
  expect(r.lefts).toBe(1);
  expect(r.heights).toEqual([100, 400, 100, 150]);
});

test('a row and a card whose surface is one toggle, with other controls kept separate', async ({ page }) => {
  await page.evaluate(() => {
    window.__edits = 0;
    document.querySelectorAll('.stretched-link[aria-pressed]').forEach((b) => b.addEventListener('click', () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'))));
    document.querySelectorAll('#sel-edit, #sel-card-edit').forEach((b) => b.addEventListener('click', () => { window.__edits++; }));
  });
  for (const [host, toggle, edit] of [['#sel-row', '#sel-toggle', '#sel-edit'], ['#sel-card', '#sel-card-toggle', '#sel-card-edit']]) {
    const before = await page.locator(host).evaluate((h) => (document.getAnimations().forEach((an) => an.finish()), { bg: getComputedStyle(h).backgroundColor, line: getComputedStyle(h).borderTopColor, bar: getComputedStyle(h, '::before').content }));
    /* a click on empty surface, near the bottom-right corner, hits the toggle */
    await page.locator(host).scrollIntoViewIfNeeded();
    const box = await page.locator(host).boundingBox();
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).closest('.stretched-link')?.id, [box.x + box.width - 4, box.y + box.height - 4])).toBe(toggle.slice(1));
    await page.mouse.click(box.x + box.width - 4, box.y + box.height - 4);
    await expect(page.locator(toggle)).toHaveAttribute('aria-pressed', 'true');
    const after = await page.locator(host).evaluate((h) => (document.getAnimations().forEach((an) => an.finish()), { bg: getComputedStyle(h).backgroundColor, bar: getComputedStyle(h, '::before').content, w: getComputedStyle(h, '::before').width }));
    expect(after.bg).not.toBe(before.bg);
    /* a card takes the primary border; a row keeps its divider */
    const line = await page.locator(host).evaluate((h) => getComputedStyle(h).borderTopColor);
    if (host === '#sel-card') expect(line).not.toBe(before.line);
    else expect(line).toBe(before.line);
    expect(before.bar).toBe('none');
    expect(after.w).toBe('3px');
    /* the other control sits above the surface and does not toggle it */
    await page.locator(edit).click();
    await expect(page.locator(toggle)).toHaveAttribute('aria-pressed', 'true');
    /* and keyboard focus reaches both, toggle first, revealing the action */
    await page.locator(toggle).focus();
    await page.keyboard.press('Tab');
    await expect(page.locator(edit)).toBeFocused();
    await page.evaluate(() => document.getAnimations().forEach((an) => an.finish()));
    await expect(page.locator(edit).locator('xpath=ancestor::*[contains(@class,"reveal")][1]')).toHaveCSS('opacity', '1');
  }
  expect(await page.evaluate(() => window.__edits)).toBe(2);
  /* the toggle is named by the title and has no button chrome */
  await expect(page.getByRole('button', { name: 'Design notes', pressed: true })).toHaveCount(1);
  expect(await page.locator('#sel-toggle').evaluate((b) => getComputedStyle(b).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
});

test('a section header is smaller than a page header and wraps its actions', async ({ page }) => {
  const read = () => page.evaluate(() => {
    const title = getComputedStyle(document.getElementById('sec-title'));
    const box = (id) => document.getElementById(id).getBoundingClientRect();
    return {
      size: parseFloat(title.fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize),
      weight: title.fontWeight,
      border: getComputedStyle(document.getElementById('sec')).borderBottomWidth,
      titleBottom: box('sec-meta').bottom,
      actionsTop: box('sec-actions').top,
      actionsRight: box('sec-actions').right,
      wrapRight: box('sec-wrap').right,
    };
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  let r = await read();
  expect(r.size).toBe(1.125);
  expect(r.weight).toBe('600');
  expect(r.border).toBe('0px');
  /* beside the title, at the far end of the row */
  expect(r.actionsTop).toBeLessThan(r.titleBottom);
  expect(Math.abs(r.actionsRight - r.wrapRight)).toBeLessThanOrEqual(1);
  /* in a column too narrow for both, the actions drop below and stay inside */
  await page.evaluate(() => { document.getElementById('sec-wrap').style.width = '9rem'; });
  r = await read();
  expect(r.actionsTop).toBeGreaterThanOrEqual(r.titleBottom);
  expect(r.actionsRight).toBeLessThanOrEqual(r.wrapRight + 1);
});

test('prose lists keep their markers under a reset, and component lists gain none', async ({ page }) => {
  await page.addStyleTag({ content: '@layer webzicon.base { ul, ol { list-style: none; } }' });
  const style = (id) => page.locator(id).evaluate((e) => getComputedStyle(e).listStyleType);
  expect(await style('#prose-ul')).toBe('disc');
  expect(await style('#prose-ul2')).toBe('circle');
  expect(await style('#prose-ol')).toBe('decimal');
  expect(await style('#prose-rows')).toBe('none');
});

test('a close button with the value React writes or a stale id closes the dialog it sits in', async ({ page }) => {
  for (const button of ['#close-true', '#close-gone']) {
    await page.locator('#open-react').click();
    await expect(page.locator('#react-dialog')).toBeVisible();
    await page.locator(button).click();
    await expect(page.locator('#react-dialog')).toBeHidden();
  }
});

test('data-mega-full without a selector matches the nearest bar', async ({ page }) => {
  /* narrower than the panel's 60rem max-width, so the width can only come from the bar */
  const bar = await page.locator('#mega-bar').evaluate((b) => { b.style.width = '40rem'; return b.getBoundingClientRect().width; });
  for (const root of ['#mega-bare', '#mega-true']) {
    await page.locator(root + ' .mega-trigger').click();
    await expect(page.locator(root + ' .mega-panel')).toBeVisible();
    const width = await page.locator(root + ' .mega-panel').evaluate((p) => p.getBoundingClientRect().width);
    expect(Math.abs(width - bar)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(page.locator(root + ' .mega-panel')).toBeHidden();
  }
});

test('a table container joins the tab order only while it scrolls with nothing focusable', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const plain = page.locator('#scroll-plain');
  await expect(plain).toHaveAttribute('tabindex', '0');
  await expect(plain).toHaveAttribute('role', 'region');
  await expect(plain).toHaveAttribute('aria-label', 'Scrollable table');
  await expect(page.locator('#scroll-caption')).toHaveAttribute('aria-label', 'Columns');
  await expect(page.locator('#scroll-named')).toHaveAttribute('aria-label', 'App name');
  await expect(page.locator('#scroll-named')).toHaveAttribute('tabindex', '0');
  /* the link inside already gives the keyboard a way in */
  await expect(page.locator('#scroll-link')).not.toHaveAttribute('tabindex', /.*/);
  /* the arrow keys now scroll it */
  await plain.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => plain.evaluate((b) => b.scrollLeft)).toBeGreaterThan(0);
  await plain.blur();
  /* wide enough to stop scrolling: everything added goes, the label of the app stays */
  await page.evaluate(() => { const w = document.getElementById('scroll-wrap'); w.style.width = '50rem'; });
  await expect(plain).not.toHaveAttribute('tabindex', /.*/);
  await expect(plain).not.toHaveAttribute('role', /.*/);
  await expect(plain).not.toHaveAttribute('aria-label', /.*/);
  await expect(page.locator('#scroll-named')).toHaveAttribute('aria-label', 'App name');
});

test('a workspace of plain text can be reached, and keeps its skip link tabindex otherwise', async ({ page }) => {
  const ws = page.locator('#ws');
  await expect(ws).toHaveAttribute('tabindex', '0');
  await expect(ws).not.toHaveAttribute('role', /.*/);
  /* something focusable appears: the workspace goes back to the value of the app */
  await page.evaluate(() => { document.querySelector('#ws p').appendChild(document.createElement('button')).textContent = 'Act'; });
  await expect(ws).toHaveAttribute('tabindex', '-1');
});

test('a visually hidden label stays inside the table container that scrolls it', async ({ page }) => {
  expect(await page.locator('#scroll-sr').evaluate((s) => s.offsetParent.id)).toBe('scroll-plain');
});

/* a password toggle, an empty state's icon and a stacked cell */

test('an app-rendered password toggle is used as it is, and the password hides again on reset and close', async ({ page }) => {
  await page.click('#open-dialog');
  const own = page.locator('#pw-own');
  await expect(own.locator('.password-toggle')).toHaveCount(1);
  const before = await own.locator('.password-toggle').evaluate((b) => b.innerHTML);
  await own.locator('.password-toggle').click();
  await expect(own.locator('input')).toHaveAttribute('type', 'text');
  await expect(own.locator('.password-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(own.locator('.password-toggle')).toHaveAttribute('aria-label', 'Show password');
  expect(await own.locator('.password-toggle').evaluate((b) => b.innerHTML)).toBe(before);
  /* a form reset hides it */
  await page.evaluate(() => document.getElementById('pw-form').reset());
  await expect(own.locator('input')).toHaveAttribute('type', 'password');
  await expect(own.locator('.password-toggle')).toHaveAttribute('aria-pressed', 'false');
  /* and so does closing the dialog it sits in */
  await own.locator('.password-toggle').click();
  await expect(own.locator('input')).toHaveAttribute('type', 'text');
  await page.click('#dialog-x');
  await expect(own.locator('input')).toHaveAttribute('type', 'password');
  /* without one, the library still adds its own */
  const plain = page.locator('#pw-plain .password-toggle');
  await expect(plain).toHaveClass(/password-toggle-eye/);
  await expect(plain).toHaveAttribute('aria-label', 'Show password');
  await plain.click();
  await expect(plain).toHaveAttribute('aria-label', 'Hide password');
});

test('the library icon in an empty state is 3rem in the border-strong colour', async ({ page }) => {
  const r = await page.evaluate(() => {
    const icon = document.querySelector('#empty .icon');
    const probe = document.createElement('span');
    probe.style.color = 'var(--border-strong)';
    document.body.appendChild(probe);
    return { w: icon.getBoundingClientRect().width, color: getComputedStyle(icon).backgroundColor, want: getComputedStyle(probe).color };
  });
  expect(r.w).toBe(48);
  expect(r.color).toBe(r.want);
});

test('on a phone a stacked cell keeps its badge narrow and every child in the value column', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const r = await page.evaluate(() => {
    const badge = document.getElementById('badge');
    const cell = badge.parentElement;
    const desc = document.getElementById('desc');
    const label = desc.parentElement.getBoundingClientRect();
    return {
      narrow: badge.getBoundingClientRect().width < cell.getBoundingClientRect().width * 0.5,
      inValueColumn: desc.getBoundingClientRect().left > label.left + label.width * 0.35,
    };
  });
  expect(r).toEqual({ narrow: true, inValueColumn: true });
});

test('a response landing after the list closed leaves it closed', async ({ page }) => {
  const input = page.locator('#lazy');
  const list = page.locator('#lazy-root .dropdown-menu');
  await input.pressSequentially('ord');
  await expect.poll(() => page.evaluate(() => window.lazyCalls.length)).toBe(1);
  await expect(list).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await page.evaluate(() => window.lazyCalls[0].resolve([{ value: 'orders', label: 'Orders' }]));
  await page.waitForTimeout(50);
  await expect(list).toBeHidden();
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  /* the next query still loads and shows */
  await input.pressSequentially('e');
  await expect.poll(() => page.evaluate(() => window.lazyCalls.length)).toBe(2);
  await page.evaluate(() => window.lazyCalls[1].resolve([{ value: 'orders', label: 'Orders' }]));
  await expect(list.getByRole('option', { name: 'Orders' })).toBeVisible();
});

test('leaving the field during the debounce cancels the search', async ({ page }) => {
  await page.locator('#lazy').pressSequentially('ord');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(250);
  await expect(page.locator('#lazy-root .dropdown-menu')).toBeHidden();
  expect(await page.evaluate(() => window.lazyCalls.length)).toBe(0);
});

test('a breadcrumb button reads like a breadcrumb link', async ({ page }) => {
  const read = (id) => page.evaluate((i) => {
    const c = getComputedStyle(document.getElementById(i));
    return { color: c.color, size: c.fontSize, family: c.fontFamily, decoration: c.textDecorationLine };
  }, id);
  expect(await read('crumb-button')).toEqual(await read('crumb-link'));
  const box = await page.evaluate(() => {
    const c = getComputedStyle(document.getElementById('crumb-button'));
    return { border: c.borderTopWidth, padding: c.paddingLeft, background: c.backgroundColor };
  });
  expect(box).toEqual({ border: '0px', padding: '0px', background: 'rgba(0, 0, 0, 0)' });
  await page.hover('#crumb-button');
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const hovered = await read('crumb-button');
  expect(hovered.decoration).toBe('underline');
});

test('a multi-select panel in a filter bar grows past a short trigger, within its cap', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.click('#tag-filter .multi-select-trigger');
  const menu = page.locator('#tag-filter .dropdown-menu');
  await expect(menu).toBeVisible();
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const m = await page.evaluate(() => {
    const t = document.querySelector('#tag-filter .multi-select-trigger').getBoundingClientRect();
    const p = document.querySelector('#tag-filter .dropdown-menu').getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const rows = [...document.querySelectorAll('#tag-filter .form-checkbox-label')].map((l) => l.getBoundingClientRect().height);
    return { trigger: t.width, panel: p.width, cap: 20 * rem, rows };
  });
  expect(m.panel).toBeGreaterThan(m.trigger * 2);
  expect(m.panel).toBeLessThanOrEqual(m.cap + 1);
  // every label fits on one line
  expect(Math.max(...m.rows) - Math.min(...m.rows)).toBeLessThan(2);
});

test('the panel is never narrower than a wide trigger', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => { document.querySelector('#tag-filter .multi-select-trigger').style.width = '30rem'; });
  await page.click('#tag-filter .multi-select-trigger');
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const w = await page.evaluate(() => [
    document.querySelector('#tag-filter .multi-select-trigger').getBoundingClientRect().width,
    document.querySelector('#tag-filter .dropdown-menu').getBoundingClientRect().width,
  ]);
  expect(Math.abs(w[1] - w[0])).toBeLessThan(1);
});

test('on a phone the panel stays inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => { document.querySelector('#tag-filter .multi-select-trigger').style.width = '40rem'; });
  await page.click('#tag-filter .multi-select-trigger');
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const r = await page.evaluate(() => {
    const p = document.querySelector('#tag-filter .dropdown-menu').getBoundingClientRect();
    return { left: p.left, right: p.right, vw: document.documentElement.clientWidth };
  });
  expect(r.left).toBeGreaterThanOrEqual(0);
  expect(r.right).toBeLessThanOrEqual(r.vw);
});

test('in a filter field the trigger is as tall as a compact select', async ({ page }) => {
  const h = await page.evaluate(() => [
    document.querySelector('#tag-filter .multi-select-trigger').getBoundingClientRect().height,
    document.getElementById('stage').getBoundingClientRect().height,
  ]);
  expect(Math.abs(h[0] - h[1])).toBeLessThan(1.5);
});

test('a search in the panel filters the options and clears on the next open', async ({ page }) => {
  await page.click('#tag-filter .multi-select-trigger');
  await expect(page.locator('#tags-search')).toBeFocused();
  await page.locator('#tag-filter .form-checkbox').first().check();
  await page.fill('#tags-search', 'REV');
  const labels = page.locator('#tag-filter .form-checkbox-label');
  await expect(labels.nth(0)).toBeHidden();
  await expect(labels.nth(1)).toBeHidden();
  await expect(labels.nth(2)).toBeVisible();
  // hidden options keep their state
  await expect(page.locator('#tag-filter .form-checkbox').first()).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.locator('#tag-filter .multi-select-trigger')).toBeFocused();
  await page.click('#tag-filter .multi-select-trigger');
  await expect(page.locator('#tags-search')).toHaveValue('');
  await expect(labels).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(labels.nth(i)).toBeVisible();
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const results = await new AxeBuilder({ page }).include('#filters').analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test('a long path wraps inside help text and a .text-break', async ({ page }) => {
  const w = await page.evaluate(() => ({
    box: document.getElementById('narrow-box').getBoundingClientRect().width,
    help: document.getElementById('path-help').scrollWidth,
    brk: document.getElementById('path-break').scrollWidth,
    wrap: getComputedStyle(document.getElementById('path-break')).overflowWrap,
  }));
  expect(w.wrap).toBe('anywhere');
  expect(w.help).toBeLessThanOrEqual(Math.ceil(w.box));
  expect(w.brk).toBeLessThanOrEqual(Math.ceil(w.box));
});

test('a link in a sidebar section does not take the label styling', async ({ page }) => {
  const s = await page.evaluate(() => {
    const c = getComputedStyle(document.getElementById('section-link'));
    return { transform: c.textTransform, spacing: c.letterSpacing, weight: c.fontWeight };
  });
  expect(s.transform).toBe('none');
  expect(s.spacing).toBe('normal');
  expect(Number(s.weight)).toBeLessThan(500);
});

test('on a phone the strip keeps its footer action', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await expect(page.locator('#manage-sections')).toBeVisible();
  await expect(page.locator('#section-link')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('#manage-sections')).toBeVisible();
});

test('a switch can be clicked through its role', async ({ page }) => {
  await page.getByRole('switch', { name: 'Notify me' }).click({ timeout: 3000 });
  await expect(page.locator('#notify')).toBeChecked();
});

test('the centre zone grows to --zone-center-max and stays centred', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 800 });
  const m = await page.evaluate(() => {
    const bar = document.getElementById('zoned').getBoundingClientRect();
    const c = document.getElementById('zone-center').getBoundingClientRect();
    const s = document.getElementById('zone-search').getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return { bar: bar.left + bar.width / 2, centre: c.left + c.width / 2, width: c.width, search: s.width, max: 36 * rem };
  });
  expect(Math.abs(m.width - m.max)).toBeLessThan(1);
  expect(Math.abs(m.search - m.width)).toBeLessThan(1);
  expect(Math.abs(m.centre - m.bar)).toBeLessThan(1);
});

test('on a narrow screen the brand truncates and the logo keeps its size', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  const m = await page.evaluate(() => {
    const t = document.getElementById('brand-title');
    const logo = document.getElementById('brand-logo').getBoundingClientRect();
    const brand = document.getElementById('brand').getBoundingClientRect();
    const end = document.getElementById('zone-action');
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return { clipped: t.scrollWidth > t.clientWidth, title: t.getBoundingClientRect().height, logo: [logo.width, logo.height],
             size: 1.5 * rem, brandH: brand.height, endClipped: end.scrollWidth > end.clientWidth,
             vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth };
  });
  expect(m.clipped).toBe(true);
  expect(m.logo[0]).toBeCloseTo(m.size, 0);
  expect(m.logo[1]).toBeCloseTo(m.size, 0);
  expect(m.brandH).toBeLessThan(m.size * 1.6); // one line
  expect(m.endClipped).toBe(false);
  expect(m.sw).toBeLessThanOrEqual(m.vw);
});

test('on a phone the centre takes its own full-width row', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const m = await page.evaluate(() => {
    const bar = document.getElementById('zoned');
    const pad = parseFloat(getComputedStyle(bar).paddingLeft) + parseFloat(getComputedStyle(bar).paddingRight);
    const c = document.getElementById('zone-center').getBoundingClientRect();
    const b = document.getElementById('brand').getBoundingClientRect();
    return { width: c.width, inner: bar.clientWidth - pad, below: c.top >= b.bottom };
  });
  expect(Math.abs(m.width - m.inner)).toBeLessThan(1);
  expect(m.below).toBe(true);
});

test('on a phone a wide end zone does not push the bar past the screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.evaluate(() => { document.getElementById('zone-action').style.width = '212px'; });
  const m = await page.evaluate(() => {
    const bar = document.getElementById('zoned');
    const t = document.getElementById('brand-title');
    return { bar: bar.scrollWidth - bar.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
             clipped: t.scrollWidth > t.clientWidth, action: document.getElementById('zone-action').getBoundingClientRect().width };
  });
  expect(m.bar).toBeLessThanOrEqual(0);
  expect(m.page).toBeLessThanOrEqual(0);
  expect(m.clipped).toBe(true);
  expect(m.action).toBeCloseTo(212, 0);
});

test('--dropdown-max-height sets how tall a dropdown list grows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const h = await page.evaluate(() => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return [getComputedStyle(document.getElementById('items-default')).maxHeight,
            getComputedStyle(document.getElementById('items-tall')).maxHeight, rem];
  });
  expect(parseFloat(h[0])).toBeCloseTo(14 * h[2], 0);
  expect(parseFloat(h[1])).toBeCloseTo(32 * h[2], 0);
  // never past 70% of a short window
  await page.setViewportSize({ width: 1280, height: 500 });
  const short = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('items-tall')).maxHeight));
  expect(short).toBeCloseTo(350, 0);
});

test('setCommands replaces the commands, even while the palette is open', async ({ page }) => {
  await page.evaluate(() => {
    window.pal = WebziconUI.commandPalette.init({ commands: [{ label: 'First' }] });
    WebziconUI.commandPalette.open();
  });
  const items = page.locator('.command-palette-item');
  await expect(items).toHaveText(['First']);
  await page.evaluate(() => WebziconUI.commandPalette.setCommands([{ label: 'Second' }, { label: 'Third' }]));
  await expect(items).toHaveText(['Second', 'Third']);
  await expect(page.locator('.command-palette-input')).toBeFocused();
});

test('load adds debounced results below the commands and drops late ones', async ({ page }) => {
  await page.evaluate(() => {
    window.calls = [];
    WebziconUI.commandPalette.init({
      debounceMs: 80,
      loadingText: 'Searching',
      commands: [{ label: 'Orders page', group: 'Pages' }],
      load: (q) => new Promise((resolve) => { window.calls.push({ q, resolve }); }),
    });
    WebziconUI.commandPalette.open();
  });
  const input = page.locator('.command-palette-input');
  const items = page.locator('.command-palette-item');
  /* nothing typed, nothing asked */
  await expect(items).toHaveCount(1);
  expect(await page.evaluate(() => window.calls.length)).toBe(0);
  /* typed in one step: key by key, a slow runner can pause past the 80 ms
     debounce between keys and ask for "or" first */
  await input.fill('ord');
  await expect(page.locator('.command-palette-empty')).toHaveText('Searching');
  await expect(items).toHaveText(['Orders page']); /* local matches do not wait */
  await expect.poll(() => page.evaluate(() => window.calls.length)).toBe(1);
  expect(await page.evaluate(() => window.calls[0].q)).toBe('ord');
  /* a newer query makes the first response late */
  await input.pressSequentially('e');
  await expect.poll(() => page.evaluate(() => window.calls.length)).toBe(2);
  await page.evaluate(() => window.calls[0].resolve([{ label: 'Orders stale', group: 'Objects' }]));
  await page.waitForTimeout(30);
  await expect(page.locator('.command-palette-item', { hasText: 'stale' })).toHaveCount(0);
  await page.keyboard.press('ArrowDown'); /* one row, wraps to itself */
  await page.evaluate(() => window.calls[1].resolve([{ label: 'Order lines', group: 'Objects' }]));
  await expect(page.locator('.command-palette-group-label')).toHaveText(['Pages', 'Objects']);
  await expect(page.locator('.command-palette-empty')).toHaveCount(0);
  /* a response after closing does nothing, and a rejection only ends the wait */
  await input.fill('x');
  await expect.poll(() => page.evaluate(() => window.calls.length)).toBe(3);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.calls[2].resolve([{ label: 'Late' }]));
  await expect(input).toBeHidden();
  await page.evaluate(() => WebziconUI.commandPalette.open());
  await expect(page.locator('.command-palette-item', { hasText: 'Late' })).toHaveCount(0);
  await input.fill('y');
  await expect.poll(() => page.evaluate(() => window.calls.length)).toBe(4);
  await page.evaluate(() => { window.calls[3].resolve(Promise.reject(new Error('down'))); });
  await expect(page.locator('.command-palette-empty')).toHaveText('No matching commands');
});

test('results landing keep the row someone moved to', async ({ page }) => {
  await page.evaluate(() => {
    WebziconUI.commandPalette.init({
      debounceMs: 0,
      commands: [{ label: 'Alpha one' }, { label: 'Alpha two' }],
      load: (q) => new Promise((resolve) => { if (q === 'alpha') window.finish = resolve; }),
    });
    WebziconUI.commandPalette.open();
  });
  await page.locator('.command-palette-input').pressSequentially('alpha');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.evaluate(() => typeof window.finish)).toBe('function');
  await page.evaluate(() => window.finish([{ label: 'Alpha three' }]));
  await expect(page.locator('.command-palette-item')).toHaveCount(3);
  await expect(page.locator('.command-palette-item[aria-selected="true"]')).toHaveText('Alpha two');
});

test('init can run again and destroy leaves nothing behind', async ({ page }) => {
  await page.evaluate(() => {
    WebziconUI.commandPalette.init({ commands: [{ label: 'Old' }] });
    WebziconUI.commandPalette.init({ commands: [{ label: 'New' }] });
  });
  expect(await page.locator('.command-palette').count()).toBe(1);
  await page.keyboard.press('Control+k');
  await expect(page.locator('.command-palette-item')).toHaveText(['New']);
  await page.keyboard.press('Control+k');
  await expect(page.locator('.command-palette-input')).toBeHidden();
  await page.evaluate(() => WebziconUI.commandPalette.destroy());
  expect(await page.locator('.command-palette').count()).toBe(0);
  await page.keyboard.press('Control+k');
  expect(await page.locator('.command-palette').count()).toBe(0);
  /* the calls are safe with no palette */
  await page.evaluate(() => {
    WebziconUI.commandPalette.open();
    WebziconUI.commandPalette.setCommands([]);
    WebziconUI.commandPalette.destroy();
  });
});

test('items carry groups and icons, and choosing one reports its value', async ({ page }) => {
  await page.evaluate(() => {
    window.seen = [];
    document.addEventListener('webzicon:palette-select', (e) => window.seen.push(['event', e.detail.value, e.detail.item.tag, e.detail.query]));
    WebziconUI.commandPalette.init({
      commands: [
        { label: 'Orders', value: 'obj:orders', description: 'Table', group: 'Objects', icon: 'table', tag: 7 },
        { label: 'Home', value: 'page:home', group: 'Pages', hint: 'G H', action: () => window.seen.push(['action']) },
        { label: 'Audit', value: 'obj:audit', group: 'Objects', icon: 'x" onmouseover="alert(1)' },
        { label: 'Settings' },
      ],
    });
    WebziconUI.commandPalette.open();
  });
  /* the ungrouped row first, then each group in one block */
  await expect(page.locator('.command-palette-item .command-palette-text > :first-child')).toHaveText(['Settings', 'Orders', 'Audit', 'Home']);
  await expect(page.locator('.command-palette-group-label')).toHaveText(['Objects', 'Pages']);
  await expect(page.locator('.command-palette-group').first()).toHaveAttribute('role', 'group');
  await expect(page.locator('.command-palette-item .icon-table')).toHaveCount(1);
  await expect(page.locator('.command-palette-item .icon')).toHaveCount(1);
  await expect(page.locator('.command-palette-description')).toHaveText('Table');
  /* the arrows follow the rows on screen */
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.command-palette-item[aria-selected="true"]')).toContainText('Orders');
  await page.locator('.command-palette-input').pressSequentially('tab');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.seen)).toEqual([['event', 'obj:orders', 7, 'tab']]);
  /* the event comes first, then the action, with the palette closed */
  await page.evaluate(() => { window.seen.length = 0; WebziconUI.commandPalette.open(); });
  await page.locator('.command-palette-item', { hasText: 'Home' }).click();
  expect(await page.evaluate(() => window.seen.map((s) => s[0]))).toEqual(['event', 'action']);
  await expect(page.locator('.command-palette-input')).toBeHidden();
});

test('the palette names its input, stays modal and passes axe', async ({ page }) => {
  await page.evaluate(() => {
    document.getElementById('open-dialog').focus();
    const commands = [];
    for (let i = 0; i < 30; i++) commands.push({ label: 'Row ' + i, description: 'Table', hint: 'K', group: i % 2 ? 'Odd' : 'Even' });
    WebziconUI.commandPalette.init({ label: 'Find anything', emptyText: 'Nothing found', commands });
    WebziconUI.commandPalette.open();
  });
  const input = page.locator('.command-palette-input');
  await expect(page.locator('.command-palette')).toHaveAttribute('aria-modal', 'true');
  await expect(input).toHaveAttribute('aria-label', 'Find anything');
  await page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(input).toBeFocused();
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const results = await new AxeBuilder({ page }).include('.command-palette').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await input.pressSequentially('zzz');
  await expect(page.locator('.command-palette-empty')).toHaveText('Nothing found');
  await expect(page.locator('.command-palette [role="status"]')).toHaveText('Nothing found');
  await page.keyboard.press('Escape');
  await expect(page.locator('#open-dialog')).toBeFocused();
});

test('message rows sit outside the listbox and pass axe', async ({ page }) => {
  const scan = async (scope) => {
    await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
    const r = await new AxeBuilder({ page }).include(scope).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    return r.violations.map((v) => v.id);
  };
  await page.evaluate(() => {
    WebziconUI.commandPalette.init({
      debounceMs: 0, commands: [{ label: 'Alpha' }],
      load: (q) => new Promise((resolve) => { if (q === 'zz') window.finish = resolve; }),
    });
    WebziconUI.commandPalette.open();
  });
  const input = page.locator('.command-palette-input');
  const row = page.locator('.command-palette-empty');
  /* loading with nothing to show yet */
  await input.pressSequentially('zz');
  await expect(row).toHaveText('Loading…');
  await expect(page.locator('.command-palette-list .command-palette-empty')).toHaveCount(0);
  expect(await scan('.command-palette')).toEqual([]);
  /* nothing found */
  await expect.poll(() => page.evaluate(() => typeof window.finish)).toBe('function');
  await page.evaluate(() => window.finish([]));
  await expect(row).toHaveText('No matching commands');
  expect(await scan('.command-palette')).toEqual([]);
  /* results come back and the row goes */
  await input.fill('a');
  await expect(page.locator('.command-palette-item')).toBeVisible();
  await page.keyboard.press('Escape');

  /* the autocomplete has the same two rows */
  await page.locator('#objects').pressSequentially('zzzz');
  await expect(page.locator('#objects-root .dropdown-empty')).toBeVisible();
  await expect(page.locator('#objects-root [role="listbox"] .dropdown-empty')).toHaveCount(0);
  expect(await scan('#objects-root')).toEqual([]);
  await page.locator('#objects').fill('ord');
  await expect(page.locator('#objects-root .dropdown-empty')).toHaveCount(0);
  await expect(page.locator('#objects-root [role="option"]').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#lazy').pressSequentially('q');
  await expect(page.locator('#lazy-root .dropdown-empty')).toHaveText('Loading…');
  await expect(page.locator('#lazy-root [role="listbox"] .dropdown-empty')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.lazyCalls.length)).toBe(1);
  expect(await scan('#lazy-root')).toEqual([]);
});

test('the palette leaves an open dialog alone', async ({ page }) => {
  await page.evaluate(() => WebziconUI.commandPalette.init({ commands: [{ label: 'Alpha' }] }));
  const dialog = page.locator('#dialog');
  const input = page.locator('.command-palette-input');
  await page.click('#open-dialog');
  await expect(dialog).toBeVisible();
  /* the shortcut waits for the dialog */
  await page.keyboard.press('Control+k');
  await expect(input).toBeHidden();
  await expect(dialog).toBeVisible();
  /* opened by the app, Tab and Escape stay with the palette */
  const inside = await page.evaluate(() => {
    const before = document.activeElement;
    WebziconUI.commandPalette.open();
    return before.closest('#dialog') !== null;
  });
  expect(inside).toBe(true);
  await expect(input).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  const above = await page.evaluate(() => {
    document.getAnimations().forEach((a) => a.finish());
    const r = document.querySelector('.command-palette').getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + 10).closest('.command-palette') !== null;
  });
  expect(above).toBe(true);
  await page.keyboard.press('Escape');
  await expect(input).toBeHidden();
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.activeElement.closest('#dialog') !== null)).toBe(true);
  /* the next Escape is the dialog's, and then the shortcut works again */
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.keyboard.press('Control+k');
  await expect(input).toBeFocused();
});

test('the palette fits a short screen and grows on a large one', async ({ page }) => {
  await page.evaluate(() => {
    const commands = [];
    for (let i = 0; i < 40; i++) commands.push({ label: 'Row ' + i });
    WebziconUI.commandPalette.init({ commands });
    WebziconUI.commandPalette.open();
  });
  const measure = async (width, height) => {
    await page.setViewportSize({ width, height });
    return page.evaluate(() => {
      document.getAnimations().forEach((a) => a.finish());
      const r = document.querySelector('.command-palette').getBoundingClientRect();
      const list = document.querySelector('.command-palette-list');
      return { bottom: r.bottom, width: r.width, list: list.clientHeight, scrolls: list.scrollHeight > list.clientHeight };
    });
  };
  const short = await measure(812, 375);
  expect(short.bottom).toBeLessThanOrEqual(375);
  expect(short.list).toBeGreaterThan(100);
  expect(short.scrolls).toBe(true);
  const large = await measure(3840, 2160);
  expect(large.width).toBe(896);
  expect(large.list).toBe(640);
  const phone = await measure(375, 700);
  expect(phone.width).toBeLessThanOrEqual(375 - 32);
});

/* the shortcuts reference */
const SHORTCUTS = {
  hotkeys: ['?', 'Ctrl+/'],
  shortcuts: [{ keys: ['?'], description: 'Show this list' }],
  groups: [
    { title: 'Navigation', shortcuts: [{ keys: 'G then D', description: 'Go to the dashboard' }] },
    { title: 'Search', shortcuts: [{ keys: ['Ctrl', 'K'], description: 'Open the command palette' }] },
  ],
};
const refDialog = (page) => page.locator('.modal:has(.shortcuts-list)');

test('hotkeys — a combination works in a field, a bare key does not', async ({ page }) => {
  await page.evaluate((o) => {
    window.ref = WebziconUI.shortcuts.init(o);
    const i = document.createElement('input'); i.id = 'sc-field'; i.setAttribute('aria-label', 'Field');
    document.body.appendChild(i);
  }, SHORTCUTS);
  await page.locator('#sc-field').focus();
  await page.keyboard.press('?');
  await expect(refDialog(page)).toBeHidden();
  await expect(page.locator('#sc-field')).toHaveValue('?');
  await page.keyboard.press('Control+/');
  await expect(refDialog(page)).toBeVisible();
  await page.keyboard.press('Control+/');
  await expect(refDialog(page)).toBeHidden();
  await expect(page.locator('#sc-field')).toBeFocused();
  // outside a field: "?" toggles, but not with Ctrl held
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+?');
  await expect(refDialog(page)).toBeHidden();
  await page.keyboard.press('?');
  await expect(refDialog(page)).toBeVisible();
  await page.keyboard.press('?');
  await expect(refDialog(page)).toBeHidden();
});

test('the hotkeys wait for another open dialog', async ({ page }) => {
  await page.evaluate((o) => {
    window.ref = WebziconUI.shortcuts.init(o);
    window.pal = WebziconUI.commandPalette.init({ commands: [{ label: 'First' }] });
  }, SHORTCUTS);
  await page.keyboard.press('Control+k');
  await expect(page.locator('.command-palette')).toBeVisible();
  await page.keyboard.press('Control+/');
  await expect(refDialog(page)).toBeHidden();
  await expect(page.locator('.command-palette-input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.command-palette')).toBeHidden();
  // a library modal open: same
  await page.evaluate(() => WebziconUI.modal.open('sc-other'));
  await expect(page.locator('#sc-other')).toBeVisible();
  await page.keyboard.press('Control+/');
  await expect(refDialog(page)).toBeHidden();
  // the app's own open() still works
  await page.keyboard.press('Escape');
  await expect(page.locator('#sc-other')).toBeHidden();
  await page.evaluate(() => window.ref.open());
  await expect(refDialog(page)).toBeVisible();
});

test('groups are titled sections of description lists, with the library close button', async ({ page }) => {
  await page.evaluate((o) => { window.ref = WebziconUI.shortcuts.init(o); window.ref.open(); }, SHORTCUTS);
  const dialog = refDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('dl.shortcuts-list')).toHaveCount(3);
  await expect(dialog.locator('.shortcuts-row > dt')).toHaveText(['Show this list', 'Go to the dashboard', 'Open the command palette']);
  await expect(dialog.locator('.shortcuts-group-title')).toHaveText(['Navigation', 'Search']);
  /* the section is named by its title. Read through the DOM rather than
     getByRole: in Playwright 1.65's Firefox, an accessible-name query followed
     by an axe run crashes the page (a browser fault, not the library's) */
  const region = dialog.locator('section[aria-labelledby]').first();
  await expect(region).toBeVisible();
  const regionName = await region.evaluate((s) => document.getElementById(s.getAttribute('aria-labelledby')).textContent.trim());
  expect(regionName).toBe('Navigation');
  /* a combination is one kbd holding its keys, a sequence a .kbd-seq */
  await expect(dialog.locator('.shortcuts-row').nth(2).locator('dd > kbd > kbd')).toHaveText(['Ctrl', 'K']);
  await expect(dialog.locator('.shortcuts-row').nth(1).locator('.kbd-seq > kbd')).toHaveText(['G', 'D']);
  const close = dialog.locator('.modal-header button');
  /* a drawn close, as the other dialogs have */
  await expect(close.locator('svg')).toHaveCount(1);
  await expect(close).toHaveText('');
  await expect(close).toHaveAttribute('aria-label', 'Close');
  const dd = await dialog.locator('.shortcuts-row > dd').first().evaluate((e) => getComputedStyle(e).marginLeft);
  expect(dd).toBe('0px');
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const results = await new AxeBuilder({ page }).include('.modal:has(.shortcuts-list)').analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await close.click();
  await expect(dialog).toBeHidden();
});

test('a second init replaces the first, and destroy removes it', async ({ page }) => {
  await page.evaluate((o) => {
    WebziconUI.shortcuts.init(o);
    window.ref = WebziconUI.shortcuts.init(o);
  }, SHORTCUTS);
  await expect(page.locator('.modal-backdrop:has(.shortcuts-list)')).toHaveCount(1);
  await page.keyboard.press('?');
  await expect(refDialog(page)).toBeVisible(); // one listener, so it stays open
  await page.keyboard.press('Escape');
  await expect(refDialog(page)).toBeHidden();
  await page.evaluate(() => WebziconUI.shortcuts.destroy());
  await expect(page.locator('.modal-backdrop:has(.shortcuts-list)')).toHaveCount(0);
  await page.keyboard.press('?');
  await expect(page.locator('.shortcuts-list')).toHaveCount(0);
  // the handle is safe to call after destroy
  await page.evaluate(() => { window.ref.destroy(); WebziconUI.shortcuts.open(); });
});

test('a dialog reopened while its exit still plays closes again at once', async ({ page }) => {
  await page.evaluate(() => {
    WebziconUI.modal.open('sc-other');
    WebziconUI.modal.close('sc-other');
    WebziconUI.modal.open('sc-other'); // before the exit has finished
    WebziconUI.modal.close('sc-other');
  });
  await expect(page.locator('#sc-other')).toBeHidden();
});

/* truncating breadcrumbs, copy toasts, focus rings and browser defaults */
const crumbWidths = (page) => page.evaluate(() => [1, 2, 3, 4].map((i) => {
  const li = document.getElementById('crumb-' + i);
  const r = li.getBoundingClientRect();
  return { w: r.width, h: r.height, cut: li.scrollWidth > li.clientWidth };
}));

test('a truncating breadcrumb stays on one line and cuts the ancestors first', async ({ page }) => {
  const c = await crumbWidths(page);
  const nav = await page.locator('#trunc-crumbs').boundingBox();
  // one line: the trail is no taller than one crumb
  expect(nav.height).toBeLessThan(c[3].h * 1.5);
  // the current crumb is whole, the long ancestors are cut
  expect(c[3].cut).toBe(false);
  expect(c[0].cut || c[1].cut).toBe(true);
  // nothing spills out of the 18rem box
  const box = await page.evaluate(() => { const b = document.getElementById('crumb-box'); return b.scrollWidth - b.clientWidth; });
  expect(box).toBeLessThanOrEqual(0);
  // wider, with the ancestors cut but above their minimum: the current crumb
  // takes no share at all, not even the fraction of a pixel that shows an ellipsis
  await page.evaluate(() => { document.getElementById('crumb-box').style.width = '25rem'; });
  const wide = await page.evaluate(() => [1, 2, 4].map((i) => {
    const li = document.getElementById('crumb-' + i);
    const r = document.createRange(); r.selectNodeContents(li);
    return r.getBoundingClientRect().right - li.getBoundingClientRect().right;
  }));
  expect(wide[0] > 1 || wide[1] > 1).toBe(true);
  expect(wide[2]).toBeLessThanOrEqual(0);
  // narrower: the ancestors stop at their minimum, then the current one gives way
  await page.evaluate(() => { document.getElementById('crumb-box').style.width = '15rem'; });
  const n = await crumbWidths(page);
  const em = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('crumb-1')).fontSize));
  for (const k of n) expect(k.w).toBeGreaterThanOrEqual(3.5 * em - 0.5);
  expect(n[3].w).toBeGreaterThan(Math.max(n[0].w, n[1].w));
  expect(n[3].cut).toBe(true);
  expect(Math.abs(n[0].w - 3.5 * em)).toBeLessThan(1);
});

test('a cut crumb shows its name in a tooltip; a whole one does not', async ({ page }) => {
  await page.evaluate(() => { document.getElementById('crumb-box').style.width = '19rem'; });
  await page.keyboard.press('Shift');
  await page.locator('#crumb-2-link').focus();
  const tip = page.locator('.tooltip');
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText('WarehouseArchive');
  // the name is the element's own text, so it is not added as a description
  expect(await page.locator('#crumb-2').getAttribute('aria-describedby')).toBeNull();
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  // the current crumb fits, so hovering it shows nothing
  await page.locator('#crumb-4').hover();
  await page.waitForTimeout(700);
  await expect(page.locator('.tooltip')).toHaveCount(0);
});

test('a button crumb truncates itself, and the trail passes axe', async ({ page }) => {
  await page.evaluate(() => { document.getElementById('crumb-3-btn').textContent = 'dbo_reporting_archive_2026'; });
  const b = await page.evaluate(() => {
    const btn = document.getElementById('crumb-3-btn');
    return { cut: btn.scrollWidth > btn.clientWidth, li: document.getElementById('crumb-3').scrollWidth - document.getElementById('crumb-3').clientWidth };
  });
  expect(b.cut).toBe(true);
  expect(b.li).toBeLessThanOrEqual(1);
  const results = await new AxeBuilder({ page }).include('#trunc-crumbs').analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test('data-copy-toast shows the result as a toast, once', async ({ page }) => {
  await page.evaluate(() => {
    window.__ok = true;
    Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: () => (window.__ok ? Promise.resolve() : Promise.reject(new Error('denied'))) } });
  });
  await page.click('#copy-toast');
  const toast = page.locator('.toast').last();
  await expect(toast).toHaveText(/Name copied/);
  await expect(toast).toHaveClass(/toast-success/);
  await expect(toast).toHaveAttribute('role', 'status');
  await expect(page.locator('#copy-toast')).toHaveClass(/is-copied/);
  // no second announcement in the copy region
  expect(await page.evaluate(() => [...document.querySelectorAll('body > .sr-only[role="status"]')].map((r) => r.textContent).join(''))).toBe('');
  // a failure is a danger toast, and an empty attribute uses the default text
  await page.evaluate(() => { window.__ok = false; });
  await page.click('#copy-toast-plain');
  const fail = page.locator('.toast-danger');
  await expect(fail).toHaveText(/Copy failed/);
  await expect(fail).toHaveAttribute('role', 'alert');
  await page.evaluate(() => { window.__ok = true; });
  await page.click('#copy-toast-plain');
  await expect(page.locator('.toast-success').last()).toHaveText(/Copied to clipboard/);
});

test('plain focusable elements show a ring, a script-focused region does not', async ({ page }) => {
  const ring = (id) => page.evaluate((i) => { const c = getComputedStyle(document.getElementById(i)); return [c.outlineStyle, c.outlineWidth]; }, id);
  // a key press first, so focus counts as keyboard focus (WebKit does not tab to links)
  for (const id of ['plain-link', 'plain-check']) {
    await page.keyboard.press('Shift');
    await page.locator('#' + id).focus();
    expect(await page.evaluate((i) => document.getElementById(i).matches(':focus-visible'), id)).toBe(true);
    expect(await ring(id)).toEqual(['solid', '2px']);
  }
  // the library's ring is not applied (the browser may still draw its own)
  await page.evaluate(() => document.getElementById('region-target').focus());
  expect((await ring('region-target'))[0]).not.toBe('solid');
});

test('parts on paragraphs, headings, dt/dd, buttons and lists carry no browser defaults', async ({ page }) => {
  const s = await page.evaluate(() => {
    const cs = (id) => getComputedStyle(document.getElementById(id));
    return {
      title: cs('rp-title').marginBottom, subtitleBottom: cs('rp-subtitle').marginBottom,
      help: cs('rp-help').marginBottom, empty: [cs('rp-empty').marginTop, cs('rp-empty').marginBottom],
      dd: cs('rp-value').marginLeft, dl: cs('rp-stat').marginTop,
      list: [cs('rp-list').listStyleType, cs('rp-list').paddingLeft, cs('rp-list').marginTop],
      btn: [cs('rp-sidebar-btn').backgroundColor, cs('rp-sidebar-btn').borderTopWidth, cs('rp-sidebar-btn').fontFamily === getComputedStyle(document.body).fontFamily],
    };
  });
  expect(s.title).toBe('0px');
  expect(s.subtitleBottom).toBe('0px');
  expect(s.help).toBe('0px');
  expect(s.empty).toEqual(['0px', '0px']);
  expect(s.dd).toBe('0px');
  expect(s.list[0]).toBe('none');
  expect(s.list[1]).toBe('0px');
  expect(s.list[2]).toBe('0px');
  expect(s.btn[0]).toBe('rgba(0, 0, 0, 0)');
  expect(s.btn[1]).toBe('0px');
  expect(s.btn[2]).toBe(true);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    const results = await new AxeBuilder({ page }).include('#reset-parts').analyze();
    expect(results.violations.map((v) => v.id), theme).toEqual([]);
  }
});


/* layout primitives and the overflow tooltip handoff */
test('moving from a cut crumb onto a whole one closes the tooltip', async ({ page }) => {
  await page.evaluate(() => { document.getElementById('crumb-box').style.width = '19rem'; });
  const c = await crumbWidths(page);
  expect(c[1].cut).toBe(true);
  expect(c[3].cut).toBe(false);
  await page.locator('#crumb-2').hover();  // the li: in WebKit it covers the clipped link's centre
  await expect(page.locator('.tooltip')).toHaveText('WarehouseArchive');
  await page.locator('#crumb-4').hover();
  await expect(page.locator('.tooltip')).toHaveCount(0);
});

test('the layout primitives drop browser margins and list indents; other prose keeps them', async ({ page }) => {
  const s = await page.evaluate(() => {
    const cs = (id) => getComputedStyle(document.getElementById(id));
    return {
      p: [cs('pp-p').marginTop, cs('pp-p').marginBottom],
      own: cs('pp-own').marginTop,
      pre: cs('pp-pre').marginTop,
      dl: [cs('pp-dl').marginTop, cs('pp-dl').marginBottom],
      dd: cs('pp-dd').marginLeft,
      ul: [cs('pp-ul').marginTop, cs('pp-ul').paddingLeft, cs('pp-ul').listStyleType],
      empty: cs('pp-empty').marginTop,
      code: cs('pp-code').marginTop,
      outside: cs('pp-outside').marginTop,
    };
  });
  expect(s.p).toEqual(['0px', '0px']);
  expect(s.own).toBe('8px');
  expect(s.pre).toBe('0px');
  expect(s.dl).toEqual(['0px', '0px']);
  expect(s.dd).toBe('0px');
  expect(s.ul).toEqual(['0px', '0px', 'none']);
  expect(s.empty).toBe('0px');
  expect(s.code).toBe('0px');
  expect(s.outside).not.toBe('0px');
  const results = await new AxeBuilder({ page }).include('#prim-parts').analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

/* the context-only menu and an error in an empty state */
test('a context-only menu takes no layout space, and still opens at the pointer', async ({ page }) => {
  const m = await page.evaluate(() => {
    const menu = document.getElementById('ctx-only');
    const r = menu.getBoundingClientRect();
    const before = document.documentElement.scrollHeight;
    menu.style.display = 'none';
    const without = document.documentElement.scrollHeight;
    menu.style.display = '';
    return { w: r.width, h: r.height, pos: getComputedStyle(menu).position, before, without };
  });
  expect(m.pos).toBe('absolute');
  expect([m.w, m.h]).toEqual([0, 0]);
  expect(m.before).toBe(m.without);
  // a menu with a trigger keeps its inline place
  expect(await page.evaluate(() => {
    const t = document.querySelector('.menu .menu-trigger');
    return t ? getComputedStyle(t.closest('.menu')).position : 'relative';
  })).toBe('relative');
  await page.locator('#es-desc').click({ button: 'right' });
  const list = page.locator('#ctx-only .menu-list');
  await expect(list).toBeVisible();
  await expect(page.locator('#ctx-only .menu-item')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
});

test('an empty state spaces a detail line and an actions row, and passes axe', async ({ page }) => {
  const s = await page.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    const box = r('es-error-box'), desc = r('es-desc'), det = r('es-detail'), act = r('es-actions');
    const cs = getComputedStyle(document.getElementById('es-detail'));
    return {
      gap1: Math.round(det.top - desc.bottom), gap2: Math.round(act.top - det.bottom),
      detailInside: det.right <= box.right + 0.5 && det.left >= box.left - 0.5,
      mono: cs.fontFamily === getComputedStyle(document.querySelector('code') || document.createElement('code')).fontFamily || /mono/i.test(cs.fontFamily),
      wraps: cs.whiteSpace, actionsGap: getComputedStyle(document.getElementById('es-actions')).columnGap,
    };
  });
  expect(s.gap1).toBe(12);
  expect(s.gap2).toBe(16);
  expect(s.detailInside).toBe(true);
  expect(s.mono).toBe(true);
  expect(s.wraps).toBe('pre-wrap');
  expect(s.actionsGap).toBe('8px');
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
    const results = await new AxeBuilder({ page }).include('#es-error-box').analyze();
    expect(results.violations.map((v) => v.id + ' ' + v.nodes.map((n) => n.target + ': ' + n.any.map((x) => x.message).join()).join(' | ')), theme).toEqual([]);
  }
});

/* page-header actions on a phone */
test('page-header actions wrap inside a phone-width header, and stay in one row on a wide one', async ({ page }) => {
  const narrow = await page.evaluate(() => {
    const h = document.getElementById('ph-narrow').getBoundingClientRect();
    const a = document.getElementById('ph-narrow-actions').getBoundingClientRect();
    const tops = [...document.querySelectorAll('#ph-narrow-actions .btn')].map((b) => Math.round(b.getBoundingClientRect().top));
    return { inside: a.right <= h.right + 0.5, lastInside: document.getElementById('ph-narrow-last').getBoundingClientRect().right <= h.right + 0.5, rows: new Set(tops).size };
  });
  expect(narrow.inside).toBe(true);
  expect(narrow.lastInside).toBe(true);
  expect(narrow.rows).toBeGreaterThan(1);
  const wide = await page.evaluate(() => {
    document.getElementById('ph-narrow').parentElement.style.width = '60rem';
    const t = document.querySelector('#ph-narrow .page-header-title').getBoundingClientRect();
    const a = document.getElementById('ph-narrow-actions').getBoundingClientRect();
    const tops = [...document.querySelectorAll('#ph-narrow-actions .btn')].map((b) => Math.round(b.getBoundingClientRect().top));
    return { sameLine: a.top < t.bottom, rows: new Set(tops).size };
  });
  expect(wide.sameLine).toBe(true);
  expect(wide.rows).toBe(1);
});

/* tooltips at the edge and in each theme, list corners, fields, labels, cards, and WCAG 2.5.3 trigger names */
const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));

test('a tooltip at the right edge stays inside the visible area, clear of the scrollbar', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 500 });
  await page.hover('#tip-edge');
  await expect(page.locator('.tooltip.is-open')).toBeVisible();
  await settle(page);
  const r = await page.evaluate(() => {
    const t = document.querySelector('.tooltip.is-open').getBoundingClientRect();
    const b = document.getElementById('tip-edge').getBoundingClientRect();
    const a = document.querySelector('.tooltip.is-open .tooltip-arrow').getBoundingClientRect();
    return { right: t.right, view: document.documentElement.clientWidth, arrowX: a.left + a.width / 2, btnX: b.left + b.width / 2 };
  });
  expect(r.right).toBeLessThanOrEqual(r.view - 7.5);
  expect(Math.abs(r.arrowX - r.btnX)).toBeLessThan(3);
});

test('a tooltip has its own shading in each theme, unlike a card, with a border round the bubble and its pointer', async ({ page }) => {
  const shades = { light: 'rgb(17, 24, 39)', dark: 'rgb(75, 85, 99)', 'high-contrast': 'rgb(0, 0, 0)' };
  for (const theme of ['light', 'dark', 'high-contrast']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await page.hover('#field-in');
    await page.hover('#tip-edge');
    await expect(page.locator('.tooltip.is-open')).toBeVisible();
    await settle(page);
    const c = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'background: var(--tooltip-bg); color: var(--tooltip-text); border: 1px solid var(--tooltip-border)';
      const card = document.createElement('div');
      card.style.cssText = 'background: var(--surface-raised)';
      document.body.appendChild(card);
      document.body.appendChild(probe);
      const want = getComputedStyle(probe);
      const t = getComputedStyle(document.querySelector('.tooltip.is-open'));
      const a = getComputedStyle(document.querySelector('.tooltip.is-open .tooltip-arrow'));
      const out = {
        bg: t.backgroundColor, wantBg: want.backgroundColor, fg: t.color, wantFg: want.color,
        border: t.borderTopColor, wantBorder: want.borderTopColor, borderW: t.borderTopWidth,
        arrowBg: a.backgroundColor, arrowBorder: a.borderTopColor, cardBg: getComputedStyle(card).backgroundColor,
      };
      probe.remove();
      card.remove();
      return out;
    });
    expect(c.bg, theme).toBe(c.wantBg);
    expect(c.bg, theme).toBe(shades[theme]);
    expect(c.bg, theme).not.toBe(c.cardBg);
    expect(c.fg, theme).toBe(c.wantFg);
    expect(c.border, theme).toBe(c.wantBorder);
    expect(c.borderW, theme).toBe('1px');
    expect(c.arrowBg, theme).toBe(c.wantBg);
    expect(c.arrowBorder, theme).toBe(c.wantBorder);
    const results = await new AxeBuilder({ page }).include('.tooltip.is-open').analyze();
    expect(results.violations.map((v) => v.id), theme).toEqual([]);
  }
});

test('a list keeps the corners of the control that opens it', async ({ page }) => {
  await page.click('#sq-dd-trigger');
  await expect(page.locator('#sq-dd .dropdown-menu')).toBeVisible();
  const sq = await page.evaluate(() => ({
    trigger: getComputedStyle(document.getElementById('sq-dd-trigger')).borderTopLeftRadius,
    menu: getComputedStyle(document.querySelector('#sq-dd .dropdown-menu')).borderTopLeftRadius,
  }));
  expect(sq).toEqual({ trigger: '0px', menu: '0px' });
  await page.keyboard.press('Escape');
  const btn = await page.evaluate(() => getComputedStyle(document.querySelector('#btn-dd .dropdown-menu')).borderTopLeftRadius);
  expect(btn).toBe('0px');
  /* a pill button opens a rounded list, not a capsule */
  const pill = await page.evaluate(() => getComputedStyle(document.querySelector('#pill-menu .menu-list')).borderTopLeftRadius);
  expect(pill).toBe('12px');
  /* by default a field's list matches the field */
  const def = await page.evaluate(() => [
    getComputedStyle(document.querySelector('#status .dropdown-trigger')).borderTopLeftRadius,
    getComputedStyle(document.querySelector('#status .dropdown-menu')).borderTopLeftRadius,
  ]);
  expect(def[0]).toBe(def[1]);
});

/* A field must never blend into the surface it sits on. The light field is
   white and the dark field is the page tone, so the fill alone no longer differs
   everywhere; what sets a field apart is its border, at 3:1 against the card
   and the page in every theme, plus a faint inner shadow in light. */
test('a field stands apart from its card and the page in every theme, by its border and, in light, its inner shadow', async ({ page }) => {
  const ratio = (a, b) => {
    const lum = (c) => { const [r, g, bl] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  for (const theme of ['light', 'dark', 'high-contrast']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await settle(page);
    const c = await page.evaluate(() => {
      const f = document.getElementById('field-in');
      const cs = getComputedStyle(f);
      return {
        field: cs.backgroundColor,
        border: cs.borderTopColor,
        shadow: cs.boxShadow,
        trigger: getComputedStyle(document.getElementById('sq-dd-trigger')).backgroundColor,
        card: getComputedStyle(document.getElementById('field-card')).backgroundColor,
        page: getComputedStyle(document.body).backgroundColor,
      };
    });
    expect(c.trigger, theme).toBe(c.field);
    expect(ratio(c.border, c.card), `${theme}: border against the card`).toBeGreaterThanOrEqual(3);
    expect(ratio(c.border, c.page), `${theme}: border against the page`).toBeGreaterThanOrEqual(3);
    if (theme === 'light') expect(c.shadow, 'light: the field is set in').toMatch(/inset/);
    if (theme === 'dark') expect(c.field, 'dark: a step darker than the card').not.toBe(c.card);
    const results = await new AxeBuilder({ page }).include('#field-card').include('#sq-fields').analyze();
    expect(results.violations.map((v) => v.id + ' ' + v.nodes.map((n) => n.target).join()), theme).toEqual([]);
  }
});

test('a switch or checkbox label is only as wide as its text, so empty space beside it does not toggle it', async ({ page }) => {
  const w = await page.evaluate(() => ({
    sw: document.getElementById('sw-label').getBoundingClientRect().width,
    card: document.querySelector('#field-card .card-body').getBoundingClientRect().width,
    cb: document.getElementById('cb-label').getBoundingClientRect().width,
    block: document.getElementById('cb-block').getBoundingClientRect().width,
  }));
  expect(w.sw).toBeLessThan(w.card / 2);
  expect(w.cb).toBeLessThan(w.block / 2);
  const body = await page.locator('#field-card .card-body').boundingBox();
  const lab = await page.locator('#sw-label').boundingBox();
  await page.mouse.click(body.x + body.width - 10, lab.y + lab.height / 2);
  await expect(page.locator('#sw-input')).not.toBeChecked();
  await page.click('#sw-label');
  await expect(page.locator('#sw-input')).toBeChecked();
  const block = await page.locator('#cb-block').boundingBox();
  await page.mouse.click(block.x + block.width - 10, block.y + block.height / 2);
  await expect(page.locator('#cb-input')).not.toBeChecked();
});

test('hovering an interactive card tints its surface and brightens its text, with no underline', async ({ page }) => {
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await page.mouse.move(0, 0);
    await settle(page);
    const before = await page.evaluate(() => getComputedStyle(document.getElementById('hover-soft-text')).color);
    await page.hover('#hover-soft-text', { force: true });
    await settle(page);
    const c = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'background: var(--hover-soft); color: color-mix(in srgb, var(--text-softer) 50%, var(--text))';
      document.body.appendChild(probe);
      const want = getComputedStyle(probe);
      const out = {
        bg: getComputedStyle(document.getElementById('hover-card')).backgroundColor, wantBg: want.backgroundColor,
        text: getComputedStyle(document.getElementById('hover-soft-text')).color, wantText: want.color,
        line: getComputedStyle(document.getElementById('hover-link')).textDecorationLine,
      };
      probe.remove();
      return out;
    });
    expect(c.bg, theme).toBe(c.wantBg);
    expect(c.text, theme).toBe(c.wantText);
    expect(c.text, theme).not.toBe(before);
    expect(c.line, theme).toBe('none');
    const results = await new AxeBuilder({ page }).include('#hover-card').analyze();
    expect(results.violations.map((v) => v.id), theme).toEqual([]);
  }
});

test('WCAG 2.5.3: a trigger is named by its label and then its own visible value', async ({ page }) => {
  /* the name is read through aria-labelledby rather than toHaveAccessibleName:
     in Playwright 1.65's Firefox that query followed by an axe run crashes the
     page (a browser fault, not the library's); axe checks the rule itself */
  const named = (sel) => page.locator(sel).evaluate((el) => el.getAttribute('aria-labelledby').split(' ')
    .map((id) => document.getElementById(id).textContent.trim()).join(' '));
  expect(await named('#tag-filter .multi-select-trigger')).toBe('Tags Any');
  expect(await named('#sq-dd-trigger')).toBe('Owner Choose');
  const results = await new AxeBuilder({ page })
    .include('#filters').include('#status').include('#owned')
    .withRules(['label-content-name-mismatch']).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});
