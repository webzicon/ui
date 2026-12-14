/*  Components for the administration and data templates:
 *  the bulk action bar, comment thread, permission
 *  matrix, meter and readiness checklist.
 *  axe covers their docs pages with every other page; these tests cover
 *  behavior and the rules the docs promise. */

import { test, expect } from '@playwright/test';

async function gotoDoc(page, slug) {
  await page.goto(`/docs/index.html?page=${slug}`);
  await page.locator(`body[data-page="${slug}"]`).waitFor();
}

test('the bulk action bar follows the selection, counts it, announces it and clears it', async ({ page }) => {
  await gotoDoc(page, 'bulk-action-bar');
  const bar = page.locator('#bab-basic .bulk-bar');
  const table = page.locator('#doc-bab-table');
  const rows = table.locator('.table-select-row');
  const all = table.locator('.table-select-all');
  const status = page.locator('[role="status"].sr-only');

  /* two orders are ticked in the markup: they count, show and highlight from the start */
  await expect(bar).toBeVisible();
  await expect(bar.locator('.bulk-count')).toHaveText('2 orders selected');
  expect(await table.locator('tr.is-selected').count()).toBe(2);
  expect(await all.evaluate((c) => c.indeterminate)).toBe(true);

  /* the wording for exactly one */
  await rows.nth(0).uncheck();
  await expect(bar.locator('.bulk-count')).toHaveText('1 order selected');
  await expect(status.filter({ hasText: '1 order selected' })).toHaveCount(1);

  /* select-all counts every row */
  await all.check();
  await expect(bar.locator('.bulk-count')).toHaveText('6 orders selected');

  /* clearing unticks everything, hides the bar, and puts focus back */
  await bar.locator('[data-bulk-clear]').click();
  await expect(bar).toBeHidden();
  expect(await rows.evaluateAll((cs) => cs.filter((c) => c.checked).length)).toBe(0);
  await expect(all).not.toBeChecked();
  await expect(all).toBeFocused();
  await expect(status.filter({ hasText: 'Selection cleared' })).toHaveCount(1);
  expect(await table.locator('tr.is-selected').count()).toBe(0);
});

test('with data-bulk-hint the bar keeps its space, so ticking a row never moves the table', async ({ page }) => {
  await gotoDoc(page, 'bulk-action-bar');
  const bar = page.locator('#bab-hint .bulk-bar');
  const row = page.locator('#doc-bab-hint-table .table-select-row').nth(1);
  await row.scrollIntoViewIfNeeded();
  await expect(bar).toHaveClass(/is-empty/);
  await expect(bar.locator('.bulk-hint')).toHaveText('Select orders to mark them shipped, assign them or cancel them.');
  /* the hidden actions are out of the tab order and the accessibility tree */
  await expect(bar.getByRole('button', { name: 'Mark shipped' })).toHaveCount(0);
  const before = await Promise.all([row.boundingBox(), bar.boundingBox()]);
  await row.check();
  await expect(bar).not.toHaveClass(/is-empty/);
  await expect(bar.locator('.bulk-count')).toHaveText('1 order selected');
  await page.waitForTimeout(300);
  const after = await Promise.all([row.boundingBox(), bar.boundingBox()]);
  expect(after[0].y).toBe(before[0].y);
  expect(after[1].height).toBeCloseTo(before[1].height, 0);
  await expect(bar.getByRole('button', { name: 'Mark shipped' })).toBeVisible();
  /* unticking brings the hint back, never .hidden */
  await row.uncheck();
  await expect(bar).toHaveClass(/is-empty/);
  await expect(bar).not.toHaveClass(/hidden/);
});

test('an action that empties the selection hands focus to select-all, and Cancel confirms with the count', async ({ page }) => {
  await gotoDoc(page, 'bulk-action-bar');
  const bar = page.locator('#bab-basic .bulk-bar');
  await bar.getByRole('button', { name: 'Cancel orders' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Cancel 2 orders?');
  await dialog.getByRole('button', { name: 'Cancel 2 orders' }).click();
  await expect(bar).toBeHidden();
  await expect(page.locator('#doc-bab-table .table-select-all')).toBeFocused();
  await expect(page.locator('#doc-bab-table .badge', { hasText: 'Canceled' })).toHaveCount(2);
  /* the library does the same for any action that leaves nothing selected */
  const hintBar = page.locator('#bab-hint .bulk-bar');
  await page.locator('#doc-bab-hint-table .table-select-row').first().check();
  await hintBar.getByRole('button', { name: 'Mark shipped' }).focus();
  await page.locator('#doc-bab-hint-table .table-select-row').first().evaluate((c) => {
    c.checked = false;
    c.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#doc-bab-hint-table .table-select-all')).toBeFocused();
});

test('a sticky bulk bar stays at the top of the scrolling area', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await gotoDoc(page, 'bulk-action-bar');
  const bar = page.locator('#bab-sticky .bulk-bar');
  await page.locator('#doc-bab-sticky-table .table-select-row').first().check();
  /* scroll so the top of the table has gone above the scroller's top */
  const geo = await page.evaluate(async () => {
    const table = document.getElementById('doc-bab-sticky-table');
    const scroller = document.querySelector('main.shell-workspace');
    const top = scroller.getBoundingClientRect().top;
    scroller.scrollBy(0, table.getBoundingClientRect().top - top + 200);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const bar = document.querySelector('#bab-sticky .bulk-bar').getBoundingClientRect();
    return { stuck: Math.round(bar.top - top), tableAbove: table.getBoundingClientRect().top < top };
  });
  expect(geo.tableAbove).toBe(true);
  expect(Math.abs(geo.stuck)).toBeLessThanOrEqual(4);
  await expect(bar).toBeVisible();
  expect(await bar.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
});

test('on a phone the bar keeps count and Clear on one line, and the stacked table keeps select-all', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'bulk-action-bar');
  const bar = page.locator('#bab-basic .bulk-bar');
  await bar.scrollIntoViewIfNeeded();
  const line = await bar.evaluate((b) => {
    const count = b.querySelector('.bulk-count').getBoundingClientRect();
    const clear = b.querySelector('[data-bulk-clear]').getBoundingClientRect();
    const actions = b.querySelector('.bulk-actions').getBoundingClientRect();
    return { sameLine: Math.abs(count.top + count.height / 2 - (clear.top + clear.height / 2)) < 4, actionsBelow: actions.top >= clear.bottom };
  });
  expect(line).toEqual({ sameLine: true, actionsBelow: true });
  const all = page.locator('#doc-bab-table .table-select-all');
  await expect(all).toBeVisible();
  await expect(page.locator('#doc-bab-table .table-select-label')).toBeVisible();
  /* each card's checkbox sits at its start edge, lined up with select-all */
  const xs = await page.locator('#doc-bab-table').evaluate((t) => {
    const a = t.querySelector('.table-select-all').getBoundingClientRect().left;
    const r = t.querySelector('.table-select-row').getBoundingClientRect().left;
    return Math.round(a - r);
  });
  expect(xs).toBe(0);
  /* tapping the words ticks select-all */
  await page.locator('#doc-bab-table .table-select-label').click();
  await expect(bar.locator('.bulk-count')).toHaveText('6 orders selected');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('bulk action bar docs: no hand-written attribute block, and the parts are described', async ({ page }) => {
  await gotoDoc(page, 'bulk-action-bar');
  await expect(page.locator('#bab-a11y pre')).toHaveCount(0);
  const row = (c) => page.locator(`tr:has(td code:text-is("${c}"))`).first();
  await expect(row('data-bulk-clear')).toContainText('select-all');
  await expect(page.locator('.doc-content')).not.toContainText('Not yet described');
  for (const c of ['.bulk-bar-sticky', 'data-bulk-hint']) {
    expect((await row(c).locator('td').last().textContent()).trim().length).toBeGreaterThan(10);
  }
  /* the bar's edge is tinted with the primary color, not grey */
  const edge = await page.locator('#bab-basic .bulk-bar').evaluate((b) => getComputedStyle(b).borderTopColor);
  expect(edge).toMatch(/0\.4\)$/);
});

test('data-bulk-label and data-bulk-label-one reword the count', async ({ page }) => {
  await gotoDoc(page, 'bulk-action-bar');
  await page.evaluate(() => {
    const host = document.querySelector('#bab-label');
    host.insertAdjacentHTML('beforeend', `
      <div class="bulk-bar hidden" id="t-bar" data-bulk-for="#t-table" data-bulk-label="{n} files selected" data-bulk-label-one="{n} file selected">
        <span class="bulk-count"></span></div>
      <table class="table" id="t-table" data-selectable><tbody>
        <tr><td><input type="checkbox" class="form-checkbox table-select-row" aria-label="Select a"></td></tr>
        <tr><td><input type="checkbox" class="form-checkbox table-select-row" aria-label="Select b"></td></tr>
      </tbody></table>`);
    window.WebziconUI.init(host);
  });
  await page.locator('#t-table .table-select-row').first().check();
  await expect(page.locator('#t-bar .bulk-count')).toHaveText('1 file selected');
  await page.locator('#t-table .table-select-row').nth(1).check();
  await expect(page.locator('#t-bar .bulk-count')).toHaveText('2 files selected');
});

test('each permission matrix checkbox is named by its role and permission', async ({ page }) => {
  await gotoDoc(page, 'permission-matrix');
  const box = page.locator('#pm-basic .table-matrix tbody tr').nth(1).locator('input').nth(2);
  await expect(box).toHaveAccessibleName('Support Refund orders');
  /* with groups, a checkbox names its role, group and permission, and the
     "all" checkbox and lock in the header cell stay out of its name */
  await expect(page.getByRole('checkbox', { name: 'Support Orders View', exact: true })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Owner Settings Billing', exact: true })).toBeDisabled();
  /* a row header reads as text in its row, not as another column header */
  const th = await page.locator('#pm-basic tbody th[scope="row"]').first().evaluate((el) => {
    const cs = getComputedStyle(el);
    return { transform: cs.textTransform, size: cs.fontSize, cell: getComputedStyle(el.nextElementSibling).fontSize };
  });
  expect(th.transform).toBe('none');
  expect(th.size).toBe(th.cell);
});

test('permission matrix: as wide as its columns, headers wrap, and the role column sticks with an edge in either direction', async ({ page }) => {
  await gotoDoc(page, 'permission-matrix');
  const basic = page.locator('#pm-basic .table-container');
  const fit = await basic.evaluate((box) => {
    const table = box.querySelector('table');
    const head = table.querySelector('thead th:nth-child(4)');
    return {
      fits: Math.abs(box.getBoundingClientRect().width - table.getBoundingClientRect().width) <= 2.5,
      narrower: box.getBoundingClientRect().width < box.parentElement.getBoundingClientRect().width - 100,
      wraps: head.getBoundingClientRect().height > parseFloat(getComputedStyle(head).lineHeight) * 1.5,
    };
  });
  expect(fit).toEqual({ fits: true, narrower: true, wraps: true });
  await page.setViewportSize({ width: 375, height: 800 });
  for (const dir of ['ltr', 'rtl']) {
    const r = await page.locator('.doc-pm-main .table-container').evaluate(async (c, d) => {
      c.dir = d;
      c.scrollLeft = d === 'rtl' ? -200 : 200;
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const th = c.querySelector('tbody th');
      const edge = getComputedStyle(th, '::after');
      const cb = c.getBoundingClientRect();
      const tb = th.getBoundingClientRect();
      return {
        scrolled: Math.abs(c.scrollLeft) > 100,
        stuck: d === 'rtl' ? Math.abs(tb.right - (cb.right - 1)) <= 1.5 : Math.abs(tb.left - (cb.left + 1)) <= 1.5,
        edge: edge.content !== 'none' && edge.width === '1px',
      };
    }, dir);
    expect(r, dir).toEqual({ scrolled: true, stuck: true, edge: true });
  }
});

test('permission matrix: data-matrix toggles by row and group, marks changes, reports them, and saves or discards', async ({ page }) => {
  await gotoDoc(page, 'permission-matrix');
  const table = page.locator('#doc-pm-matrix');
  const packerAll = page.getByRole('checkbox', { name: 'Every permission for Packer' });
  const ownerAll = page.getByRole('checkbox', { name: 'Every permission for Owner' });
  /* partly checked, and a fully locked row shows its cells' state, disabled */
  expect(await packerAll.evaluate((b) => b.indeterminate)).toBe(true);
  await expect(ownerAll).toBeChecked();
  await expect(ownerAll).toBeDisabled();
  await packerAll.check();
  await expect(page.locator('#doc-pm-count')).toHaveText('5 unsaved changes');
  await expect(table.locator('td.is-changed')).toHaveCount(5);
  /* a click in a cell, outside its box, toggles the box */
  const billing = page.getByRole('checkbox', { name: 'Packer Settings Billing', exact: true });
  await table.locator('tbody tr').first().locator('td').nth(7).click({ position: { x: 4, y: 4 } });
  await expect(billing).not.toBeChecked();
  await expect(page.locator('#doc-pm-count')).toHaveText('4 unsaved changes');
  const changes = await table.evaluate((t) => t.wzMatrix.changes().map((c) => `${c.role}|${c.permission}|${c.checked}`));
  expect(changes).toEqual(['Packer|Orders Refund|true', 'Packer|Customers Edit|true', 'Packer|Products Edit prices|true', 'Packer|Settings Manage staff|true']);
  /* the group's "all" box sets the group for every role but the locked one */
  const settingsAll = page.getByRole('checkbox', { name: 'Settings: every role' });
  await settingsAll.check();
  await expect(page.getByRole('checkbox', { name: 'Support Settings Billing', exact: true })).toBeChecked();
  await page.locator('#doc-pm-discard').click();
  await expect(page.locator('#doc-pm-count')).toHaveText('No unsaved changes');
  await expect(table.locator('td.is-changed')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Packer Orders Refund', exact: true })).not.toBeChecked();
  /* save: the change becomes the saved state and a toast names it */
  await page.getByRole('checkbox', { name: 'Packer Orders Refund', exact: true }).check();
  await page.locator('#doc-pm-save').click();
  await expect(page.locator('.toast').last()).toContainText('Packer: Orders Refund turned on.');
  await expect(page.locator('#doc-pm-count')).toHaveText('No unsaved changes');
  await expect(table.locator('td.is-changed')).toHaveCount(0);
});

test('permission matrix: arrow keys move between checkboxes, and the crosshair marks the row and column', async ({ page }) => {
  await gotoDoc(page, 'permission-matrix');
  const start = page.getByRole('checkbox', { name: 'Support Orders Edit', exact: true });
  await start.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('checkbox', { name: 'Support Orders Refund', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('checkbox', { name: 'Manager Orders Refund', exact: true })).toBeFocused();
  /* the Owner row is locked, so Down stays on the last row it can reach */
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('checkbox', { name: 'Manager Orders Refund', exact: true })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('checkbox', { name: 'Manager Settings Billing', exact: true })).toBeFocused();
  const marked = await page.locator('#doc-pm-matrix .matrix-cross').evaluateAll((ns) =>
    ns.filter((n) => n.tagName === 'TH').map((n) => n.textContent.trim()));
  expect(marked).toEqual(['Settings', 'Billing', 'Manager']);
  /* the lock is a focusable button with its reason in a rich tooltip */
  const lock = page.getByRole('button', { name: 'Why Owner is locked' });
  await lock.focus();
  await expect(page.locator('.tooltip').filter({ hasText: 'An owner can do everything' })).toBeVisible();
});

test('status dots: every state is at least 3:1 against the page in each theme, offline is a ring and busy has a bar', async ({ page }) => {
  await gotoDoc(page, 'status-dots');
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const ratios = await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      const probe = (name) => {
        const d = document.createElement('div');
        d.style.color = `var(${name})`;
        document.body.append(d);
        const c = getComputedStyle(d).color.match(/[\d.]+/g).map(Number);
        d.remove();
        const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      };
      const bg = probe('--surface-raised');
      return ['--dot-online', '--dot-warning', '--dot-error', '--dot-info', '--dot-offline'].map((n) => {
        const l = probe(n);
        return [n, (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05)];
      });
    }, theme);
    for (const [name, r] of ratios) expect(r, `${theme} ${name}`).toBeGreaterThanOrEqual(3);
  }
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  const shapes = await page.evaluate(() => {
    const off = getComputedStyle(document.querySelector('#sd-basic .dot-offline'));
    const busy = getComputedStyle(document.querySelector('#sd-presence .dot-busy'));
    const away = getComputedStyle(document.querySelector('#sd-presence .dot-away'));
    return { offFill: off.backgroundColor, offRing: off.borderTopWidth, busyBar: busy.backgroundImage.includes('linear-gradient'), away: away.backgroundColor !== 'rgba(0, 0, 0, 0)' };
  });
  expect(shapes).toEqual({ offFill: 'rgba(0, 0, 0, 0)', offRing: '2px', busyBar: true, away: true });
});

test('status: a dot and its word stay together, the dot on the middle of the first line', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'status-dots');
  const r = await page.locator('#sd-live .doc-sd-list .status').first().evaluate((st) => {
    st.style.inlineSize = '7rem';
    const dot = st.querySelector('.status-dot').getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(st);
    const lines = [...range.getClientRects()].filter((x) => x.width > 0);
    const first = lines.reduce((a, b) => (b.top < a.top ? b : a));
    const lh = parseFloat(getComputedStyle(st).lineHeight);
    return { wraps: st.getBoundingClientRect().height > lh * 1.5, centered: Math.abs((dot.top + dot.bottom) / 2 - (first.top + lh / 2)) <= 1.5 };
  });
  expect(r).toEqual({ wraps: true, centered: true });
});

test('status: the outage example changes the dot and word together and announces the change', async ({ page }) => {
  await gotoDoc(page, 'status-dots');
  const payments = page.locator('#doc-sd-payments');
  await page.getByRole('button', { name: 'Simulate an outage' }).click();
  await expect(payments).toContainText('Degraded');
  await expect(payments.locator('.status-dot')).toHaveClass(/dot-warning/);
  await expect(page.locator('#doc-sd-announce')).toHaveText('Payments is now degraded.');
  await expect(page.locator('#doc-sd-announce')).toHaveAttribute('role', 'status');
  await page.getByRole('button', { name: 'Resolve the outage' }).click();
  await expect(payments.locator('.status-dot')).toHaveClass(/dot-online/);
  await expect(page.locator('#doc-sd-announce')).toHaveText('Payments is operational again.');
  /* every dot beside a word is hidden, and a dot standing alone is named */
  const unnamed = await page.locator('#status-dots .status-dot:not([aria-hidden="true"]):not([role="img"][aria-label])').count();
  expect(unnamed).toBe(0);
});

test('summary list: stacks by its own width, keeps the key near the value, and aligns the action to the end', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'summary-list');
  const layout = (sel) => page.locator(sel).first().evaluate((row) => {
    const dt = row.querySelector('dt').getBoundingClientRect();
    const dd = row.querySelector('dd:not(.summary-action)').getBoundingClientRect();
    return { stacked: dd.top >= dt.bottom - 1, keyWidth: Math.round(dt.width), listWidth: Math.round(row.getBoundingClientRect().width) };
  });
  /* a wide list: side by side, the key at 14rem (224px), not a third of the row */
  const wide = await layout('#sl-basic .summary-row');
  expect(wide.stacked).toBe(false);
  expect(wide.keyWidth).toBe(224);
  /* a narrow card on the same wide screen stacks */
  expect((await layout('#sl-narrow .summary-row')).stacked).toBe(true);
  /* a section card: side by side, the key a third of the list at most */
  const card = await layout('.summary-card .summary-row');
  expect(card.stacked).toBe(false);
  expect(card.keyWidth).toBeLessThanOrEqual(Math.ceil(card.listWidth * 0.32) + 1);
  /* the action keeps to the end of the row, in either direction */
  for (const dir of ['ltr', 'rtl']) {
    const ok = await page.locator('#sl-change .summary-list').evaluate((list, d) => {
      list.dir = d;
      const row = list.querySelector('.summary-row').getBoundingClientRect();
      const link = list.querySelector('.summary-action a').getBoundingClientRect();
      return d === 'rtl' ? link.left - row.left <= 1 : row.right - link.right <= 1;
    }, dir);
    expect(ok, dir).toBe(true);
  }
});

test('summary list: an empty answer is a value like the others, every Change link names its field, and tiles fill their row', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1200 });
  await gotoDoc(page, 'summary-list');
  const empty = await page.locator('#sl-empty .summary-empty').evaluate((dd) => {
    const other = dd.closest('.summary-list').querySelector('dd:not(.summary-empty):not(.summary-action)');
    return { size: getComputedStyle(dd).fontSize === getComputedStyle(other).fontSize, margin: getComputedStyle(dd).marginTop };
  });
  expect(empty).toEqual({ size: true, margin: '0px' });
  /* each link reads its verb and the key it changes, in the key's own words */
  const links = await page.locator('#summary-list .summary-action a').evaluateAll((as) => as.map((a) => {
    const key = a.closest('.summary-row').querySelector('dt').textContent.trim().toLowerCase();
    return { name: a.textContent.trim().toLowerCase(), key };
  }));
  for (const l of links) {
    if (l.name.startsWith('change')) expect(l.name, l.key).toBe(`change ${l.key}`);
    else expect(l.name.startsWith('add ')).toBe(true);
  }
  await expect(page.locator('.summary-card-action').first()).toHaveAccessibleName('Change shipping');
  /* six tiles share the whole row at 2560 */
  const tiles = await page.locator('#sl-tiles .kv-tiles').evaluate((dl) => {
    const last = dl.lastElementChild.getBoundingClientRect();
    const box = dl.getBoundingClientRect();
    return { rows: new Set([...dl.children].map((t) => Math.round(t.getBoundingClientRect().top))).size, reachesEnd: box.right - last.right <= 1 };
  });
  expect(tiles).toEqual({ rows: 1, reachesEnd: true });
});

test('a meter is a native meter, named, with its value and note read out', async ({ page }) => {
  await gotoDoc(page, 'meter');
  const storage = page.locator('#doc-mt-storage-m');
  expect(await storage.evaluate((m) => m.tagName)).toBe('METER');
  await expect(storage).toHaveAccessibleName('Storage');
  /* Chromium ignores aria-valuetext on a native meter, so the words come
     through aria-describedby: the value, then the note */
  await expect(storage).toHaveAccessibleDescription('6.2 GB of 10 GB 3.8 GB free.');
  await expect(page.locator('#mt-basic meter.meter')).toHaveCount(3);
  await expect(page.locator('#mt-basic .meter-note-danger')).toContainText('Almost full.');
});

test('meter: the plan card fills storage, warns, then archives, and adding seats raises the maximum', async ({ page }) => {
  await gotoDoc(page, 'meter');
  const upload = page.locator('#doc-mt-upload');
  const note = page.locator('#doc-mt-storage-n');
  const status = page.locator('#doc-mt-status');
  await upload.click();
  await expect(page.locator('#doc-mt-storage-v')).toHaveText('7.2 GB of 10 GB');
  await expect(note).toHaveClass('meter-note meter-note-warning');
  await expect(status).toHaveText('Storage 7.2 GB of 10 GB. Getting full.');
  await upload.click();
  await upload.click();
  await expect(note).toHaveClass('meter-note meter-note-danger');
  await upload.click();
  await expect(note).toContainText('Full. Uploads are paused.');
  /* full: pressed from the keyboard, the button keeps focus and says why
     nothing happened (WebKit does not focus a button on a mouse click) */
  await upload.focus();
  await page.keyboard.press('Enter');
  await expect(upload).toBeEnabled();
  await expect(upload).toBeFocused();
  await expect(status).toHaveText('Storage is full. Archive old files before uploading more.');
  await note.getByRole('link', { name: 'Archive old files' }).click();
  await expect(page.locator('#doc-mt-storage-v')).toHaveText('6.2 GB of 10 GB');
  await expect(note).toHaveClass('meter-note');
  await expect(upload).toBeFocused();
  await page.locator('#doc-mt-add-seats').click();
  expect(await page.locator('#doc-mt-seats-m').evaluate((m) => [m.value, m.max])).toEqual([8, 15]);
  await expect(page.locator('#doc-mt-seats-v')).toHaveText('8 of 15');
  await expect(page.locator('#doc-mt-seats-n')).toHaveText('7 seats free.');
});

test('meter: every theme fills at least 3:1 against the track, and sizes set the height', async ({ page }) => {
  await gotoDoc(page, 'meter');
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const ratios = await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      const probe = (name) => {
        const d = document.createElement('div');
        d.style.color = `var(${name})`;
        document.body.append(d);
        const c = getComputedStyle(d).color.match(/[\d.]+/g).map(Number);
        d.remove();
        const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      };
      const track = probe('--meter-track');
      const ratio = (l) => (Math.max(l, track) + 0.05) / (Math.min(l, track) + 0.05);
      return ['--meter-good', '--meter-fair', '--meter-poor'].map((n) => ratio(probe(n)));
    }, theme);
    for (const r of ratios) expect(r, theme).toBeGreaterThanOrEqual(3);
  }
  /* the high-contrast theme outlines the track so its full length shows */
  const edge = await page.locator('#doc-mt-storage-m').evaluate((m) => getComputedStyle(m).outlineColor);
  expect(edge).not.toBe('rgba(0, 0, 0, 0)');
  const heights = await page.locator('#mt-sizes meter').evaluateAll((ms) => ms.map((m) => m.getBoundingClientRect().height));
  expect(heights).toEqual([4, 8, 12]);
});

test('meter: in forced colors the track is outlined and the note icons are drawn in the text color', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'forced colors are emulated in Chromium only');
  await page.emulateMedia({ forcedColors: 'active' });
  await gotoDoc(page, 'meter');
  const outline = await page.locator('#doc-mt-storage-m').evaluate((m) => getComputedStyle(m).outlineColor);
  expect(outline).not.toBe('rgba(0, 0, 0, 0)');
  const icon = await page.locator('#mt-basic .meter-note-danger').evaluate((n) => {
    const b = getComputedStyle(n, '::before');
    return { bg: b.backgroundColor, adjust: b.forcedColorAdjust, mask: b.maskImage };
  });
  expect(icon.adjust).toBe('none');
  expect(icon.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(icon.mask).toContain('data:image/svg+xml');
});

test('meter: a note wraps under its words, not its icon, and a table meter is named by column and row', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'meter');
  /* the icon hangs: the note's text starts after it on every line */
  const hang = await page.locator('#doc-mt-d1-n').evaluate((n) => {
    const icon = getComputedStyle(n, '::before');
    return { pad: parseFloat(getComputedStyle(n).paddingInlineStart), icon: parseFloat(icon.width), pos: icon.position };
  });
  expect(hang.pos).toBe('absolute');
  expect(hang.pad).toBeGreaterThan(hang.icon);
  const credit = page.locator('#mt-table meter').nth(3);
  await expect(credit).toHaveAccessibleName('Credit used Rosa Delgado');
  await expect(credit).toHaveAccessibleDescription('$4,820 of $5,000');
  /* on a phone the meter stays inside the table rather than off its edge */
  const fit = await page.locator('#mt-table .table-container').evaluate((box) => {
    const m = box.querySelectorAll('meter')[3].getBoundingClientRect();
    const b = box.getBoundingClientRect();
    return { inside: m.right <= b.right + 0.5, width: m.width, scrolls: box.scrollWidth > box.clientWidth };
  });
  expect(fit.inside).toBe(true);
  expect(fit.scrolls).toBe(false);
  expect(fit.width).toBeGreaterThanOrEqual(64);
});

test('readiness checks say their state in words, and failures link to the fix', async ({ page }) => {
  await gotoDoc(page, 'readiness-checklist');
  const items = page.locator('#rc-basic .checklist-item');
  await expect(items.locator('.checklist-state')).toHaveText(['Missing', 'Needs attention', 'Passed', 'Passed', 'Not needed']);
  /* each state shows an icon, drawn in the state's color */
  const icon = await items.first().locator('.checklist-state').evaluate((el) => getComputedStyle(el, '::before').maskImage);
  expect(icon).toContain('data:image/svg+xml');
  await expect(items.first().locator('.checklist-action')).toHaveAccessibleName(/^Add a photo ?: product photo$/);
  await expect(page.locator('#doc-rc-summary')).toHaveText('2 of 4 checks passed. 1 missing, 1 needs attention.');
  await expect(page.locator('#doc-rc-publish')).toHaveAttribute('aria-disabled', 'true');
});

test('checklist.set changes a check, keeps the work on top, recounts, and keeps focus on the check', async ({ page }) => {
  await gotoDoc(page, 'readiness-checklist');
  const list = page.locator('#doc-rc-list');
  /* fixing the price: the link goes, focus stays on its check, and the check moves below the work to do */
  await page.locator('[data-fix="price"]').focus();
  await page.keyboard.press('Enter');
  const price = page.locator('#doc-rc-price');
  await expect(price.locator('.checklist-state')).toHaveText('Passed');
  await expect(price.locator('.checklist-action')).toBeHidden();
  await expect(price).toBeFocused();
  await expect(list.locator('.checklist-state')).toHaveText(['Missing', 'Passed', 'Passed', 'Passed', 'Not needed']);
  await expect(page.locator('#doc-rc-summary')).toHaveText('3 of 4 checks passed. 1 missing.');
  /* the photo: Checking with a turning ring, then Passed, and Publish becomes available */
  await page.locator('[data-fix="photo"]').click();
  const photo = page.locator('#doc-rc-photo');
  await expect(photo.locator('.checklist-state')).toHaveText('Checking');
  expect(await photo.locator('.checklist-state').evaluate((e) => getComputedStyle(e, '::before').animationName)).toBe('spinner-rotate');
  await expect(page.locator('#doc-rc-summary')).toHaveText('3 of 4 checks passed. 1 still checking.');
  await expect(photo.locator('.checklist-state')).toHaveText('Passed', { timeout: 5000 });
  await expect(page.locator('#doc-rc-summary')).toHaveText('4 of 4 checks passed. Ready to go.');
  await expect(page.locator('#doc-rc-publish')).not.toHaveAttribute('aria-disabled', /./);
  /* a not-needed check is muted and left out of the count */
  const counts = await page.evaluate(() => WebziconUI.checklist.summary('#doc-rc-list'));
  expect(counts).toEqual({ total: 4, pass: 4, warn: 0, fail: 0, pending: 0, skip: 1, ready: true });
});

test('a comment thread is an ordered list of articles, and internal notes say so in words', async ({ page }) => {
  await gotoDoc(page, 'comment-thread');
  const thread = page.locator('#ct-basic ol.thread');
  await expect(thread.locator('> li > article.thread-item')).toHaveCount(2);
  await expect(thread.locator('time').first()).toHaveAttribute('datetime', /2026-11-27/);
  await expect(page.locator('#ct-internal .thread-item-internal .thread-meta')).toContainText('Internal note');
});

test('a stat change draws its arrow, and is-good or is-bad sets the color apart from the direction', async ({ page }) => {
  await gotoDoc(page, 'cards');
  /* the arrow takes room in the row, so the text starts after it */
  const offset = await page.locator('#statistic .stat-change.up').first().evaluate((el) => {
    const range = document.createRange(); range.selectNodeContents(el);
    return range.getClientRects()[0].left - el.getBoundingClientRect().left;
  });
  expect(offset).toBeGreaterThan(10);
  const color = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).color);
  expect(await color('#statistic .stat-change.down.is-good'), 'a fall marked good is green, like a rise')
    .toBe(await color('#statistic .stat-change.up'));
  expect(await color('#statistic .stat-change.up.is-bad'), 'a rise marked bad is red')
    .not.toBe(await color('#statistic .stat-change.up'));
});

test('a plain link takes the theme link color, not the browser default', async ({ page }) => {
  await page.goto('/templates/dashboard.html');
  const [color, token] = await page.locator('.table a').first().evaluate((a) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--text-link)'; document.body.append(probe);
    return [getComputedStyle(a).color, getComputedStyle(probe).color];
  });
  expect(color).toBe(token);
  expect(color).not.toBe('rgb(0, 0, 238)');
});

test('a table placed directly in a card loses its own frame; one in a card body keeps it', async ({ page }) => {
  await gotoDoc(page, 'tables');
  const frame = (sel) => page.locator(sel).first().evaluate((el) => {
    const cs = getComputedStyle(el);
    return { border: cs.borderTopWidth, shadow: cs.boxShadow, radius: cs.borderTopLeftRadius };
  });
  expect(await frame('#table-in-card .card > .table-container')).toEqual({ border: '0px', shadow: 'none', radius: '0px' });
  expect((await frame('#table-numbers .table-container')).border).toBe('1px');
});

/* ---------- Tables ---------- */

test('tables: headers and virtual cells stay on one line, and a table stacks by its own width', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await gotoDoc(page, 'tables');
  /* a sort arrow stays beside its word: the header is one line tall */
  const head = await page.locator('#table-variants thead th').evaluateAll((ths) => ths.map((th) => {
    const btn = th.querySelector('.table-sort-btn');
    return { ws: getComputedStyle(btn).whiteSpace, h: Math.round(btn.getBoundingClientRect().height) };
  }));
  for (const h of head) expect(h.ws).toBe('nowrap');
  expect(new Set(head.map((h) => h.h)).size).toBe(1);
  /* every rendered row of the virtual table is one height, even on a phone */
  const heights = await page.locator('#doc-virtual tbody tr[aria-rowindex]').evaluateAll((rows) => [...new Set(rows.map((r) => Math.round(r.getBoundingClientRect().height)))]);
  expect(heights).toHaveLength(1);
  /* on a phone the orders table is cards */
  const stacked = (sel) => page.locator(sel).evaluate((t) => getComputedStyle(t.tBodies[0].rows[0]).display === 'block');
  expect(await stacked('#doc-tb-orders')).toBe(true);
  /* on a desktop it is a table, but the one in the narrow side panel is cards */
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => stacked('#doc-tb-orders')).toBe(false);
  expect(await stacked('#table-stacking .doc-tb-side table')).toBe(true);
});

test('tables: a stuck header hides the rows under it, and a virtual list scrolls only as far as it is moved', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await gotoDoc(page, 'tables');
  /* the dark header token is translucent, so the stuck header lays it over
     a solid surface: its ground color is opaque */
  const ground = await page.locator('#table-variants .table-sticky thead th').first().evaluate((th) => {
    const cs = getComputedStyle(th);
    return { image: cs.backgroundImage, color: cs.backgroundColor };
  });
  expect(ground.image).toContain('gradient');
  expect(ground.color).toMatch(/^rgb\(/);
  /* one line under a stuck header: the cell's own line replaces the thead's
     border, and a virtual table's spacer rows draw none */
  const lines = await page.locator('#doc-virtual').evaluate((t) => ({
    thead: getComputedStyle(t.tHead).borderBottomStyle,
    cell: getComputedStyle(t.tHead.rows[0].cells[0], '::after').borderBottomWidth,
    spacers: [...t.tBodies[0].rows].filter((r) => r.getAttribute('aria-hidden') === 'true').map((r) => getComputedStyle(r).borderBottomStyle),
  }));
  expect(lines.thead).toBe('none');
  expect(lines.cell).toBe('1px');
  expect(lines.spacers.length).toBeGreaterThan(0);
  for (const s of lines.spacers) expect(s).toBe('none');
  /* scroll anchoring would answer each spacer resize with a scroll of its
     own, so small steps would snowball; every step must move exactly 40px,
     down and back up */
  const drift = await page.locator('#doc-virtual').evaluate(async (t) => {
    const box = t.closest('.table-container');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const off = [];
    for (const step of [40, -40]) {
      for (let i = 0; i < 60; i++) {
        const before = box.scrollTop;
        box.scrollBy(0, step);
        await frame();
        if (Math.abs(box.scrollTop - before - step) > 1) off.push([step, before, box.scrollTop]);
      }
    }
    /* WebKit has no scroll anchoring, so it has nothing to turn off */
    return { off, anchor: CSS.supports('overflow-anchor', 'none') ? getComputedStyle(t).overflowAnchor : 'none' };
  });
  expect(drift.anchor).toBe('none');
  expect(drift.off).toEqual([]);
});

test('tables: every row of a striped virtual table highlights under the pointer, and a selected one keeps its color', async ({ page }) => {
  await gotoDoc(page, 'tables');
  const table = page.locator('#doc-virtual');
  /* the scrolling box, not the 460,000px table, is what must be in view */
  await page.locator('.table-container:has(> #doc-virtual)').scrollIntoViewIfNeeded();
  const color = (v) => page.evaluate((name) => {
    const probe = document.createElement('div');
    probe.style.background = `var(${name})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return c;
  }, v);
  const hover = await color('--hover-soft');
  const selected = await color('--color-primary-soft');
  /* at the top and in the middle of the list, so rows of both DOM parities
     and both list stripes are covered */
  for (const top of [0, 120000]) {
    await table.evaluate((t, y) => { t.closest('.table-container').scrollTop = y; }, top);
    await page.waitForTimeout(150);
    const rows = table.locator('tbody tr[aria-rowindex]');
    const count = await rows.count();
    let checked = 0;
    for (let i = 0; i < count; i++) {
      const row = rows.nth(i);
      const box = await row.boundingBox();
      const head = await table.locator('thead th').first().boundingBox();
      const frame = await table.evaluate((t) => t.closest('.table-container').getBoundingClientRect().toJSON());
      /* only rows fully in sight, below the stuck header */
      if (!box || box.y < head.y + head.height || box.y + box.height > frame.bottom - 12) continue;
      await page.mouse.move(box.x + 40, box.y + box.height / 2);
      await expect.poll(() => row.evaluate((r) => getComputedStyle(r).backgroundColor), `row ${i} at ${top}`).toBe(hover);
      checked++;
    }
    expect(checked).toBeGreaterThan(3);
  }
  const row = table.locator('tbody tr[aria-rowindex]').nth(4);
  await row.evaluate((r) => r.classList.add('is-selected'));
  const box = await row.boundingBox();
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await expect.poll(() => row.evaluate((r) => getComputedStyle(r).backgroundColor)).toBe(selected);
});

test('tables: alignment and the changed-row bar follow the text direction', async ({ page }) => {
  await gotoDoc(page, 'tables');
  const probe = (dir) => page.evaluate(async (d) => {
    document.getElementById('tb-rtl')?.remove();
    const host = document.querySelector('#table-changed .doc-example-preview');
    host.insertAdjacentHTML('beforeend', `<div id="tb-rtl" dir="${d}"><div class="table-container"><table class="table"><thead><tr><th>Field</th><th class="table-num">Total</th></tr></thead>`
      + '<tbody><tr class="is-changed"><td>Street</td><td class="table-num">$1.00</td></tr></tbody></table></div></div>');
    await new Promise((r) => requestAnimationFrame(r));
    const t = document.querySelector('#tb-rtl table');
    const [name, num] = t.tBodies[0].rows[0].cells;
    const th = t.tHead.rows[0].cells[0];
    /* text sits at the start edge, numbers at the end edge */
    const out = {
      shadow: getComputedStyle(name).boxShadow,
      align: getComputedStyle(th).textAlign,
      numAlign: getComputedStyle(num).textAlign,
    };
    const range = document.createRange();
    range.selectNodeContents(th);
    const text = range.getBoundingClientRect();
    const cell = th.getBoundingClientRect();
    out.textNearStart = d === 'rtl' ? cell.right - text.right < 20 : text.left - cell.left < 20;
    return out;
  }, dir);
  const ltr = await probe('ltr');
  expect(ltr.align).toBe('start');
  expect(ltr.numAlign).toBe('end');
  expect(ltr.textNearStart).toBe(true);
  expect(ltr.shadow).toMatch(/ 3px 0px 0px 0px inset/);
  const rtl = await probe('rtl');
  expect(rtl.textNearStart).toBe(true);
  expect(rtl.shadow).toMatch(/ -3px 0px 0px 0px inset/);
});

test('tables: the orders table pages, a sort returns to page one, and selection feeds the bulk bar', async ({ page }) => {
  await gotoDoc(page, 'tables');
  const orders = page.locator('#doc-tb-orders');
  const visible = () => orders.locator('tbody tr:not(.hidden)');
  await expect(visible()).toHaveCount(5);
  const pages = page.locator('#doc-tb-pages');
  await expect(pages).toHaveAttribute('aria-label', 'Order pages');
  expect(await pages.evaluate((n) => n.tagName)).toBe('NAV');
  await expect(pages.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await pages.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('#doc-tb-page-info')).toHaveText('6–10 of 12');
  await expect(pages.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
  await expect(pages.getByRole('button', { name: 'Page 1' })).not.toHaveAttribute('aria-current', /.*/);
  await pages.getByRole('button', { name: 'Page 3' }).click();
  await expect(visible()).toHaveCount(2);
  await expect(pages.getByRole('button', { name: 'Next' })).toBeDisabled();
  /* the totals sort as amounts, and the sort goes back to the first page */
  await orders.locator('th', { hasText: 'Total' }).locator('.table-sort-btn').click();
  await expect(page.locator('#doc-tb-page-info')).toHaveText('1–5 of 12');
  await expect(visible().first().locator('td').last()).toHaveText('$31.40');
  await orders.locator('th', { hasText: 'Total' }).locator('.table-sort-btn').click();
  await expect(visible().first().locator('td').last()).toHaveText('$1,240.00');

  /* the expand column has a name, and ticks show up in the bulk bar */
  const select = page.locator('#doc-tb-select');
  await expect(select.locator('thead th').last()).toHaveText('Details');
  await select.getByLabel('Select order WZ-2026-0050').check();
  await select.getByLabel('Select order WZ-2026-0048').check();
  await expect(page.locator('#table-advanced .bulk-count')).toHaveText('2 orders selected');
  await select.getByRole('button', { name: 'Details for order WZ-2026-0049' }).click();
  await expect(select.locator('.table-detail-row').nth(2)).toBeVisible();
});

test('tables: the script reference shows the matrix handle and event on a matrix only', async ({ page }) => {
  await gotoDoc(page, 'tables');
  const code = await page.locator('#tables-js-table pre').textContent();
  expect(code).toContain("const matrix = document.querySelector('table[data-matrix]');");
  expect(code).toContain('matrix.wzMatrix.changes();');
  expect(code).toContain("matrix.addEventListener('webzicon:matrix-change'");
  expect(code).not.toContain('el.wzMatrix');
  expect(code).toContain("el.addEventListener('webzicon:sort-change'");
});

/* ---------- Timeline ---------- */

test('timeline: markers center on the title and the rail runs from marker to marker', async ({ page }) => {
  await gotoDoc(page, 'timeline');
  const items = await page.locator('#tl-states .timeline-item').evaluateAll((lis) => lis.map((li, i) => {
    const m = li.querySelector('.timeline-marker').getBoundingClientRect();
    const t = li.querySelector('.timeline-title');
    const tr = t.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(t).lineHeight);
    const rail = getComputedStyle(li, '::before');
    const r = li.getBoundingClientRect();
    const next = lis[i + 1]?.querySelector('.timeline-marker').getBoundingClientRect();
    return {
      offset: (m.top + m.height / 2) - (tr.top + lh / 2),
      railTop: r.top + parseFloat(rail.top) - m.bottom,
      railEnd: next ? (r.bottom - parseFloat(rail.bottom)) - next.top : null,
      railShown: rail.display !== 'none',
    };
  }));
  expect(items.length).toBe(5);
  items.forEach((it, i) => {
    expect(Math.abs(it.offset), `marker ${i} is off the title's first line`).toBeLessThanOrEqual(0.5);
    if (i < items.length - 1) {
      expect(Math.abs(it.railTop), `rail ${i} starts away from its marker`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(it.railEnd), `rail ${i} stops short of the next marker`).toBeLessThanOrEqual(0.5);
    } else {
      expect(it.railShown).toBe(false);
    }
  });
});

test('timeline: each state has its own shape, and the current marker is solid in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await gotoDoc(page, 'timeline');
  const marks = await page.evaluate(() => {
    const read = (cls) => {
      const el = document.querySelector(`.timeline-marker${cls}`);
      const after = getComputedStyle(el, '::after');
      const cs = getComputedStyle(el);
      return { content: after.content, mask: after.maskImage, image: cs.backgroundImage, color: cs.backgroundColor };
    };
    const plain = document.querySelector('.timeline-marker:not([class*="timeline-marker-"])');
    return {
      plain: getComputedStyle(plain, '::after').content,
      success: read('.timeline-marker-success'),
      danger: read('.timeline-marker-danger'),
      warning: read('.timeline-marker-warning'),
      current: read('.timeline-marker-current'),
    };
  });
  /* a plain marker draws nothing inside */
  expect(marks.plain).toBe('none');
  /* check, cross and exclamation mark: three different glyphs */
  const glyphs = [marks.success.mask, marks.danger.mask, marks.warning.mask];
  for (const g of glyphs) expect(g).toContain('svg');
  expect(new Set(glyphs).size).toBe(3);
  /* the current marker's dot, over a fill laid on an opaque surface so the
     rail never shows through it */
  expect(marks.current.content).toBe('""');
  expect(marks.current.mask).toBe('none');
  expect(marks.current.image).toContain('gradient');
  expect(marks.current.color).toMatch(/^rgb\(/);
});

test('timeline: the rail and markers move to the right edge in a right-to-left page', async ({ page }) => {
  await gotoDoc(page, 'timeline');
  const sides = await page.evaluate(() => {
    const host = document.createElement('div');
    host.style.inlineSize = '30rem';
    const ol = document.createElement('ol');
    ol.className = 'timeline';
    for (const [state, title] of [[' timeline-marker-success', 'Order placed'], ['', 'Note added']]) {
      const li = document.createElement('li');
      li.className = 'timeline-item';
      const marker = document.createElement('span');
      marker.className = 'timeline-marker' + state;
      const t = document.createElement('div');
      t.className = 'timeline-title';
      t.textContent = title;
      li.append(marker, t);
      ol.append(li);
    }
    host.append(ol);
    document.querySelector('.doc-content').append(host);
    const measure = () => {
      const rtl = host.dir === 'rtl';
      const li = ol.firstElementChild;
      const r = li.getBoundingClientRect();
      const m = li.querySelector('.timeline-marker').getBoundingClientRect();
      const t = li.querySelector('.timeline-title').getBoundingClientRect();
      return {
        markerAtStart: Math.round(rtl ? r.right - m.right : m.left - r.left),
        textAfterMarker: rtl ? t.right <= m.left : t.left >= m.right,
      };
    };
    const ltr = measure();
    host.dir = 'rtl';
    const rtl = measure();
    host.remove();
    return { ltr, rtl };
  });
  for (const s of [sides.ltr, sides.rtl]) {
    expect(s.markerAtStart).toBe(0);
    expect(s.textAfterMarker).toBe(true);
  }
});

test('timeline: detail keeps a reading width and dates are machine-readable', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1200 });
  await gotoDoc(page, 'timeline');
  const body = await page.locator('#tl-body .timeline-body').first().evaluate((b) => ({ max: parseFloat(getComputedStyle(b).maxInlineSize), room: b.parentElement.getBoundingClientRect().width, w: b.getBoundingClientRect().width }));
  /* at 2560 the entry has more room than the measure, and the detail stops at it */
  expect(body.room).toBeGreaterThan(body.max);
  expect(body.w).toBeLessThanOrEqual(body.max + 0.5);
  /* every meta line on the page carries a <time datetime> */
  const missing = await page.locator('.doc-example-preview .timeline-item').evaluateAll((lis) => lis.filter((li) => !li.querySelector('time[datetime]')).length);
  expect(missing).toBe(0);
});

/* builds a timeline from DOM nodes in a host of the given width (direction
   optional) inside an example preview, where the docs' own list styles
   don't reach, as in any real example */
const timelineProbe = (page, { cls = '', width = '30rem', dir = 'ltr', markers = ['', ''], time = false }) => page.evaluate(({ cls, width, dir, markers, time }) => {
  const host = document.createElement('div');
  host.id = 'tl-probe';
  host.dir = dir;
  host.style.inlineSize = width;
  const ol = document.createElement('ol');
  ol.className = `timeline ${cls}`.trim();
  markers.forEach((inner, i) => {
    const li = document.createElement('li');
    li.className = 'timeline-item';
    if (time) {
      const t = document.createElement('time');
      t.className = 'timeline-time';
      t.dateTime = '2026-11-29';
      t.textContent = `${9 + i}:00 AM`;
      li.append(t);
    }
    const m = document.createElement('span');
    m.className = 'timeline-marker timeline-marker-success';
    if (inner === 'img') {
      const img = document.createElement('img');
      img.alt = '';
      img.src = '/images/people/kim-lee.webp';
      m.append(img);
    } else if (inner) {
      const s = document.createElement('span');
      s.textContent = inner;
      m.append(s);
    }
    const title = document.createElement('div');
    title.className = 'timeline-title';
    title.textContent = `Entry ${i + 1}`;
    const meta = document.createElement('div');
    meta.className = 'timeline-meta';
    meta.textContent = 'Thomas Brennan';
    li.append(m, title, meta);
    ol.append(li);
  });
  host.append(ol);
  host.style.flex = 'none';
  document.querySelector('#tl-alternate .doc-example-preview').append(host);
}, { cls, width, dir, markers, time });

/* marker, title, time and rail positions of each entry in the probe */
const timelineGeometry = (page) => page.evaluate(() => {
  const lis = [...document.querySelectorAll('#tl-probe .timeline-item')];
  return lis.map((li, i) => {
    const r = li.getBoundingClientRect();
    const mk = li.querySelector('.timeline-marker');
    const m = mk.getBoundingClientRect();
    const t = li.querySelector('.timeline-title');
    const tr = t.getBoundingClientRect();
    const time = li.querySelector('.timeline-time')?.getBoundingClientRect() ?? null;
    const lh = parseFloat(getComputedStyle(t).lineHeight);
    const rail = getComputedStyle(li, '::before');
    const next = lis[i + 1]?.querySelector('.timeline-marker').getBoundingClientRect();
    return {
      li: { left: r.left, right: r.right, top: r.top },
      marker: { left: m.left, right: m.right, top: m.top, width: m.width, cx: m.left + m.width / 2 },
      title: { left: tr.left, right: tr.right, top: tr.top, bottom: tr.bottom },
      time: time && { left: time.left, right: time.right, top: time.top },
      offset: (m.top + m.height / 2) - (tr.top + lh / 2),
      railTop: r.top + parseFloat(rail.top) - m.bottom,
      railEnd: next ? (r.bottom - parseFloat(rail.bottom)) - next.top : null,
      glyph: getComputedStyle(mk, '::after').content,
    };
  });
});

test('timeline: every size keeps markers on the title and the rail joined, and a marker can hold a photo or initials', async ({ page }) => {
  await gotoDoc(page, 'timeline');
  for (const [cls, size] of [['timeline-sm', 12], ['', 16], ['timeline-lg', 32]]) {
    await timelineProbe(page, { cls, markers: cls === 'timeline-lg' ? ['img', 'TB', ''] : ['', '', ''] });
    const g = await timelineGeometry(page);
    g.forEach((it, i) => {
      expect(Math.round(it.marker.width), `${cls || 'default'} marker size`).toBe(size);
      expect(Math.abs(it.offset), `${cls || 'default'} marker ${i} is off the title`).toBeLessThanOrEqual(0.5);
      expect(it.marker.top, `${cls || 'default'} marker ${i} pokes above its entry`).toBeGreaterThanOrEqual(it.li.top - 0.5);
      if (i < g.length - 1) {
        expect(Math.abs(it.railTop)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(it.railEnd)).toBeLessThanOrEqual(0.5);
      }
    });
    if (cls === 'timeline-lg') {
      /* a photo or initials replace the check; an empty marker keeps it */
      expect(g.map((it) => it.glyph)).toEqual(['none', 'none', '""']);
      const img = await page.locator('#tl-probe .timeline-marker img').evaluate((im) => {
        const m = im.parentElement.getBoundingClientRect(), r = im.getBoundingClientRect();
        return { w: Math.round(r.width), inner: Math.round(m.width - 4), radius: getComputedStyle(im).borderRadius };
      });
      expect(img.w).toBe(img.inner);
      expect(img.radius).not.toBe('0px');
    }
    await page.evaluate(() => document.getElementById('tl-probe').remove());
  }
});

test('timeline: a dated list puts the time before the marker with room, and under the title without', async ({ page }) => {
  await gotoDoc(page, 'timeline');
  for (const dir of ['ltr', 'rtl']) {
    await timelineProbe(page, { cls: 'timeline-dated', width: '40rem', dir, time: true });
    for (const it of await timelineGeometry(page)) {
      if (dir === 'ltr') {
        expect(it.time.right).toBeLessThanOrEqual(it.marker.left);
        expect(it.title.left).toBeGreaterThanOrEqual(it.marker.right);
      } else {
        expect(it.time.left).toBeGreaterThanOrEqual(it.marker.right);
        expect(it.title.right).toBeLessThanOrEqual(it.marker.left);
      }
      /* the time and the title share a line */
      expect(Math.abs(it.time.top - it.title.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(it.offset)).toBeLessThanOrEqual(0.5);
    }
    await page.evaluate(() => document.getElementById('tl-probe').remove());
  }
  /* with less than 28rem of room the time follows the title, and the marker
     returns to the start */
  await timelineProbe(page, { cls: 'timeline-dated', width: '20rem', time: true });
  for (const it of await timelineGeometry(page)) {
    expect(it.time.top).toBeGreaterThanOrEqual(it.title.bottom - 0.5);
    expect(Math.round(it.marker.left - it.li.left)).toBe(0);
    expect(Math.abs(it.offset)).toBeLessThanOrEqual(0.5);
  }
});

test('timeline: alternating entries take turns about a center rail, and fall back to one side without room', async ({ page }) => {
  await gotoDoc(page, 'timeline');
  for (const dir of ['ltr', 'rtl']) {
    await timelineProbe(page, { cls: 'timeline-alternate', width: '48rem', dir, markers: ['', '', '', ''] });
    const center = await page.locator('#tl-probe .timeline').evaluate((ol) => { const r = ol.getBoundingClientRect(); return r.left + r.width / 2; });
    const g = await timelineGeometry(page);
    g.forEach((it, i) => {
      expect(Math.abs(it.marker.cx - center), `marker ${i} is off the center rail`).toBeLessThanOrEqual(0.5);
      /* in source order: the first entry is on the start side */
      const startSide = i % 2 === 0;
      const textBeforeMarker = dir === 'ltr' ? it.title.right <= it.marker.left : it.title.left >= it.marker.right;
      expect(textBeforeMarker, `entry ${i} (${dir}) is on the wrong side`).toBe(startSide);
      if (i < g.length - 1) {
        expect(Math.abs(it.railTop)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(it.railEnd)).toBeLessThanOrEqual(0.5);
      }
    });
    await page.evaluate(() => document.getElementById('tl-probe').remove());
  }
  await timelineProbe(page, { cls: 'timeline-alternate', width: '30rem', markers: ['', '', ''] });
  for (const it of await timelineGeometry(page)) {
    expect(Math.round(it.marker.left - it.li.left)).toBe(0);
    expect(it.title.left).toBeGreaterThanOrEqual(it.marker.right);
  }
});

test('timeline: a pulse plays three times inside five seconds, and not at all with reduced motion', async ({ page }) => {
  const read = () => page.locator('#tl-states .timeline-marker-pulse').evaluate((m) => {
    const cs = getComputedStyle(m, '::before');
    return { name: cs.animationName, count: cs.animationIterationCount, duration: parseFloat(cs.animationDuration), opacity: cs.opacity };
  });
  await gotoDoc(page, 'timeline');
  const full = await read();
  expect(full.name).toBe('timeline-pulse');
  expect(full.count).toBe('3');
  expect(full.duration * 3).toBeLessThanOrEqual(5);
  /* once it has played it rests invisible, so no ring is left behind */
  await page.locator('#tl-states .timeline-marker-pulse').evaluate((m) => Promise.all(m.getAnimations({ subtree: true }).map((a) => a.finished)));
  expect((await read()).opacity).toBe('0');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoDoc(page, 'timeline');
  const reduced = await read();
  expect(reduced.duration * Number(reduced.count)).toBeLessThan(0.01);
});

/* ---------- Media frame ---------- */

test('media frame: an image keeps its size or shrinks to fit, centered, and a document fills the frame', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'media-frame');
  await page.locator('.media-frame img').first().evaluate((im) => im.decode());
  const shots = await page.locator('.media-frame').evaluateAll((frames) => frames.map((f) => {
    const cs = getComputedStyle(f);
    const box = f.getBoundingClientRect();
    const inner = { left: box.left + f.clientLeft, top: box.top + f.clientTop, w: f.clientWidth, h: f.clientHeight };
    const child = f.firstElementChild;
    const c = child.getBoundingClientRect();
    return {
      tag: child.tagName.toLowerCase(),
      cover: f.classList.contains('media-frame-cover'),
      height: box.height,
      wanted: parseFloat(getComputedStyle(f).getPropertyValue('--media-frame-height')) * parseFloat(getComputedStyle(document.documentElement).fontSize),
      inner,
      child: { w: c.width, h: c.height, cx: c.left + c.width / 2 - (inner.left + inner.w / 2), cy: c.top + c.height / 2 - (inner.top + inner.h / 2) },
      natural: child.naturalWidth ? { w: child.naturalWidth, h: child.naturalHeight } : null,
      clips: cs.overflow === 'hidden' && cs.borderTopLeftRadius !== '0px',
      inCard: f.parentElement.classList.contains('card'),
    };
  }));
  for (const s of shots) {
    /* the frame is the height it was given */
    expect(Math.abs(s.height - s.wanted), `a ${s.tag} frame's height`).toBeLessThanOrEqual(1);
    /* a spinner or an empty state stands in for the media; tested below */
    if (s.tag === 'span' || s.tag === 'div') continue;
    if (s.tag === 'iframe') {
      expect(Math.round(s.child.w)).toBe(Math.round(s.inner.w));
      expect(Math.round(s.child.h)).toBe(Math.round(s.inner.h));
    } else if (s.cover) {
      expect(Math.round(s.child.w)).toBe(Math.round(s.inner.w));
      expect(Math.round(s.child.h)).toBe(Math.round(s.inner.h));
    } else {
      /* never enlarged, never past the frame, the shape kept, centered */
      expect(s.child.w).toBeLessThanOrEqual(s.natural.w + 0.5);
      expect(s.child.w).toBeLessThanOrEqual(s.inner.w + 0.5);
      expect(s.child.h).toBeLessThanOrEqual(s.inner.h + 0.5);
      expect(Math.abs(s.child.w / s.child.h - s.natural.w / s.natural.h)).toBeLessThan(0.01);
      expect(Math.abs(s.child.cx)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(s.child.cy)).toBeLessThanOrEqual(0.5);
      /* the small photo fits, so it shows at exactly its own size */
      if (s.natural.w < s.inner.w && s.natural.h < s.inner.h) expect(Math.round(s.child.w)).toBe(s.natural.w);
    }
    /* a frame on its own clips to rounded corners; one between a card's
       header and footer runs square to the card's edges */
    if (s.inCard) expect(s.clips).toBe(false);
    else expect(s.clips).toBe(true);
  }
  /* the wide image had to shrink */
  expect(shots.some((s) => s.natural && !s.cover && s.child.w < s.natural.w - 1)).toBe(true);
});

test('media frame: placed first or last in a card it takes the card\'s corners, and a cover crop follows its position', async ({ page }) => {
  await gotoDoc(page, 'media-frame');
  const corners = await page.evaluate(() => {
    const card = document.createElement('div');
    card.className = 'card';
    card.style.inlineSize = '20rem';
    const frame = document.createElement('div');
    frame.className = 'media-frame';
    card.append(frame);
    document.querySelector('#mf-cover .doc-example-preview').append(card);
    const cs = getComputedStyle(frame);
    const out = { start: cs.borderStartStartRadius, end: cs.borderEndEndRadius, border: cs.borderTopWidth, card: getComputedStyle(card).borderTopLeftRadius };
    card.remove();
    return out;
  });
  expect(corners.border).toBe('0px');
  expect(corners.start).not.toBe('0px');
  expect(corners.end).not.toBe('0px');
  expect(parseFloat(corners.start)).toBeLessThan(parseFloat(corners.card));
  const position = await page.locator('.media-frame-cover img').evaluate((im) => getComputedStyle(im).objectPosition);
  expect(position).toBe('30% 35%');
});

/* ---------- Inputs and field colors ---------- */

test('inputs: a field\'s help and error lines in the docs look as the library draws them, not as docs paragraphs', async ({ page }) => {
  await gotoDoc(page, 'inputs');
  const r = await page.evaluate(() => {
    const cs = (sel) => getComputedStyle(document.querySelector(sel));
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const probe = document.createElement('span');
    probe.style.color = 'var(--status-danger-text)';
    document.body.appendChild(probe);
    const danger = getComputedStyle(probe).color;
    probe.remove();
    return {
      help: parseFloat(cs('#doc-in-email-help').fontSize) / rem,
      helpGap: cs('#doc-in-email-help').marginTop,
      error: cs('#doc-in-error-msg').color,
      danger,
      errorSize: parseFloat(cs('#doc-in-error-msg').fontSize) / rem,
    };
  });
  expect(r.help).toBeCloseTo(0.75, 2);
  expect(r.errorSize).toBeCloseTo(0.75, 2);
  expect(r.error).toBe(r.danger);
  expect(parseFloat(r.helpGap)).toBeLessThan(8);
});

test('inputs: editable, read-only and disabled fields each look different, and disabled is darker than editable in light', async ({ page }) => {
  await gotoDoc(page, 'inputs');
  const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const r = await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      const cs = (id) => getComputedStyle(document.getElementById(id));
      return {
        edit: cs('doc-in-normal').backgroundColor,
        ro: cs('doc-in-readonly').backgroundColor,
        roText: cs('doc-in-readonly').color,
        text: cs('doc-in-normal').color,
        dis: cs('doc-in-disabled').backgroundColor,
        disOpacity: cs('doc-in-disabled').opacity,
      };
    }, theme);
    expect(new Set([r.edit, r.ro, r.dis]).size, `${theme}: three different fills`).toBe(3);
    expect(r.roText, `${theme}: read-only text at full strength`).toBe(r.text);
    expect(r.disOpacity, `${theme}: disabled drawn at full opacity`).toBe('1');
    if (theme === 'light') {
      expect(lum(r.edit), 'light: editable is white').toBeCloseTo(1, 3);
      expect(lum(r.dis)).toBeLessThan(lum(r.ro));
      expect(lum(r.ro)).toBeLessThan(lum(r.edit));
    }
  }
});

test('inputs: aria-invalid alone draws the error border, and the search icon follows the text direction', async ({ page }) => {
  await gotoDoc(page, 'inputs');
  const r = await page.evaluate(() => {
    const field = document.getElementById('doc-in-error');
    const normal = document.getElementById('doc-in-normal');
    const box = document.querySelector('#inputs-search .form-search');
    box.dir = 'rtl';
    const icon = box.querySelector('.search-icon').getBoundingClientRect();
    const input = box.querySelector('input');
    const out = {
      hasClass: field.classList.contains('is-error'),
      border: getComputedStyle(field).borderTopColor,
      normalBorder: getComputedStyle(normal).borderTopColor,
      iconRight: Math.round(input.getBoundingClientRect().right - icon.right),
      padRight: getComputedStyle(input).paddingRight,
      padLeft: getComputedStyle(input).paddingLeft,
    };
    box.dir = '';
    return out;
  });
  expect(r.hasClass).toBe(false);
  expect(r.border).not.toBe(r.normalBorder);
  expect(r.iconRight).toBeLessThanOrEqual(1);
  expect(parseFloat(r.padRight)).toBeGreaterThan(parseFloat(r.padLeft));
});

test('inputs: every example field with help text points at it, and a required field says so to a screen reader', async ({ page }) => {
  await gotoDoc(page, 'inputs');
  const r = await page.evaluate(() => [...document.querySelectorAll('#form-inputs .doc-example-preview .form-group')].map((g) => {
    const input = g.querySelector('input');
    const help = g.querySelector('.form-help, .form-error');
    const mark = g.querySelector('.required');
    return {
      id: input.id,
      linked: !help || (input.getAttribute('aria-describedby') || '').split(' ').includes(help.id),
      required: !mark || (input.required && mark.getAttribute('aria-hidden') === 'true'),
    };
  }));
  expect(r.length).toBeGreaterThan(5);
  for (const f of r) {
    expect(f.linked, `${f.id} help is linked`).toBe(true);
    expect(f.required, `${f.id} required is announced, the star hidden`).toBe(true);
  }
});

test('inputs: the search example filters the orders under it and says how many match', async ({ page }) => {
  await gotoDoc(page, 'inputs');
  const search = page.locator('#doc-in-search');
  await search.fill('walnut');
  await expect(page.locator('#doc-in-found')).toHaveText('2 of 5 orders');
  await expect(page.locator('#doc-in-orders > li:visible')).toHaveCount(2);
  await search.fill('brass kate');
  await expect(page.locator('#doc-in-orders > li:visible')).toHaveText([/WZ-2026-0055/]);
  await search.fill('zzz');
  await expect(page.locator('#doc-in-found')).toHaveText('No orders match "zzz"');
  await search.fill('');
  await expect(page.locator('#doc-in-orders > li:visible')).toHaveCount(5);
  /* the count sits under the field like help text */
  const gap = await page.evaluate(() => document.getElementById('doc-in-found').getBoundingClientRect().top - document.querySelector('#inputs-search .form-search').getBoundingClientRect().bottom);
  expect(gap).toBeLessThan(12);
});

test('inputs: each recipe draws a field you can tell apart from the others, in light and in dark', async ({ page }) => {
  await gotoDoc(page, 'inputs');
  for (const theme of ['light', 'dark']) {
    const looks = await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      return [...document.querySelectorAll('#inputs-recipes .doc-recipe-grid input')].map((f) => {
        const cs = getComputedStyle(f);
        return [cs.backgroundColor, cs.borderTopColor, cs.borderTopWidth, cs.borderTopLeftRadius, cs.boxShadow].join(' | ');
      });
    }, theme);
    expect(looks).toHaveLength(4);
    expect(new Set(looks).size, `${theme}: four different looks`).toBe(4);
  }
  /* the demo grid never runs past its preview */
  const over = await page.evaluate(() => { const g = document.querySelector('#inputs-recipes .doc-recipe-grid'); return g.scrollWidth - g.parentElement.clientWidth; });
  expect(over).toBeLessThanOrEqual(0);
});

/* ---------- Select ---------- */

test('select: every .form-select draws the themed list unless it opts out, and list boxes stay native', async ({ page, browserName }) => {
  await gotoDoc(page, 'select');
  const r = await page.evaluate(() => {
    const probe = (attrs, cls) => {
      const s = document.createElement('select');
      s.className = cls;
      for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
      s.append(new Option('One'), new Option('Two'));
      document.body.appendChild(s);
      const a = getComputedStyle(s).appearance;
      s.remove();
      return a;
    };
    return {
      supported: CSS.supports('appearance', 'base-select'),
      plain: probe({}, 'form-select'),
      oldClass: probe({}, 'form-select form-select-rich'),
      native: probe({}, 'form-select form-select-native'),
      multiple: probe({ multiple: '' }, 'form-select'),
      size: probe({ size: '4' }, 'form-select'),
      examples: [...document.querySelectorAll('#form-select .doc-example-preview select.form-select')].map((s) => ({ id: s.id, native: s.classList.contains('form-select-native'), appearance: getComputedStyle(s).appearance })),
    };
  });
  if (r.supported) {
    expect(r.plain).toBe('base-select');
    expect(r.oldClass).toBe('base-select');
    expect(r.native).not.toBe('base-select');
    expect(r.multiple).not.toBe('base-select');
    expect(r.size).not.toBe('base-select');
  }
  /* only the comparison and the height demo keep the operating system's list */
  const native = r.examples.filter((e) => e.native);
  expect(native).toHaveLength(2);
  for (const e of r.examples.filter((x) => !x.native)) {
    if (r.supported) expect(e.appearance, e.id).toBe('base-select');
  }
  expect(browserName).toBeTruthy();
});

test('select: a disabled select takes the disabled field colors and dims its chevron, and a required one says so', async ({ page }) => {
  await gotoDoc(page, 'select');
  const r = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.cssText = 'color: var(--text-disabled); background-color: var(--surface-field-disabled)';
    document.body.appendChild(probe);
    const want = { text: getComputedStyle(probe).color, bg: getComputedStyle(probe).backgroundColor };
    probe.remove();
    const d = document.getElementById('doc-sel-disabled');
    const cs = getComputedStyle(d);
    const supported = CSS.supports('appearance', 'base-select');
    return {
      want, text: cs.color, bg: cs.backgroundColor,
      icon: supported ? getComputedStyle(d, '::picker-icon').backgroundColor : null,
      groups: [...document.querySelectorAll('#form-select .doc-example-preview .form-group')].map((g) => {
        const sel = g.querySelector('select');
        const help = g.querySelector('.form-help, .form-error');
        const mark = g.querySelector('.required');
        return {
          id: sel.id,
          linked: !help || (sel.getAttribute('aria-describedby') || '').split(' ').includes(help.id),
          required: !mark || (sel.required && mark.getAttribute('aria-hidden') === 'true'),
        };
      }),
    };
  });
  expect(r.text).toBe(r.want.text);
  expect(r.bg).toBe(r.want.bg);
  if (r.icon) expect(r.icon).toBe(r.want.text);
  for (const g of r.groups) {
    expect(g.linked, `${g.id} help is linked`).toBe(true);
    expect(g.required, `${g.id} required is announced`).toBe(true);
  }
});

test('select: the themed list keeps the same gap from the field whether it opens below or above', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoDoc(page, 'select');
  const supported = await page.evaluate(() => CSS.supports('appearance', 'base-select'));
  test.skip(!supported, 'the themed list needs appearance: base-select');
  const gaps = [];
  for (const where of ['below', 'above']) {
    /* the docs scroll inside the app shell, not the window: centered, the
       list has room below; at the bottom edge it has to flip above */
    await page.locator('#doc-sel-role').evaluate((s, w) => {
      s.style.scrollMarginBlock = w === 'below' ? '150px 0' : '0 40px';
      s.scrollIntoView({ block: w === 'below' ? 'start' : 'end' });
      s.style.scrollMarginBlock = '';
    }, where);
    await page.locator('#doc-sel-role').click();
    await page.waitForTimeout(250);
    gaps.push(await page.evaluate(() => {
      const s = document.getElementById('doc-sel-role');
      const r = s.getBoundingClientRect();
      const first = s.options[0].getBoundingClientRect();
      const last = s.options[s.options.length - 1].getBoundingClientRect();
      /* the list's own edge: its options plus 4px of padding and a 1px border */
      return first.top > r.bottom ? { side: 'below', gap: Math.round(first.top - 5 - r.bottom) } : { side: 'above', gap: Math.round(r.top - (last.bottom + 5)) };
    }));
    await page.keyboard.press('Escape');
  }
  expect(gaps.map((g) => g.side)).toEqual(['below', 'above']);
  expect(gaps[0].gap).toBe(gaps[1].gap);
  expect(gaps[0].gap).toBeGreaterThan(0);
});

test('select: the themed list opens below whenever it fits there, flips only when it does not, and scrolls when it fits nowhere', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'select');
  test.skip(!(await page.evaluate(() => CSS.supports('appearance', 'base-select'))), 'the themed list needs appearance: base-select');
  const sel = page.locator('#doc-sel-rich');
  const openWithRoom = async (room) => {
    await sel.evaluate((s, r) => { s.style.scrollMarginBlockEnd = r + 'px'; s.scrollIntoView({ block: 'end' }); s.style.scrollMarginBlockEnd = ''; }, room);
    await sel.click();
    await page.waitForTimeout(250);
    const r = await sel.evaluate((s) => {
      const b = s.getBoundingClientRect();
      const first = s.options[0].getBoundingClientRect();
      return { side: first.top > b.bottom ? 'below' : 'above', room: innerHeight - b.bottom };
    });
    await page.keyboard.press('Escape');
    return r;
  };
  /* the list is about 230px tall: with more room than that below it opens
     below, even when there is more room above (the browser's own default
     would pick the larger side) */
  for (const room of [400, 260]) expect((await openWithRoom(room)).side, `${room}px below`).toBe('below');
  expect((await openWithRoom(150)).side, '150px below').toBe('above');
  /* a list too long for either side opens below and stays on screen */
  await page.setViewportSize({ width: 900, height: 360 });
  await sel.evaluate((s) => { for (let i = 1; i <= 16; i++) s.append(new Option('Warehouse ' + i)); s.style.scrollMarginBlockStart = '150px'; s.scrollIntoView({ block: 'start' }); s.style.scrollMarginBlockStart = ''; });
  await sel.click();
  await page.waitForTimeout(250);
  const long = await sel.evaluate((s) => {
    const b = s.getBoundingClientRect();
    return { below: s.options[0].getBoundingClientRect().top > b.bottom, pickerFits: getComputedStyle(s, '::picker(select)').maxBlockSize };
  });
  expect(long.below).toBe(true);
  await page.keyboard.press('Escape');
});

test('select: a select in a row keeps one width whatever is picked', async ({ page }) => {
  await gotoDoc(page, 'select');
  const widths = await page.locator('#doc-sel-month').evaluate((s) => [...s.options].map((o, i) => { s.selectedIndex = i; return Math.round(s.getBoundingClientRect().width); }));
  expect(new Set(widths).size).toBe(1);
});

/* ---------- Size labels ---------- */

test('size demos label every size with its class, and the labels stay out of the HTML to copy', async ({ page }) => {
  const demos = { buttons: ['btn-sizes', 4], inputs: ['inputs-sizes', 3], select: ['select-scale', 3], sizing: ['sz-alignment', 3], modals: ['md-sizes', 4], drawer: ['dw-side', 2], rating: ['rating-size', 2], badges: ['badge-sizes', 3], avatar: ['av-sizes', 3], timeline: ['tl-sizes', 1], textarea: ['textarea-scale', 3], 'checkbox-radio': ['cr-sizes', 3], switch: ['switch-sizes', 3], 'input-group': ['ig-sizes', 3] };
  for (const [slug, [id, count]] of Object.entries(demos)) {
    await gotoDoc(page, slug);
    const r = await page.evaluate((sel) => {
      const ex = document.querySelector(`#${sel} .doc-example`);
      const html = [...ex.querySelectorAll('pre[data-panel="html"]')].map((p) => p.textContent).join('');
      return { tags: ex.querySelectorAll('.doc-example-preview .doc-size-tag').length, leaked: /doc-size/.test(html), hasSample: html.length > 0 };
    }, id);
    expect(r.tags, `${slug} #${id}`).toBeGreaterThanOrEqual(count);
    expect(r.hasSample, `${slug} has an HTML panel`).toBe(true);
    expect(r.leaked, `${slug} HTML panel`).toBe(false);
  }
  /* tags under a row of buttons share one line */
  await gotoDoc(page, 'buttons');
  const tops = await page.locator('#btn-sizes .doc-size-tag').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
  expect(tops).toBe(1);
});

/* ---------- Forms: Textarea, Checkbox & Radio, Switch, Input Group ---------- */

const ratioOf = (a, b) => {
  const lum = (c) => { const [r, g, bl] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('textarea: an autosize box grows with its text up to its maximum, and every example links its help', async ({ page }) => {
  await gotoDoc(page, 'textarea');
  const supported = await page.evaluate(() => CSS.supports('field-sizing', 'content'));
  const box = page.locator('#doc-ta-grow');
  const h0 = await box.evaluate((t) => t.getBoundingClientRect().height);
  await box.fill('Line one\nLine two\nLine three\nLine four\nLine five\nLine six');
  const h1 = await box.evaluate((t) => t.getBoundingClientRect().height);
  await box.fill(Array.from({ length: 30 }, (_, i) => 'Line ' + i).join('\n'));
  const h2 = await box.evaluate((t) => ({ h: t.getBoundingClientRect().height, scrolls: t.scrollHeight > t.clientHeight }));
  if (supported) {
    expect(h1).toBeGreaterThan(h0);
    expect(h2.h).toBeGreaterThan(h1);
    expect(h2.scrolls).toBe(true);
  } else {
    expect(h1).toBe(h0);
  }
  const groups = await page.evaluate(() => [...document.querySelectorAll('#form-textarea .doc-example-preview .form-group')].map((g) => {
    const f = g.querySelector('textarea');
    const help = g.querySelector('.form-help, .form-error');
    const mark = g.querySelector('.required');
    return { id: f.id, linked: !help || (f.getAttribute('aria-describedby') || '').includes(help.id), required: !mark || (f.required && mark.getAttribute('aria-hidden') === 'true') };
  }));
  for (const g of groups) { expect(g.linked, g.id).toBe(true); expect(g.required, g.id).toBe(true); }
});

test('checkbox and radio: drawn at 20px by default (16 small, 24 large), and a checked box keeps 3:1 in every theme', async ({ page }) => {
  await gotoDoc(page, 'checkbox-radio');
  const sizes = await page.evaluate(() => ['form-checkbox form-checkbox-sm', 'form-checkbox', 'form-checkbox form-checkbox-lg', 'form-radio form-radio-sm', 'form-radio', 'form-radio form-radio-lg'].map((cls) => {
    const i = document.createElement('input');
    i.type = cls.includes('radio') ? 'radio' : 'checkbox';
    i.className = cls;
    document.body.appendChild(i);
    const r = { w: Math.round(i.getBoundingClientRect().width), appearance: getComputedStyle(i).appearance };
    i.remove();
    return r;
  }));
  expect(sizes.map((x) => x.w)).toEqual([16, 20, 24, 16, 20, 24]);
  for (const x of sizes) expect(x.appearance).toBe('none');
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const r = await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      /* the box fades its colors over --transition-fast; read the end */
      document.querySelectorAll('#cr-checkbox .form-checkbox').forEach((b) => { b.style.transition = 'none'; });
      const box = document.querySelector('#cr-checkbox .form-checkbox:checked');
      const open = document.querySelector('#cr-checkbox .form-checkbox:not(:checked)');
      let ground = 'rgb(255, 255, 255)';
      for (let e = box.parentElement; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) { ground = c; break; } }
      return { edge: getComputedStyle(box).borderTopColor, openEdge: getComputedStyle(open).borderTopColor, ground };
    }, theme);
    expect(ratioOf(r.edge, r.ground), `${theme} checked edge`).toBeGreaterThanOrEqual(3);
    expect(ratioOf(r.openEdge, r.ground), `${theme} unchecked edge`).toBeGreaterThanOrEqual(3);
  }
});

test('checkbox: select all reflects its items with the partly-checked dash, a failed box is ringed red, a disabled option dims and the legend asterisk is red', async ({ page, browserName }) => {
  await gotoDoc(page, 'checkbox-radio');
  const all = page.locator('#doc-cr-all');
  await expect(all).toHaveJSProperty('indeterminate', true);
  await all.click();
  await expect(all).toBeChecked();
  await expect(page.locator('#doc-cr-items .form-checkbox:checked')).toHaveCount(4);
  await page.locator('#doc-cr-items .form-checkbox').nth(1).click();
  await expect(all).toHaveJSProperty('indeterminate', true);
  await all.click();
  await all.click();
  await expect(page.locator('#doc-cr-items .form-checkbox:checked')).toHaveCount(0);
  await expect(all).toHaveJSProperty('indeterminate', false);
  const r = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--status-danger-accent)';
    document.body.appendChild(probe);
    const danger = getComputedStyle(probe).color;
    probe.style.color = 'var(--text-disabled)';
    const disabled = getComputedStyle(probe).color;
    probe.remove();
    const invalid = document.querySelector('#cr-grouping .form-checkbox[aria-invalid="true"]');
    const dis = document.querySelector('#cr-grouping .form-checkbox:disabled').closest('.form-checkbox-label');
    const star = document.querySelector('#cr-grouping .form-legend .required');
    return { danger, disabled, invalidEdge: getComputedStyle(invalid).borderTopColor, ring: getComputedStyle(invalid).boxShadow, disText: getComputedStyle(dis).color, disCursor: getComputedStyle(dis).cursor, star: getComputedStyle(star).color };
  });
  expect(r.invalidEdge).toBe(r.danger);
  expect(r.ring).toContain(r.danger);
  expect(r.disText).toBe(r.disabled);
  expect(r.disCursor).toBe('not-allowed');
  expect(r.star).toBe(r.danger);
  if (browserName === 'chromium') {
    await page.emulateMedia({ forcedColors: 'active' });
    expect(await page.locator('#cr-checkbox .form-checkbox').first().evaluate((b) => getComputedStyle(b).appearance)).toBe('auto');
    await page.emulateMedia({ forcedColors: 'none' });
  }
});

test('switch: the knob ends on the left in right-to-left text, sizes step around the default, a disabled label dims, and a flip is confirmed', async ({ page }) => {
  await gotoDoc(page, 'switch');
  const knob = (sel) => page.locator(sel).evaluate((input) => {
    const track = input.nextElementSibling.getBoundingClientRect();
    const k = getComputedStyle(input.nextElementSibling, '::after');
    /* the knob's center from its transform, relative to the track */
    const m = new DOMMatrix(k.transform);
    const left = parseFloat(k.insetInlineStart || k.left);
    return { dx: m.m41, trackW: track.width, start: left };
  });
  const ltr = await knob('#switch-states .switch-input:checked');
  expect(ltr.dx).toBeGreaterThan(0);
  await page.locator('#switch-states .doc-example-preview').evaluate((e) => e.setAttribute('dir', 'rtl'));
  /* the knob slides over --transition-base; read where it comes to rest */
  await page.waitForTimeout(400);
  const rtl = await knob('#switch-states .switch-input:checked');
  expect(rtl.dx).toBeLessThan(0);
  await page.locator('#switch-states .doc-example-preview').evaluate((e) => e.removeAttribute('dir'));
  const widths = await page.locator('#switch-sizes .switch-track').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  expect(widths).toEqual([28, 36, 44]);
  const dim = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--text-disabled)';
    document.body.appendChild(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(document.querySelector('#switch-states .switch-input:disabled').closest('.switch')).color, want];
  });
  expect(dim[0]).toBe(dim[1]);
  await page.locator('#switch-settings .switch').nth(1).click();
  await expect(page.locator('.toast').first()).toContainText('Low stock alerts turned on');
});

test('input group: corners and joins mirror in right-to-left text, focus rings the whole group, a small field sizes the group, and the lookup answers', async ({ page }) => {
  await gotoDoc(page, 'input-group');
  const corners = async () => page.locator('#ig-basic .input-group').first().evaluate((g) => {
    const first = getComputedStyle(g.firstElementChild);
    const last = getComputedStyle(g.lastElementChild);
    return { firstLeft: first.borderTopLeftRadius, firstRight: first.borderTopRightRadius, lastLeft: last.borderTopLeftRadius, lastRight: last.borderTopRightRadius };
  });
  const ltr = await corners();
  expect(ltr.firstLeft).not.toBe('0px');
  expect(ltr.firstRight).toBe('0px');
  await page.locator('#ig-basic .doc-example-preview').evaluate((e) => e.setAttribute('dir', 'rtl'));
  const rtl = await corners();
  expect(rtl.firstRight).not.toBe('0px');
  expect(rtl.firstLeft).toBe('0px');
  await page.locator('#ig-basic .doc-example-preview').evaluate((e) => e.removeAttribute('dir'));
  await page.locator('#doc-ig-price').focus();
  const ring = await page.locator('#doc-ig-price').evaluate((f) => {
    f.style.transition = 'none';
    const probe = document.createElement('span');
    probe.style.color = 'var(--border-control)';
    document.body.appendChild(probe);
    const ordinary = getComputedStyle(probe).color;
    probe.remove();
    return { group: getComputedStyle(f.closest('.input-group')).outlineStyle, field: getComputedStyle(f).outlineStyle, border: getComputedStyle(f).borderTopColor, ordinary };
  });
  expect(ring.group).toBe('solid');
  expect(ring.field).toBe('none');
  /* the group's ring is the only outline: the field keeps its ordinary border */
  expect(ring.border).toBe(ring.ordinary);
  /* every part of each sized group is one height */
  const heights = await page.locator('#ig-sizes .input-group').evaluateAll((gs) => gs.map((g) => [...g.children].map((c) => Math.round(c.getBoundingClientRect().height))));
  for (const row of heights) expect(new Set(row).size).toBe(1);
  expect(heights[0][0]).toBeLessThan(32);
  expect(heights[2][0]).toBeGreaterThan(heights[1][0]);
  await page.locator('#doc-ig-ref').fill('2026-0042');
  await page.locator('#doc-ig-look').click();
  await expect(page.locator('#doc-ig-found')).toContainText('Daniel Bishop');
  await page.locator('#doc-ig-ref').fill('2026-9999');
  await page.locator('#doc-ig-ref').press('Enter');
  await expect(page.locator('#doc-ig-found')).toContainText('No order WZ-2026-9999');
});

/* ---------- Forms: Fieldset, Form Layout, Validation, Character Counter ---------- */

test('form layout: stacked fields are spaced, a form grid collapses by its own width, and a failed fieldset gets a red bar', async ({ page }) => {
  await gotoDoc(page, 'form-layout');
  const gap = await page.evaluate(() => {
    const groups = document.querySelectorAll('#fl-address form > .form-group');
    return Math.round(groups[1].getBoundingClientRect().top - groups[0].getBoundingClientRect().bottom);
  });
  expect(gap).toBe(16);
  /* three across in the wide form; one column once the grid is narrow, even on a wide window */
  const cols = (w) => page.evaluate((width) => {
    const g = document.querySelector('#fl-address .form-grid-3');
    g.style.inlineSize = width;
    const n = new Set([...g.children].map((c) => Math.round(c.getBoundingClientRect().left))).size;
    g.style.inlineSize = '';
    return n;
  }, w);
  expect(await cols('32rem')).toBe(3);
  expect(await cols('14rem')).toBe(1);
  /* inside a gap layout the fields are not spaced twice */
  const stackGap = await page.evaluate(() => {
    const f = document.createElement('form');
    f.className = 'stack';
    for (let i = 0; i < 2; i++) { const g = document.createElement('div'); g.className = 'form-group'; g.textContent = 'x'; f.appendChild(g); }
    document.body.appendChild(f);
    const m = getComputedStyle(f.children[1]).marginBlockStart;
    f.remove();
    return m;
  });
  expect(stackGap).toBe('0px');
  await gotoDoc(page, 'fieldset');
  const bar = await page.locator('#fs-error .form-fieldset').evaluate((f) => ({ w: getComputedStyle(f).borderInlineStartWidth, describedBy: f.getAttribute('aria-describedby') }));
  expect(bar.w).toBe('3px');
  expect(bar.describedBy).toContain('doc-fs-speed-err');
  for (const fs of await page.locator('#fieldset .doc-example-preview .form-fieldset').all()) {
    const help = await fs.locator('> .form-help').getAttribute('id');
    expect(await fs.getAttribute('aria-describedby')).toContain(help);
  }
});

test('validation: the summary takes focus without a ring, a fixed field clears at once, the summary goes when all are fixed, and focus can go to the field', async ({ page }) => {
  await gotoDoc(page, 'validation');
  await page.locator('#doc-val-form2 button[type=submit]').click();
  const summary = page.locator('#doc-val-form2 .error-summary');
  await expect(summary).toBeFocused();
  expect(await summary.evaluate((s) => getComputedStyle(s).outlineStyle)).toBe('none');
  await expect(summary.locator('li')).toHaveCount(3);
  await page.locator('#doc-val-name').fill('Leila Ahmed');
  await expect(summary.locator('li')).toHaveCount(2);
  await expect(page.locator('#doc-val-name')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#doc-val-name-error')).toHaveCount(0);
  /* a value that does not pass its own pattern stays listed */
  await page.locator('#doc-val-date').fill('12/5/2026');
  await expect(summary.locator('li')).toHaveCount(2);
  await page.locator('#doc-val-date').fill('12/05/2026');
  await page.locator('#doc-val-speed').selectOption({ index: 2 });
  await expect(summary).toHaveCount(0);
  /* focus: 'field' */
  await page.locator('#doc-val-form3 button[type=submit]').click();
  await expect(page.locator('#doc-val-promo')).toBeFocused();
  await expect(page.locator('#doc-val-form3 .error-summary')).toHaveCount(1);
  /* live: false keeps the error */
  const kept = await page.evaluate(() => {
    const form = document.getElementById('doc-val-form3');
    const code = document.getElementById('doc-val-promo');
    WebziconUI.errorSummary.show(form, [{ id: 'doc-val-promo', message: 'Enter a discount code' }], { live: false });
    code.value = 'SAVE10';
    code.dispatchEvent(new Event('input', { bubbles: true }));
    const r = code.getAttribute('aria-invalid');
    WebziconUI.errorSummary.clear(form);
    return r;
  });
  expect(kept).toBe('true');
});

test('character counter: the visible count is instant, a screen reader hears it after a pause, a cut paste is reported, and the count follows the field\'s help', async ({ page, browserName }) => {
  await gotoDoc(page, 'char-counter');
  const field = page.locator('#doc-cc-gift');
  const counter = page.locator('#doc-cc-gift-counter');
  const said = field.locator('xpath=..').locator('.sr-only[aria-live="polite"]');
  await field.focus();
  await page.keyboard.type('Happy');
  await expect(counter).toHaveText('You have 115 characters remaining');
  /* not yet announced while typing */
  expect(await said.textContent()).not.toContain('115');
  await expect(said).toHaveText('You have 115 characters remaining', { timeout: 3000 });
  expect(await counter.getAttribute('aria-live')).toBeNull();
  /* the count comes after the field's own help */
  const order = await field.evaluate((f) => [...f.parentElement.children].map((c) => c.id || c.className));
  expect(order.indexOf('doc-cc-gift-help')).toBeLessThan(order.indexOf('doc-cc-gift-counter'));
  /* a paste that does not fit */
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const box = page.locator('#doc-cc-paste');
    await box.focus();
    await page.evaluate(() => navigator.clipboard.writeText('x'.repeat(130)));
    await page.keyboard.press('Control+V');
    await expect(page.locator('#doc-cc-paste-counter')).toContainText('30 characters from your paste did not fit.');
    await page.keyboard.press('Backspace');
    await expect(page.locator('#doc-cc-paste-counter')).not.toContainText('paste');
  }
});

/* ---------- Forms: Password, File Upload, Wizard and stepper styles ---------- */

test('password: the eye is the default toggle, words are a variant, the toggle follows size and direction, and a disabled field cannot be revealed', async ({ page }) => {
  await gotoDoc(page, 'password');
  const eye = page.locator('#pw-basic .password-toggle');
  await expect(eye).toHaveClass(/password-toggle-eye/);
  await expect(eye).toHaveText('');
  await expect(eye).toHaveAttribute('aria-label', 'Show password');
  await expect(eye).toHaveAttribute('data-tooltip-title', 'Show password');
  await eye.click();
  await expect(page.locator('#doc-pw-current')).toHaveAttribute('type', 'text');
  await expect(eye).toHaveAttribute('aria-label', 'Hide password');
  await expect(eye).toHaveAttribute('data-tooltip-title', 'Hide password');
  const mask = await eye.evaluate((b) => getComputedStyle(b, '::before').getPropertyValue('--password-eye-image'));
  expect(mask).toContain('M3.98');
  const words = page.locator('#pw-words [data-password-toggle="text"] .password-toggle');
  await expect(words).toHaveText('Show');
  await expect(words).not.toHaveClass(/password-toggle-eye/);
  await words.click();
  await expect(words).toHaveText('Hide');
  /* the eye grows with the field */
  const eyes = await page.locator('#pw-sizes .password-toggle').evaluateAll((bs) => bs.map((b) => Math.round(parseFloat(getComputedStyle(b, '::before').width))));
  expect(eyes).toEqual([16, 18, 20]);
  /* at the end edge in right-to-left text: the left */
  const rtl = await page.locator('#pw-states .password-input').first().evaluate((w) => {
    w.setAttribute('dir', 'rtl');
    const field = w.querySelector('input').getBoundingClientRect();
    const btn = w.querySelector('.password-toggle').getBoundingClientRect();
    const pad = getComputedStyle(w.querySelector('input')).paddingLeft;
    w.removeAttribute('dir');
    return { gap: Math.round(btn.left - field.left), pad };
  });
  expect(rtl.gap).toBeLessThan(12);
  expect(rtl.pad).toBe('40px');
  /* disabled with the field, and kept in step */
  const dis = page.locator('#pw-states .password-input').nth(1).locator('.password-toggle');
  await expect(dis).toBeDisabled();
  await dis.click({ force: true });
  await expect(page.locator('#doc-pw-dis')).toHaveAttribute('type', 'password');
  await page.locator('#doc-pw-dis').evaluate((f) => { f.disabled = false; });
  await expect(dis).toBeEnabled();
  await dis.click();
  await expect(page.locator('#doc-pw-dis')).toHaveAttribute('type', 'text');
  await page.locator('#doc-pw-dis').evaluate((f) => { f.disabled = true; });
  await expect(dis).toBeDisabled();
  await expect(page.locator('#doc-pw-dis')).toHaveAttribute('type', 'password');
});

test('file upload: a drop fills the input, accept and multiple are checked, a failed or disabled zone shows it, and the demo list keeps the input in step', async ({ page }) => {
  await gotoDoc(page, 'file-upload');
  /* nothing chosen yet: the list draws nothing */
  expect(await page.locator('#doc-fu2-list').evaluate((l) => getComputedStyle(l).display)).toBe('none');
  const drop = (zoneId, files) => page.evaluate(({ zoneId, files }) => new Promise((resolve) => {
    const zone = document.getElementById(zoneId);
    zone.addEventListener('webzicon:files-change', (e) => resolve({
      files: e.detail.files.map((f) => f.name),
      rejected: e.detail.rejected.map((r) => r.file.name + ':' + r.reason),
      input: [...zone.querySelector('input').files].map((f) => f.name),
    }), { once: true });
    const dt = new DataTransfer();
    files.forEach(([name, type]) => dt.items.add(new File(['x'], name, { type })));
    zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    setTimeout(() => resolve(null), 1000);
  }), { zoneId, files });
  const photos = await drop('doc-fu-zone', [['desk.jpg', 'image/jpeg'], ['lamp.PNG', 'image/png'], ['notes.txt', 'text/plain']]);
  expect(photos).toEqual({ files: ['desk.jpg', 'lamp.PNG'], rejected: ['notes.txt:type'], input: ['desk.jpg', 'lamp.PNG'] });
  await expect(page.locator('#doc-fu-said')).toContainText('Not a PNG or JPG: notes.txt');
  /* one file only, and a PDF */
  const po = await drop('doc-fu3-zone', [['po-0051.pdf', 'application/pdf'], ['po-0052.pdf', 'application/pdf']]);
  expect(po.files).toEqual(['po-0051.pdf']);
  expect(po.rejected).toEqual(['po-0052.pdf:count']);
  await drop('doc-fu3-zone', [['scan.tiff', 'image/tiff']]);
  await expect(page.locator('#doc-fu3-input')).toHaveAttribute('aria-invalid', 'true');
  /* the border fades to red, so read it once the transition is over */
  const danger = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--status-danger-accent)';
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });
  await expect.poll(() => page.locator('#doc-fu3-zone').evaluate((z) => getComputedStyle(z).borderTopColor)).toBe(danger);
  /* a disabled zone opens nothing and takes no drop */
  const disabled = await page.evaluate(() => new Promise((resolve) => {
    const input = document.getElementById('doc-fu4-input');
    const zone = input.closest('.file-drop');
    let clicked = false;
    let fired = false;
    input.addEventListener('click', (e) => { clicked = true; e.preventDefault(); });
    zone.addEventListener('webzicon:files-change', () => { fired = true; });
    zone.click();
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'invoice.pdf', { type: 'application/pdf' }));
    const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
    zone.dispatchEvent(ev);
    setTimeout(() => resolve({ clicked, fired, prevented: ev.defaultPrevented, cursor: getComputedStyle(zone).cursor }), 300);
  }));
  expect(disabled).toEqual({ clicked: false, fired: false, prevented: true, cursor: 'not-allowed' });
  /* the list demo: rows with Remove, and the input follows */
  await drop('doc-fu2-zone', [['slip-0051.pdf', 'application/pdf'], ['slip-0052.pdf', 'application/pdf'], ['label.png', 'image/png']]);
  await expect(page.locator('#doc-fu2-list .file-item')).toHaveCount(3);
  await page.locator('#doc-fu2-list .file-item').nth(1).getByRole('button').click();
  await expect(page.locator('#doc-fu2-list .file-item-name')).toHaveText(['slip-0051.pdf', 'label.png']);
  expect(await page.locator('#doc-fu2-input').evaluate((i) => [...i.files].map((f) => f.name))).toEqual(['slip-0051.pdf', 'label.png']);
  await expect(page.locator('#doc-fu2-said')).toHaveText('Removed slip-0052.pdf. 2 files chosen.');
  await expect(page.locator('#doc-fu2-list .file-item').nth(1).getByRole('button')).toBeFocused();
  /* the compact zone is one row */
  const sm = await page.locator('#fu-sizes .file-drop-sm').evaluate((z) => getComputedStyle(z).flexDirection);
  expect(sm).toBe('row');
});

test('stepper: the default line joins the markers, the rail colors halfway past the current step, set() moves the states, and icons can stand in for numbers', async ({ page }) => {
  await gotoDoc(page, 'stepper');
  const line = await page.locator('#st-styles .stepper').first().evaluate((s) => {
    const steps = s.querySelectorAll('.stepper-step');
    const a = steps[0].querySelector('.stepper-marker').getBoundingClientRect();
    const b = steps[1].querySelector('.stepper-marker').getBoundingClientRect();
    const l = getComputedStyle(steps[1], '::before');
    const sr = steps[1].getBoundingClientRect();
    return {
      first: getComputedStyle(steps[0], '::before').content,
      top: Math.round(sr.top + parseFloat(l.top) + parseFloat(l.height) / 2 - (a.top + a.height / 2)),
      startsAfterMarker: sr.left + parseFloat(l.left) > a.right,
      endsBeforeMarker: sr.right - parseFloat(l.right) < b.left,
      filled: l.backgroundColor,
      next: getComputedStyle(steps[2], '::before').backgroundColor,
    };
  });
  expect(line.first).toBe('none');
  expect(Math.abs(line.top)).toBeLessThanOrEqual(1);
  expect(line.startsAfterMarker && line.endsBeforeMarker).toBe(true);
  expect(line.filled).not.toBe(line.next);
  /* the rail: the current step colors both halves, the next step neither */
  const rail = await page.locator('#st-styles .stepper-rail').evaluate((s) => {
    const steps = s.querySelectorAll('.stepper-step');
    const c = (el, p) => getComputedStyle(el, p).backgroundColor;
    return { cur: [c(steps[2], '::before'), c(steps[2], '::after')], next: c(steps[3], '::before'), z: getComputedStyle(steps[2].querySelector('.stepper-marker')).zIndex };
  });
  expect(rail.cur[0]).toBe(rail.cur[1]);
  expect(rail.next).not.toBe(rail.cur[0]);
  expect(rail.z).toBe('1');
  /* set() moves the states and the hidden "Completed: " without doubling it */
  const moved = await page.locator('#st-styles .stepper').first().evaluate((s) => {
    WebziconUI.stepper.set(s, 4);
    const a = [...s.querySelectorAll('.stepper-step')].map((st) => st.className.replace('stepper-step', '').trim() + '|' + (st.getAttribute('aria-current') || '') + '|' + st.querySelectorAll('.sr-only').length);
    WebziconUI.stepper.set(s, 1);
    const b = [...s.querySelectorAll('.stepper-step .sr-only')].length;
    WebziconUI.stepper.set(s, 2);
    return { a, b };
  });
  expect(moved.a).toEqual(['is-complete||1', 'is-complete||1', 'is-complete||1', 'is-current|step|0']);
  expect(moved.b).toBe(0);
  /* icons in the markers */
  const icon = await page.locator('#st-styles .stepper-marker .icon').first().evaluate((i) => getComputedStyle(i).width);
  expect(icon).toBe('16px');
});

test('wizard: each move validates, fades in, focuses the heading and moves the stepper; Change returns to review; the stepper can be restyled', async ({ page }) => {
  await gotoDoc(page, 'wizard');
  const go1 = page.locator('#doc-wiz-s1 button[type=submit]');
  await go1.click();
  await expect(page.locator('#doc-wiz-s1 .error-summary')).toBeFocused();
  await expect(page.locator('#doc-wiz-s1')).toBeVisible();
  await page.locator('#doc-wiz-name').fill('Leila Ahmed');
  await page.locator('#doc-wiz-email').fill('leila@example.com');
  await go1.click();
  await expect(page.locator('#doc-wiz-s2 .doc-wiz-title')).toBeFocused();
  await expect(page.locator('#doc-wiz-s2')).toHaveClass(/enter/);
  await expect(page.locator('#doc-wiz-stepper .stepper-step').nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('#doc-wiz-stepper .stepper-step').nth(0)).toHaveClass(/is-complete/);
  /* Back, then forward again */
  await page.locator('#doc-wiz-s2').getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('#doc-wiz-s1 .doc-wiz-title')).toBeFocused();
  await go1.click();
  await page.locator('#doc-wiz-address').fill('14 Harbor Street, Portland, ME 04101');
  await page.locator('#doc-wiz-speed').selectOption({ index: 2 });
  await page.locator('#doc-wiz-s2 button[type=submit]').click();
  await expect(page.locator('#doc-wiz-s3 .doc-wiz-title')).toBeFocused();
  await expect(page.locator('#doc-wiz-r-speed')).toHaveText('Two-day');
  /* Change goes to the field and comes back to the review */
  await page.locator('#doc-wiz-s3 .summary-action a').nth(1).click();
  await expect(page.locator('#doc-wiz-email')).toBeFocused();
  await expect(go1).toHaveText('Save and return to review');
  await page.locator('#doc-wiz-email').fill('leila.ahmed@example.com');
  await go1.click();
  await expect(page.locator('#doc-wiz-r-email')).toHaveText('leila.ahmed@example.com');
  await page.locator('#doc-wiz-s3').getByRole('button', { name: 'Place order' }).click();
  await expect(page.locator('#doc-wiz-s4 .confirm-panel')).toBeVisible();
  await expect(page.locator('#doc-wiz-stepper .stepper-step').nth(3)).toHaveAttribute('aria-current', 'step');
  /* restyle */
  await page.locator('#doc-wiz-style').getByRole('button', { name: 'Rail' }).click();
  await expect(page.locator('#doc-wiz-stepper')).toHaveClass(/stepper-rail/);
  await page.locator('#doc-wiz-icons').check();
  await expect(page.locator('#doc-wiz-stepper .stepper-marker .icon')).toHaveCount(4);
  await page.locator('#doc-wiz-s4').getByRole('button', { name: 'Start another order' }).click();
  await expect(page.locator('#doc-wiz-s1 .doc-wiz-title')).toBeFocused();
  await expect(page.locator('#doc-wiz-name')).toHaveValue('');
});

/* ---------- Pickers & Rich Inputs: Autocomplete, Multi-Select, Tag Input, Number Input ---------- */

test('autocomplete: the buttons sit at the end edge in either direction and follow the field size, and a disabled or read-only field opens no list', async ({ page }) => {
  await gotoDoc(page, 'autocomplete');
  const sizes = await page.locator('#combo-sizes .autocomplete-toggle').evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().width)));
  expect(sizes).toEqual([20, 24, 28]);
  const rtl = await page.locator('#combo-sizes .autocomplete').nth(1).evaluate((w) => {
    w.setAttribute('dir', 'rtl');
    const f = w.querySelector('input').getBoundingClientRect();
    const t = w.querySelector('.autocomplete-toggle').getBoundingClientRect();
    const pad = getComputedStyle(w.querySelector('input')).paddingLeft;
    w.removeAttribute('dir');
    return { gap: Math.round(t.left - f.left), pad: parseFloat(pad) };
  });
  expect(rtl.gap).toBeLessThan(12);
  expect(rtl.pad).toBeGreaterThan(50);
  /* disabled: the caret is disabled and nothing opens */
  const dis = page.locator('#combo-states .autocomplete').nth(1);
  await expect(dis.locator('.autocomplete-toggle')).toBeDisabled();
  await dis.locator('.autocomplete-toggle').click({ force: true });
  await expect(page.locator('#doc-combo-dis')).toHaveAttribute('aria-expanded', 'false');
  /* read-only: focus and the down arrow open nothing */
  await page.locator('#doc-combo-ro').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#doc-combo-ro')).toHaveAttribute('aria-expanded', 'false');
  /* enabling the field brings the caret back */
  await page.locator('#doc-combo-dis').evaluate((i) => { i.disabled = false; });
  await expect(dis.locator('.autocomplete-toggle')).toBeEnabled();
  /* the error field still opens */
  await page.locator('#combo-states .autocomplete').first().locator('.autocomplete-toggle').click();
  await expect(page.locator('#doc-combo-err')).toHaveAttribute('aria-expanded', 'true');
});

test('multi-select: the trigger is a field\'s height and shows labels, arrows move between options, Select all takes what the search shows, and disabled and error states draw', async ({ page }) => {
  await gotoDoc(page, 'multi-select');
  const h = await page.evaluate(() => {
    const i = document.createElement('input');
    i.className = 'form-input';
    document.body.appendChild(i);
    const f = i.offsetHeight;
    i.remove();
    return { field: f, trig: [...document.querySelectorAll('#ms-sizes .multi-select-trigger')].map((t) => t.offsetHeight) };
  });
  expect(h.trig[1]).toBe(h.field);
  expect(h.trig[0]).toBeLessThan(h.trig[1]);
  expect(h.trig[2]).toBeGreaterThan(h.trig[1]);
  /* labels in the trigger, values in the field */
  await expect(page.locator('#doc-ms2-trigger')).toContainText('Placed, Shipped');
  expect(await page.locator('#doc-ms2 input[type=hidden]').inputValue()).toBe('placed,shipped');
  /* arrow keys */
  await page.locator('#doc-ms-trigger').click();
  await expect(page.locator('#ms-basic input[value="New"]')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#ms-basic input[value="Packing"]')).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('#ms-basic input[value="Returned"]')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.locator('#ms-basic input[value="New"]')).toBeFocused();
  await page.keyboard.press('Escape');
  /* Select all takes the options the search leaves showing */
  await page.locator('#doc-ms-all-trigger').click();
  await page.keyboard.type('walnut');
  await page.locator('#ms-all .multi-select-actions').getByRole('button', { name: 'Select all' }).click();
  await expect(page.locator('#doc-ms-all-trigger')).toContainText('3 selected');
  await page.locator('#ms-all .multi-select-actions').getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('#doc-ms-all-trigger')).toContainText('No products');
  await page.keyboard.press('Escape');
  /* states */
  const st = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--status-danger-accent)';
    document.body.appendChild(probe);
    const red = getComputedStyle(probe).color;
    probe.remove();
    const err = getComputedStyle(document.getElementById('doc-ms-err-trigger')).borderTopColor;
    const dis = getComputedStyle(document.getElementById('doc-ms-dis-trigger')).backgroundColor;
    const on = getComputedStyle(document.getElementById('doc-ms-trigger')).backgroundColor;
    return { red, err, dis, on };
  });
  expect(st.err).toBe(st.red);
  expect(st.dis).not.toBe(st.on);
});

test('tag input: leaving the field adds the tag, a pasted list splits, disabled tags stay, errors draw red, and the box is a field\'s height', async ({ page, browserName }) => {
  await gotoDoc(page, 'tag-input');
  const field = page.locator('#doc-tags-kw');
  await field.click();
  await page.keyboard.type('walnut');
  await page.keyboard.press('Tab');
  await expect(page.locator('#doc-tags-live .tag-chip')).toHaveText(['walnut']);
  await expect(page.locator('#doc-tags-out')).toHaveText('walnut');
  /* paste (Firefox ignores clipboardData on a synthetic paste event, so
     the split is checked where the event can carry the text) */
  if (browserName !== 'firefox') {
    await field.click();
    await field.evaluate((f) => {
      const dt = new DataTransfer();
      dt.setData('text', 'oak, brass\nlinen, walnut, ');
      f.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(page.locator('#doc-tags-live .tag-chip')).toHaveText(['walnut', 'oak', 'brass', 'linen']);
  }
  /* data-tag-commit="enter" keeps typed text on blur */
  const kept = await page.evaluate(() => {
    const w = document.createElement('div');
    w.className = 'tag-input';
    w.setAttribute('data-tag-input', '');
    w.setAttribute('data-tag-commit', 'enter');
    const i = document.createElement('input');
    i.className = 'tag-input-field';
    i.setAttribute('aria-label', 'x');
    w.appendChild(i);
    document.querySelector('#tag-basic .doc-example-preview').appendChild(w);
    WebziconUI.init(w);
    i.focus();
    i.value = 'cork';
    i.blur();
    const r = [w.querySelectorAll('.tag-chip').length, i.value];
    w.remove();
    return r;
  });
  expect(kept).toEqual([0, 'cork']);
  /* disabled: the remove buttons are disabled with the field */
  const dis = page.locator('#tag-states .tag-input').nth(1);
  await expect(dis.locator('.tag-remove').first()).toBeDisabled();
  await dis.locator('.tag-remove').first().click({ force: true });
  await expect(dis.locator('.tag-chip')).toHaveCount(2);
  await page.locator('#doc-tags-dis').evaluate((f) => { f.disabled = false; });
  await expect(dis.locator('.tag-remove').first()).toBeEnabled();
  /* error border and heights */
  const r = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--status-danger-accent)';
    document.body.appendChild(probe);
    const red = getComputedStyle(probe).color;
    probe.remove();
    return {
      red,
      err: getComputedStyle(document.querySelector('#tag-states .tag-input')).borderTopColor,
      heights: [...document.querySelectorAll('#tag-sizes .tag-input')].map((t) => Math.round(t.getBoundingClientRect().height)),
      /* a field of each size, measured rather than written down, so the
         check follows the field when its height changes */
      fields: ['form-input form-input-sm', 'form-input', 'form-input form-input-lg'].map((c) => {
        const i = document.createElement('input');
        i.className = c;
        document.body.appendChild(i);
        const h = Math.round(i.getBoundingClientRect().height);
        i.remove();
        return h;
      }),
    };
  });
  expect(r.err).toBe(r.red);
  expect(r.heights).toEqual(r.fields);
  /* the remove cross is drawn at its full size (button padding once
     squeezed it to 8px wide) */
  const cross = await page.locator('#tag-prefill .tag-remove').first().evaluate((b) => {
    const c = getComputedStyle(b, '::before');
    return [c.width, c.height];
  });
  expect(cross).toEqual(['12px', '12px']);
});

test('number input: corners follow the direction, a disabled field disables its buttons, holding repeats, one ring and one error border frame it, the wheel can be turned off, and stacked buttons sit at the end', async ({ page }) => {
  await gotoDoc(page, 'number-input');
  const rtl = await page.locator('#ni-sizes .number-input').nth(1).evaluate((w) => {
    w.setAttribute('dir', 'rtl');
    const first = getComputedStyle(w.querySelector('.number-btn'));
    const r = { right: first.borderTopRightRadius, left: first.borderTopLeftRadius };
    w.removeAttribute('dir');
    return r;
  });
  expect(rtl.right).not.toBe('0px');
  expect(rtl.left).toBe('0px');
  /* disabled */
  const dis = page.locator('#ni-states .number-input').nth(1).locator('.number-btn');
  await expect(dis.first()).toBeDisabled();
  await expect(dis.last()).toBeDisabled();
  await page.locator('#doc-ni-dis').evaluate((i) => { i.disabled = false; });
  await expect(dis.last()).toBeEnabled();
  /* hold to repeat */
  const plus = page.locator('#ni-basic .number-btn').last();
  await plus.scrollIntoViewIfNeeded();
  const box = await plus.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1100);
  await page.mouse.up();
  const held = Number(await page.locator('#doc-ni-qty').inputValue());
  expect(held).toBeGreaterThan(4);
  /* a single click is a single step */
  await page.locator('#doc-ni-qty').fill('5');
  await page.locator('#doc-ni-qty').dispatchEvent('input');
  await plus.click();
  await expect(page.locator('#doc-ni-qty')).toHaveValue('6');
  /* one focus ring on the wrapper, and an error frames the buttons too */
  await page.locator('#doc-ni-qty').focus();
  const ring = await page.locator('#ni-basic .number-input').evaluate((w) => [getComputedStyle(w).outlineStyle, getComputedStyle(w.querySelector('input')).outlineStyle]);
  expect(ring).toEqual(['solid', 'none']);
  const err = await page.locator('#ni-states .number-input').nth(2).evaluate((w) => [getComputedStyle(w.querySelector('.number-btn')).borderTopColor, getComputedStyle(w.querySelector('input')).borderTopColor]);
  expect(err[0]).toBe(err[1]);
  /* the wheel turned off leaves the value */
  const wheel = await page.locator('#doc-ni-wheel').evaluate((i) => {
    i.focus();
    const ev = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
    i.dispatchEvent(ev);
    return { prevented: ev.defaultPrevented, value: i.value };
  });
  expect(wheel).toEqual({ prevented: true, value: '4' });
  /* stacked: minus above plus, both at the field's end */
  const st = await page.locator('#ni-stacked .number-input').evaluate((w) => {
    const f = w.querySelector('input').getBoundingClientRect();
    const [m, p] = [...w.querySelectorAll('.number-btn')].map((b) => b.getBoundingClientRect());
    return { besideField: Math.round(m.left - f.right), stacked: m.bottom <= p.top + 1, sameColumn: Math.round(m.left) === Math.round(p.left) };
  });
  expect(st.besideField).toBeLessThanOrEqual(0);
  expect(st.besideField).toBeGreaterThanOrEqual(-1);
  expect(st.stacked && st.sameColumn).toBe(true);
});

/* ---------- Pickers & Rich Inputs: Input Masking, Range Slider, Rating, PIN Input ---------- */

test('input mask: the cursor stays where you type, letter slots and fixed letters work, and data-mask-raw posts the bare value', async ({ page }) => {
  await gotoDoc(page, 'input-mask');
  const phone = page.locator('#doc-mask-phone');
  await phone.click();
  await page.keyboard.type('5550100123');
  await expect(phone).toHaveValue('(555) 010-0123');
  /* fix a digit in the middle: the cursor stays after it */
  await phone.evaluate((i) => i.setSelectionRange(3, 3));
  await page.keyboard.press('Backspace');
  await page.keyboard.type('6');
  await expect(phone).toHaveValue('(565) 010-0123');
  expect(await phone.evaluate((i) => i.selectionStart)).toBe(3);
  /* a ZIP code gets no dash until the sixth digit */
  const zip = page.locator('#doc-mask-zip');
  await zip.click();
  await page.keyboard.type('12345');
  await expect(zip).toHaveValue('12345');
  await page.keyboard.type('6');
  await expect(zip).toHaveValue('12345-6');
  /* fixed letters and letter slots */
  const order = page.locator('#doc-mask-order');
  await order.click();
  await page.keyboard.type('20260051');
  await expect(order).toHaveValue('WZ-2026-0051');
  const sku = page.locator('#doc-mask-sku');
  await sku.click();
  await page.keyboard.type('dsk0042');
  await expect(sku).toHaveValue('DSK-0042');
  /* the raw field */
  const raw = page.locator('#doc-mask-rawdemo');
  await raw.click();
  await page.keyboard.type('5550101234');
  await expect(raw).toHaveValue('(555) 010-1234');
  expect(await page.locator('#mask-raw input[type=hidden][name=phone]').inputValue()).toBe('5550101234');
  await expect(page.locator('#doc-mask-rawval')).toHaveText('5550101234');
  /* a value in the markup is formatted on load */
  await expect(page.locator('#doc-mask-err')).toHaveValue('(555) 010-1');
});

test('range: the track fills to the thumb in either direction, the value shows its unit, a number field stays in step, and a disabled slider looks it', async ({ page }) => {
  await gotoDoc(page, 'range');
  const disc = page.locator('#doc-rg-discount');
  expect(await disc.evaluate((r) => r.style.getPropertyValue('--range-pct'))).toBe('30%');
  await expect(page.locator('#range-basic output')).toHaveText('15%');
  await disc.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#range-basic output')).toHaveText('20%');
  expect(await disc.evaluate((r) => r.style.getPropertyValue('--range-pct'))).toBe('40%');
  /* the target is 24px tall */
  expect(await disc.evaluate((r) => r.getBoundingClientRect().height)).toBe(24);
  /* number field in step both ways */
  const slider = page.locator('#doc-rg-slider');
  const number = page.locator('#range-alt input[type=number]');
  await number.fill('1250');
  await expect(slider).toHaveValue('1250');
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(number).toHaveValue('1300');
  /* a value off the step snaps back when the field is left */
  await number.fill('1234');
  await number.press('Tab');
  await expect(number).toHaveValue('1250');
  /* disabled */
  const dis = await page.locator('#doc-rg-dis').evaluate((r) => ({
    cursor: getComputedStyle(r).cursor,
    fill: getComputedStyle(r).getPropertyValue('--range-fill').trim(),
    on: getComputedStyle(document.getElementById('doc-rg-discount')).getPropertyValue('--range-fill').trim(),
  }));
  expect(dis.cursor).toBe('not-allowed');
  expect(dis.fill).not.toBe(dis.on);
});

test('rating: halves draw, other decimals round, words show and are announced, a rating can be cleared, and a disabled one does not preview', async ({ page }) => {
  await gotoDoc(page, 'rating');
  const items = page.locator('#rating-readonly .rating').first().locator('.rating-item');
  const half = await items.nth(4).evaluate((i) => getComputedStyle(i, '::before').backgroundImage);
  expect(half).toContain('linear-gradient');
  await expect(page.locator('#rating-readonly .rating').nth(1)).toHaveAttribute('data-value', '3.5');
  /* words */
  const words = page.locator('#rating-words .rating');
  await expect(words.locator('.rating-star .sr-only').nth(3)).toHaveText('4 stars, Very good');
  await words.locator('.rating-star').nth(3).click();
  await expect(words.locator('.rating-word')).toHaveText('4 of 5: Very good');
  await expect(words).toHaveAttribute('data-value', '4');
  /* click the chosen star again: cleared */
  await words.locator('.rating-star').nth(3).click();
  await expect(words).toHaveAttribute('data-value', '0');
  expect(await words.locator('input:checked').count()).toBe(0);
  /* Delete clears too */
  await words.locator('.rating-star').nth(1).click();
  await words.locator('input').nth(1).focus();
  await page.keyboard.press('Delete');
  await expect(words).toHaveAttribute('data-value', '0');
  /* disabled: no preview, dimmed */
  const dis = page.locator('#rating-size fieldset.rating');
  await dis.locator('.rating-star').nth(0).hover({ force: true });
  expect(await dis.getAttribute('data-hover')).toBeNull();
  expect(await dis.locator('.rating-star').first().evaluate((s) => getComputedStyle(s, '::before').opacity)).toBe('0.45');
  /* sizes */
  const sizes = await page.locator('#rating-size .rating-readonly').evaluateAll((rs) => rs.map((r) => getComputedStyle(r.querySelector('.rating-item'), '::before').width));
  expect(sizes).toEqual(['16px', '16px', '32px']);
});

test('pin input: codes run left to right in any direction, groups leave a gap, a hidden PIN shows dots, and the invalid and disabled states follow their attributes', async ({ page }) => {
  await gotoDoc(page, 'pin-input');
  const row = page.locator('#doc-pin-basic');
  await expect(row).toHaveAttribute('aria-labelledby', 'doc-pin-label');
  await row.locator('.pin-box').first().click();
  await page.keyboard.type('482913');
  await expect(page.locator('#doc-pin-out')).toHaveText('482913');
  const order = await row.evaluate((r) => {
    r.setAttribute('dir', 'rtl');
    const xs = [...r.querySelectorAll('.pin-box')].map((b) => b.getBoundingClientRect().left);
    r.removeAttribute('dir');
    return xs.every((x, i) => i === 0 || x > xs[i - 1]);
  });
  expect(order).toBe(true);
  const gaps = await row.evaluate((r) => {
    const b = [...r.querySelectorAll('.pin-box')].map((x) => x.getBoundingClientRect());
    return [Math.round(b[1].left - b[0].right), Math.round(b[3].left - b[2].right)];
  });
  expect(gaps[1]).toBeGreaterThan(gaps[0]);
  /* hidden PIN */
  await expect(page.locator('#pin-length .pin-input').first().locator('.pin-box').first()).toHaveAttribute('type', 'password');
  /* a wrong code marks every box, and the next edit clears it */
  const auto = page.locator('#doc-pin-auto');
  await auto.locator('.pin-box').first().click();
  await page.keyboard.type('0000');
  await expect(auto.locator('.pin-box[aria-invalid="true"]')).toHaveCount(4);
  await page.keyboard.press('Backspace');
  await expect(auto.locator('.pin-box[aria-invalid="true"]')).toHaveCount(0);
  /* disabled, then enabled from script */
  const dis = page.locator('#pin-states .pin-input').last();
  await expect(dis.locator('.pin-box').first()).toBeDisabled();
  await dis.evaluate((r) => r.wzPin.enable());
  await expect(dis.locator('.pin-box').first()).toBeEnabled();
  /* sizes */
  const w = await page.locator('#pin-states .doc-size .pin-input').evaluateAll((rs) => rs.map((r) => r.querySelector('.pin-box').offsetWidth));
  expect(w[0]).toBeLessThan(w[1]);
  expect(w[2]).toBeGreaterThan(w[1]);
});

/* ---------- Pickers & Rich Inputs: Date Input, Date Picker, Time Picker, Color Picker ---------- */

test('date input: the helper reads month, day and year as one real date and keeps it in a hidden ISO field', async ({ page }) => {
  await gotoDoc(page, 'date-input');
  const hidden = page.locator('#doc-di-live input[type=hidden][name=invoice_date]');
  const fill = async (m, d, y) => {
    await page.locator('#doc-di-live-m').fill(m);
    await page.locator('#doc-di-live-d').fill(d);
    await page.locator('#doc-di-live-y').fill(y);
  };
  await fill('2', '30', '2026');
  await expect(page.locator('#doc-di-live-said')).toHaveText('That date does not exist. Check the month and day.');
  expect(await hidden.inputValue()).toBe('');
  await fill('2', '29', '2028');
  await expect(page.locator('#doc-di-live-said')).toHaveText('Would submit: 2028-02-29');
  expect(await hidden.inputValue()).toBe('2028-02-29');
  /* the basic example runs month, day, year */
  const order = await page.locator('#di-basic .date-input label').allTextContents();
  expect(order).toEqual(['Month', 'Day', 'Year']);
});

test('date picker: the month arrows keep it open, unavailable days are skipped and refused, Today and Clear work, and the button follows the field and the direction', async ({ page, browserName }) => {
  await gotoDoc(page, 'date-picker');
  const root = page.locator('#doc-dp-limits');
  await root.locator('.date-picker-toggle').click();
  const dlg = root.locator('.date-picker-dialog');
  const label = await dlg.locator('.date-picker-label').textContent();
  await dlg.getByRole('button', { name: 'Next month' }).click();
  await dlg.getByRole('button', { name: 'Next month' }).click();
  await expect(dlg).not.toHaveClass(/hidden/);
  /* WebKit, like Safari, does not focus a button on click */
  if (browserName !== 'webkit') await expect(dlg.getByRole('button', { name: 'Next month' })).toBeFocused();
  await dlg.getByRole('button', { name: 'Previous month' }).click();
  await dlg.getByRole('button', { name: 'Previous month' }).click();
  await expect(dlg.locator('.date-picker-label')).toHaveText(label);
  /* a weekend day is unavailable and a click does nothing */
  const sunday = dlg.locator('tbody tr').nth(2).locator('.date-picker-day').first();
  await expect(sunday).toHaveAttribute('aria-disabled', 'true');
  await sunday.click({ force: true });
  await expect(dlg).not.toHaveClass(/hidden/);
  /* the arrow keys pass over the weekend */
  const friday = dlg.locator('tbody tr').nth(2).locator('.date-picker-day').nth(5);
  const fridayDate = await friday.getAttribute('data-date');
  const next = await page.evaluate((d) => {
    const [m, day, y] = d.split('/').map(Number);
    const t = new Date(y, m - 1, day + 3);
    return String(t.getMonth() + 1).padStart(2, '0') + '/' + String(t.getDate()).padStart(2, '0') + '/' + t.getFullYear();
  }, fridayDate);
  if (await friday.getAttribute('aria-disabled') !== 'true') {
    await friday.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator(`#doc-dp-limits [data-date="${next}"]`)).toBeFocused();
  }
  await page.keyboard.press('Escape');
  /* Today and Clear */
  const ship = page.locator('#doc-dp-ship');
  await page.locator('#dp-basic .date-picker-toggle').click();
  await page.locator('#dp-basic .date-picker-today').click();
  const today = await page.evaluate(() => {
    const t = new Date();
    return String(t.getMonth() + 1).padStart(2, '0') + '/' + String(t.getDate()).padStart(2, '0') + '/' + t.getFullYear();
  });
  await expect(ship).toHaveValue(today);
  await page.locator('#dp-basic .date-picker-toggle').click();
  await page.locator('#dp-basic .date-picker-clear').click();
  await expect(ship).toHaveValue('');
  /* read-only: the button is disabled; the icon is drawn */
  await expect(page.locator('#doc-dp-fixed').locator('xpath=..').locator('.date-picker-toggle')).toBeDisabled();
  await expect(page.locator('#dp-basic .date-picker-toggle')).toHaveClass(/date-picker-toggle-icon/);
  /* right-to-left: the button sits at the left */
  const rtl = await page.locator('#dp-basic .date-picker').evaluate((w) => {
    w.setAttribute('dir', 'rtl');
    const gap = w.querySelector('.date-picker-toggle').getBoundingClientRect().left - w.querySelector('input').getBoundingClientRect().left;
    w.removeAttribute('dir');
    return Math.round(gap);
  });
  expect(rtl).toBeLessThan(12);
});

test('time picker: typed times are tidied, taken slots are unavailable, and the 24-hour clock lists and writes 14:30', async ({ page }) => {
  await gotoDoc(page, 'time-picker');
  const pickup = page.locator('#doc-tp-pickup');
  for (const [typed, tidy] of [['1030', '10:30 AM'], ['2:30p', '2:30 PM'], ['noon', '12:00 PM'], ['14:00', '2:00 PM']]) {
    await pickup.fill(typed);
    await pickup.press('Tab');
    await expect(pickup).toHaveValue(tidy);
  }
  await pickup.fill('soon');
  await pickup.press('Tab');
  await expect(pickup).toHaveValue('soon');
  await page.locator('#tp-taken .autocomplete-toggle').click();
  const taken = page.locator('#tp-taken .dropdown-item.is-disabled');
  await expect(taken).toHaveCount(2);
  await expect(taken.first()).toHaveAttribute('aria-disabled', 'true');
  await expect(taken.first()).toContainText('Unavailable');
  await page.keyboard.press('Escape');
  const h24 = page.locator('#doc-tp-24');
  await h24.fill('1430');
  await h24.press('Tab');
  await expect(h24).toHaveValue('14:30');
  await h24.fill('');
  await h24.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#tp-interval .dropdown-item').nth(1)).toContainText('12:30');
});

test('color picker: the swatch joins the field at its height in every size, an unreadable color marks the field, a disabled field disables the swatch, and the contrast is shown', async ({ page }) => {
  await gotoDoc(page, 'color-picker');
  const sizes = await page.locator('#color-states .doc-size .color-picker').evaluateAll((ps) => ps.map((p) => {
    const s = p.querySelector('.color-swatch-btn').getBoundingClientRect();
    const f = p.querySelector(':scope > .form-input').getBoundingClientRect();
    return [Math.round(s.width), Math.round(s.height), Math.round(f.height), Math.round(f.left - s.right)];
  }));
  for (const [w, h, fh, gap] of sizes) {
    expect(h).toBe(fh);
    expect(w).toBe(fh);
    expect(gap).toBe(-1);
  }
  const field = page.locator('#color-states .doc-size .color-picker').first().locator('> .form-input');
  await field.fill('#zzz');
  await field.press('Tab');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await field.fill('#dc2626');
  await expect(field).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#doc-color-dis').locator('xpath=..').locator('.color-swatch-btn')).toBeDisabled();
  await page.locator('#color-basic .color-swatch-btn').click();
  await expect(page.locator('#color-basic .color-contrast')).toHaveText('5.1:1 against #ffffff, passes AA for text');
});

/* ---------- Navigation: Sidebar, Top Bar, Navbar, Mega Menu ---------- */

test('sidebar: groups open on the current link, the demo moves the mark, icons and width follow their knobs, and the border sits on the end edge', async ({ page }) => {
  await gotoDoc(page, 'sidebar');
  const groups = page.locator('#doc-sb-groups .sidebar-group');
  /* the group holding the current link opens by itself; the other stays shut */
  await expect(groups.nth(0)).toHaveAttribute('open', '');
  await expect(groups.nth(1)).not.toHaveAttribute('open', '');
  await groups.nth(1).locator('summary').click();
  await expect(groups.nth(1)).toHaveAttribute('open', '');
  await expect(groups.nth(1).getByRole('link', { name: 'Gift sets' })).toBeVisible();
  /* choosing a link moves the current mark */
  await page.locator('#doc-sb-basic').getByRole('link', { name: 'Returns' }).click();
  await expect(page.locator('#doc-sb-basic').getByRole('link', { name: 'Returns' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#doc-sb-basic [aria-current]')).toHaveCount(1);
  /* .icon at 1.25rem and the 14rem width knob */
  const m = await page.locator('#doc-sb-icons').evaluate((nav) => {
    const i = nav.querySelector('.icon').getBoundingClientRect();
    return { icon: [Math.round(i.width), Math.round(i.height)], width: Math.round(nav.getBoundingClientRect().width) };
  });
  expect(m.icon).toEqual([20, 20]);
  expect(m.width).toBe(224);
  /* the count sits at the end, and in right-to-left text the border and count move */
  const rtl = await page.locator('#doc-sb-icons').evaluate((nav) => {
    const read = () => {
      const s = getComputedStyle(nav);
      const link = nav.querySelector('.sidebar-link').getBoundingClientRect();
      const count = nav.querySelector('.sidebar-count').getBoundingClientRect();
      return { right: s.borderRightWidth, left: s.borderLeftWidth, countAtEnd: count.right > link.right - 24 || count.left < link.left + 24 };
    };
    const ltr = read();
    nav.setAttribute('dir', 'rtl');
    const r = read();
    const count = nav.querySelector('.sidebar-count').getBoundingClientRect();
    const link = nav.querySelector('.sidebar-link').getBoundingClientRect();
    nav.removeAttribute('dir');
    return { ltr, r, countLeft: count.left - link.left };
  });
  expect(rtl.ltr.right).toBe('1px');
  expect(rtl.ltr.left).toBe('0px');
  expect(rtl.r.left).toBe('1px');
  expect(rtl.r.right).toBe('0px');
  expect(rtl.countLeft).toBeLessThan(24);
  /* section titles carry the label look */
  await expect(page.locator('#sb-sections .sidebar-section-title').first()).toHaveCSS('text-transform', 'uppercase');
});

test('top bar: the title gives way on a phone, the account menu lines up at the end, the bell marks its count read, and the height knob applies', async ({ page }) => {
  await gotoDoc(page, 'top-bar');
  /* the account menu opens from the avatar, lined up with its end edge */
  const avatar = page.locator('#tp-basic .avatar');
  await avatar.click();
  const list = page.locator('#tp-basic .menu-list');
  await expect(list).toBeVisible();
  const ends = await page.evaluate(() => [
    document.querySelector('#tp-basic .avatar').getBoundingClientRect().right,
    document.querySelector('#tp-basic .menu-list').getBoundingClientRect().right,
  ]);
  expect(Math.abs(ends[0] - ends[1])).toBeLessThan(2);
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  /* the bell: clicking marks the three read, and the label says so */
  const bell = page.locator('#doc-tb-bell');
  await expect(bell).toHaveAttribute('aria-label', 'Notifications, 3 unread');
  await bell.click();
  await expect(bell).toHaveAttribute('aria-label', 'Notifications, none unread');
  await expect(page.locator('#doc-tb-count')).toBeHidden();
  /* the zoned bar is 4rem tall from --top-bar-height */
  expect(await page.locator('#tb-zoned .top-bar').evaluate((b) => Math.round(b.getBoundingClientRect().height))).toBe(64);
  /* on a phone the title ends in an ellipsis and the actions keep their size */
  await page.setViewportSize({ width: 375, height: 800 });
  const fit = await page.locator('#tp-context .top-bar').evaluate((bar) => {
    const t = bar.querySelector('.top-bar-title');
    const btn = bar.querySelector('.btn');
    const badge = bar.querySelector('.badge').getBoundingClientRect();
    return {
      cut: t.scrollWidth > t.clientWidth,
      oneLine: Math.round(t.getBoundingClientRect().height) < 30,
      btnWhole: btn.scrollWidth <= btn.clientWidth + 1,
      inside: bar.scrollWidth <= bar.clientWidth + 1,
      badgeShown: badge.right <= t.getBoundingClientRect().right + 1,
    };
  });
  expect(fit).toEqual({ cut: true, oneLine: true, btnWhole: true, inside: true, badgeShown: true });
});

test('navbar: it folds by its own width, the menu closes on Escape, on a link and on leaving, and a submenu trigger carries the current mark', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await gotoDoc(page, 'navbar');
  const bar = page.locator('#doc-nb-basic');
  const toggle = bar.locator('.navbar-toggle');
  const nav = bar.locator('.navbar-nav');
  /* full: the row of links, no toggle */
  await expect(toggle).toBeHidden();
  await expect(nav.getByRole('link', { name: 'Gift sets' })).toBeVisible();
  /* phone: the toggle, with its word */
  await page.locator('#doc-nb-width').getByRole('button', { name: 'Phone' }).click();
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveText('Menu');
  await expect(nav).toBeHidden();
  /* Escape closes and returns focus to the toggle */
  await toggle.click();
  await expect(nav).toBeVisible();
  await nav.getByRole('link', { name: 'About' }).focus();
  await page.keyboard.press('Escape');
  await expect(nav).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  /* choosing a link closes it */
  await toggle.click();
  await nav.getByRole('link', { name: 'Contact' }).click();
  await expect(nav).toBeHidden();
  /* focus leaving the navbar closes it */
  await toggle.click();
  await expect(nav).toBeVisible();
  await nav.getByRole('link', { name: 'Contact' }).focus();
  await page.locator('#doc-nb-width').getByRole('button', { name: 'Full' }).focus();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  /* tablet keeps the row */
  await page.locator('#doc-nb-width').getByRole('button', { name: 'Tablet' }).click();
  await expect(toggle).toBeHidden();
  /* the submenu trigger of the current section is marked like a current link */
  const colors = await page.evaluate(() => {
    const t = getComputedStyle(document.querySelector('#nb-submenus .menu-trigger')).backgroundColor;
    const c = getComputedStyle(document.querySelector('#doc-nb-basic .navbar-link[aria-current="page"]')).backgroundColor;
    return [t, c];
  });
  expect(colors[0]).toBe(colors[1]);
});

test('mega menu: a tall panel scrolls inside the room with its footer in view, current marks show, icons are sized, and a narrow panel stacks', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await gotoDoc(page, 'mega-menu');
  const root = page.locator('#doc-mega-basic');
  await root.locator('.mega-trigger').scrollIntoViewIfNeeded();
  await root.locator('.mega-trigger').click();
  const panel = root.locator('.mega-panel');
  await expect(panel).toBeVisible();
  const m = await panel.evaluate((p) => {
    const r = p.getBoundingClientRect();
    const cols = p.querySelector('.mega-columns');
    const foot = p.querySelector('.mega-footer').getBoundingClientRect();
    const icon = p.querySelector('.mega-icon').getBoundingClientRect();
    return {
      inView: r.top >= 0 && r.bottom <= innerHeight,
      scrolls: cols.scrollHeight > cols.clientHeight,
      footInView: foot.bottom <= innerHeight && foot.top >= 0,
      icon: [Math.round(icon.width), Math.round(icon.height)],
    };
  });
  expect(m).toEqual({ inView: true, scrolls: true, footInView: true, icon: [20, 20] });
  /* the current link and its panel's trigger are marked */
  const marks = await page.evaluate(() => {
    const soft = getComputedStyle(document.querySelector('#doc-mega-basic .mega-link[aria-current="page"]')).backgroundColor;
    const plain = getComputedStyle(document.querySelector('#doc-mega-basic .mega-link:not([aria-current])')).backgroundColor;
    const trig = getComputedStyle(document.querySelector('#doc-mega-basic .mega-trigger')).backgroundColor;
    return { soft, plain, trig };
  });
  expect(marks.soft).not.toBe(marks.plain);
  expect(marks.trig).toBe(marks.soft);
  await page.keyboard.press('Escape');
  /* set narrow with --mega-width, the columns stack */
  await page.setViewportSize({ width: 1280, height: 900 });
  await root.evaluate((r) => r.style.setProperty('--mega-width', '30rem'));
  await root.locator('.mega-trigger').click();
  const cols = await panel.evaluate((p) => [Math.round(p.getBoundingClientRect().width), getComputedStyle(p.querySelector('.mega-columns')).gridTemplateColumns.split(' ').length]);
  expect(cols).toEqual([480, 1]);
});

/* ---------- Navigation: Breadcrumb ---------- */

test('breadcrumb: a narrow trail becomes a back step to the parent, the chevron turns in right-to-left text, and a page header spaces it', async ({ page }) => {
  await gotoDoc(page, 'breadcrumb');
  const trail = page.locator('#breadcrumb-collapse .breadcrumb');
  await expect(trail.getByRole('link', { name: 'Home' })).toBeVisible();
  /* narrowed below 30rem, only the parent stays, as a link with a back chevron */
  await page.locator('#breadcrumb-collapse .doc-resize').evaluate((f) => { f.style.width = '20rem'; });
  await expect(trail.getByRole('link', { name: 'Home' })).toBeHidden();
  await expect(trail.getByText('Order WZ-2026-0042')).toBeHidden();
  await expect(trail.getByRole('link', { name: 'Rosa Delgado' })).toBeVisible();
  const back = await trail.locator('li:nth-last-child(2)').evaluate((li) => getComputedStyle(li, '::before').maskImage);
  expect(back).toContain('m15 19-7-7 7-7');
  /* the chevron separator is mirrored in right-to-left text */
  const flip = await page.locator('#breadcrumb-chevron .breadcrumb').evaluate((nav) => {
    const sep = () => getComputedStyle(nav.querySelectorAll('li')[1], '::before').transform;
    const ltr = sep();
    nav.setAttribute('dir', 'rtl');
    const rtl = sep();
    nav.removeAttribute('dir');
    return { ltr, rtl };
  });
  expect(flip.ltr).toBe('none');
  expect(flip.rtl).toBe('matrix(-1, 0, 0, 1, 0, 0)');
  /* in a page header's title block, the trail sits 0.5rem above the title */
  await expect(page.locator('#breadcrumb-context .breadcrumb')).toHaveCSS('margin-bottom', '8px');
});

/* ---------- Navigation: Tabs ---------- */

test('tabs: arrows follow the reading direction and pass over a tab that is not ready', async ({ page }) => {
  await gotoDoc(page, 'tabs');
  const selected = (nav) => page.locator(`${nav} .tab-btn[aria-selected="true"]`);
  /* right to left: Left moves on, Right moves back */
  const rtl = page.locator('#doc-tab-rtl');
  await rtl.locator('.tab-btn').first().focus();
  await page.keyboard.press('ArrowLeft');
  await expect(selected('#doc-tab-rtl')).toHaveText('Items');
  await expect(page.locator('#doc-tabr-p2')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(selected('#doc-tab-rtl')).toHaveText('Overview');
  /* an aria-disabled tab is skipped by the arrows and ignores a click */
  const dis = page.locator('#doc-tab-disabled');
  await dis.locator('.tab-btn', { hasText: 'Items' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(selected('#doc-tab-disabled')).toHaveText('History');
  await dis.locator('.tab-btn', { hasText: 'Invoice' }).click({ force: true });
  await expect(selected('#doc-tab-disabled')).toHaveText('History');
  await expect(page.locator('#doc-tabd-p3')).toBeHidden();
  await page.keyboard.press('ArrowLeft');
  await expect(selected('#doc-tab-disabled')).toHaveText('Items');
  /* a panel is spaced from its tabs by .tab-panel */
  await expect(page.locator('#doc-tab-p1')).toHaveCSS('padding-top', '16px');
  /* the transition switch sets data-tab-transition */
  await page.locator('#doc-tab-style .btn', { hasText: 'Fade' }).click();
  await expect(page.locator('#doc-tab-motion')).toHaveAttribute('data-tab-transition', 'fade');
});

test('tabs: a strip wider than its space fades at the ends with more and keeps the chosen tab in view', async ({ page }) => {
  await gotoDoc(page, 'tabs');
  const nav = page.locator('#doc-tab-many');
  await expect(nav).toHaveClass(/is-more-end/);
  await expect(nav).not.toHaveClass(/is-more-start/);
  expect(await nav.evaluate((n) => getComputedStyle(n).maskImage)).toContain('linear-gradient');
  await nav.locator('.tab-btn').first().focus();
  await page.keyboard.press('End');
  await expect(nav.locator('.tab-btn[aria-selected="true"]')).toHaveText('History');
  await expect(nav).toHaveClass(/is-more-start/);
  await expect(nav).not.toHaveClass(/is-more-end/);
  await expect.poll(() => nav.evaluate((n) => {
    const a = n.getBoundingClientRect();
    const b = n.querySelector('[aria-selected="true"]').getBoundingClientRect();
    return b.left >= a.left - 1 && b.right <= a.right + 1;
  })).toBe(true);
});

test('tabs: vertical tabs stand in a column with Up and Down, and turn into a row when their layout is narrow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'tabs');
  const nav = page.locator('#doc-tab-vertical');
  const dir = () => nav.evaluate((n) => getComputedStyle(n).flexDirection);
  expect(await dir()).toBe('column');
  await expect(nav).toHaveAttribute('aria-orientation', 'vertical');
  const panelBeside = await page.locator('#doc-tabv-p1').evaluate((p) => p.getBoundingClientRect().left > document.getElementById('doc-tab-vertical').getBoundingClientRect().right - 1);
  expect(panelBeside).toBe(true);
  await nav.locator('.tab-btn').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(nav.locator('.tab-btn[aria-selected="true"]')).toHaveText('General');
  await page.keyboard.press('ArrowDown');
  await expect(nav.locator('.tab-btn[aria-selected="true"]')).toHaveText('Shipping');
  /* the indicator runs down the end edge, sized to the chosen tab */
  const fit = await nav.evaluate((n) => {
    const a = n.querySelector('[aria-selected="true"]');
    return parseFloat(n.style.getPropertyValue('--indicator-y')) - a.offsetTop;
  });
  expect(fit).toBe(0);
  /* narrowed under 30rem, it is an ordinary row above the panel */
  await page.locator('#tb-vertical .doc-resize').evaluate((f) => { f.style.width = '20rem'; });
  await expect.poll(dir).toBe('row');
  await expect(nav).not.toHaveAttribute('aria-orientation', 'vertical');
  const below = await page.locator('#doc-tabv-p2').evaluate((p) => p.getBoundingClientRect().top >= document.getElementById('doc-tab-vertical').getBoundingClientRect().bottom - 1);
  expect(below).toBe(true);
  await nav.locator('.tab-btn[aria-selected="true"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(nav.locator('.tab-btn[aria-selected="true"]')).toHaveText('Payments');
});

test('tabs: track tabs sit in a sunken track, a raised plate slides to the chosen tab, and the strip scrolls when narrow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'tabs');
  const nav = page.locator('#doc-tbt-nav');
  await expect(nav).toHaveAttribute('role', 'tablist');
  await expect(nav).toHaveClass(/has-indicator/);
  const plate = () => nav.evaluate((n) => {
    const a = n.querySelector('[aria-selected="true"]');
    const cs = getComputedStyle(n, '::after');
    const r = a.getBoundingClientRect();
    const t = n.getBoundingClientRect();
    return {
      /* the plate is drawn where the chosen tab is, at its width */
      at: Math.abs(parseFloat(n.style.getPropertyValue('--indicator-x')) - a.offsetLeft) < 0.5,
      wide: Math.abs(parseFloat(cs.width) - r.width) < 0.5,
      raised: cs.backgroundColor !== getComputedStyle(n).backgroundColor,
      inside: parseFloat(cs.top) > 0 && r.top > t.top && r.bottom < t.bottom,
    };
  });
  expect(await plate()).toEqual({ at: true, wide: true, raised: true, inside: true });
  /* each tab is as wide as its label, unlike a segmented control's equal options */
  const widths = await nav.locator('.tab-btn').evaluateAll((ts) => ts.map((t) => Math.round(t.getBoundingClientRect().width)));
  expect(new Set(widths).size).toBeGreaterThan(1);
  /* the arrows pass over the tab that is not ready, and the plate follows */
  await nav.locator('.tab-btn').nth(2).click();
  await page.keyboard.press('ArrowRight');
  await expect(nav.locator('.tab-btn[aria-selected="true"]')).toHaveText('Notes');
  await expect(page.locator('#doc-tbt-p5')).toBeVisible();
  await expect.poll(plate).toEqual({ at: true, wide: true, raised: true, inside: true });
  /* slightly rounded by default; the segmented control above rounds the ends fully */
  const radius = () => nav.evaluate((n) => parseFloat(getComputedStyle(n).borderTopLeftRadius));
  const rounded = await radius();
  expect(rounded).toBeGreaterThan(0);
  expect(rounded).toBeLessThan(16);
  await page.locator('#doc-tbt-corners button[value="pill"]').click();
  await expect(nav).toHaveClass(/tab-nav-track-pill/);
  expect(await radius()).toBeGreaterThan(100);
  /* narrowed, the track keeps its width to its space and scrolls */
  await page.locator('#tb-track .doc-resize').evaluate((f) => { f.style.width = '16rem'; });
  await expect.poll(() => nav.evaluate((n) => n.scrollWidth > n.clientWidth + 1 && n.getBoundingClientRect().width <= n.parentElement.getBoundingClientRect().width + 0.5)).toBe(true);
  await expect(nav).toHaveClass(/is-more-start|is-more-end/);
});

test('tabs: an icon before the label is sized to it, centered on it and in its color', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'tabs');
  /* the example's own tabs, not the Preview / HTML / JS tabs in its header */
  for (const sel of ['#tb-icons .doc-example-preview .tab-btn', '#tb-icons-pills .pill-btn', '#tb-icons-pills .tab-nav-quiet .tab-btn']) {
    const tabs = page.locator(sel);
    await tabs.first().scrollIntoViewIfNeeded();
    const n = await tabs.count();
    for (let i = 0; i < n; i++) {
      const m = await tabs.nth(i).evaluate((b) => {
        const icon = b.querySelector('.icon').getBoundingClientRect();
        const r = document.createRange();
        const text = [...b.childNodes].find((c) => c.nodeType === 3 && c.textContent.trim());
        r.selectNodeContents(text);
        const t = r.getBoundingClientRect();
        return {
          ratio: icon.height / parseFloat(getComputedStyle(b).fontSize),
          offset: Math.abs((icon.top + icon.bottom) / 2 - (t.top + t.bottom) / 2),
          before: icon.right <= t.left,
          color: getComputedStyle(b.querySelector('.icon')).backgroundColor === getComputedStyle(b).color,
        };
      });
      expect(m.ratio, sel).toBeCloseTo(1.25, 1);
      expect(m.offset, sel).toBeLessThan(2);
      expect(m.before && m.color, sel).toBe(true);
    }
  }
  /* the icon turns with the selection */
  const tabs = page.locator('#tb-icons .doc-example-preview .tab-btn');
  await tabs.nth(2).click();
  expect(await tabs.nth(2).evaluate((b) => getComputedStyle(b.querySelector('.icon')).backgroundColor === getComputedStyle(b).color)).toBe(true);
});

test('tabs: folder tabs join the chosen tab to the panel, quiet tabs draw a thin line, and tools at the end share the row or move above it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'tabs');
  const nav = page.locator('#doc-tbq-nav');
  await nav.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  /* folder: the chosen tab takes the panel's color, outlined and rounded on
     top, and reaches the strip's line; the others stop short of it, share
     the strip's color and have dividers between them, hidden beside the
     chosen tab; no sliding indicator */
  const folder = await nav.evaluate((n) => {
    const tabs = [...n.querySelectorAll('.tab-btn')];
    const sel = getComputedStyle(tabs[0]);
    const bar = n.closest('.tab-bar');
    const panel = getComputedStyle(document.getElementById('doc-tbq'));
    const barBottom = bar.getBoundingClientRect().bottom;
    return {
      fill: sel.backgroundColor === panel.backgroundColor,
      strip: getComputedStyle(bar).backgroundColor !== panel.backgroundColor,
      outline: sel.borderTopWidth === '1px' && sel.borderTopColor !== 'rgba(0, 0, 0, 0)' && sel.borderBottomWidth === '0px',
      rounded: parseFloat(sel.borderTopLeftRadius) > 0 && sel.borderBottomLeftRadius === '0px',
      reaches: Math.abs(tabs[0].getBoundingClientRect().bottom - barBottom) < 0.5,
      short: Math.abs(tabs[1].getBoundingClientRect().bottom - (barBottom - 1)) < 0.5,
      other: getComputedStyle(tabs[1]).backgroundColor === 'rgba(0, 0, 0, 0)',
      dividers: [1, 2, 3].map((i) => getComputedStyle(tabs[i], '::before').opacity),
      indicator: getComputedStyle(n, '::after').content,
      /* the outline curves out into the line at both bottom corners */
      curves: ['::before', '::after'].map((pe) => getComputedStyle(tabs[0], pe).backgroundImage.startsWith('radial-gradient')),
      /* the first tab sits flush at the strip's start, with no edge there */
      flush: Math.abs(tabs[0].getBoundingClientRect().left - n.getBoundingClientRect().left) < 0.5 && sel.borderLeftWidth === '0px',
    };
  });
  expect(folder).toEqual({ fill: true, strip: true, outline: true, rounded: true, reaches: true, short: true, other: true, dividers: ['0', '1', '1'], indicator: 'none', curves: [true, true], flush: true });
  /* pointing at another tab lights a rounded plate set inside it */
  await nav.locator('.tab-btn').nth(1).hover();
  await expect.poll(() => nav.evaluate((n) => {
    const cs = getComputedStyle(n.querySelectorAll('.tab-btn')[1]);
    return { plate: cs.boxShadow.includes('inset') && cs.boxShadow.includes('3px'), lit: cs.backgroundColor !== 'rgba(0, 0, 0, 0)' };
  })).toEqual({ plate: true, lit: true });
  /* a tab pointed at keeps the dividers at its sides, since its plate sits inside them */
  await nav.locator('.tab-btn').nth(2).hover();
  await page.waitForTimeout(300);
  expect(await nav.evaluate((n) => [2, 3].map((i) => getComputedStyle(n.querySelectorAll('.tab-btn')[i], '::before').opacity))).toEqual(['1', '1']);
  /* pointing at the chosen tab leaves both of its curves in place */
  await nav.locator('.tab-btn').nth(0).hover();
  await page.waitForTimeout(300);
  expect(await nav.evaluate((n) => ['::before', '::after'].map((pe) => getComputedStyle(n.querySelector('.tab-btn'), pe).opacity))).toEqual(['1', '1']);
  await page.mouse.move(0, 0);
  /* the switch turns them into quiet tabs: the chosen one in the text color,
     with a 1px line in the same color */
  await page.locator('#doc-tbq-style button[value="quiet"]').click();
  await expect(nav).toHaveClass(/tab-nav-quiet/);
  await expect(nav).not.toHaveClass(/tab-nav-folder/);
  const look = await nav.evaluate((n) => {
    const sel = n.querySelector('[aria-selected="true"]');
    const line = getComputedStyle(n, '::after');
    return { color: getComputedStyle(sel).color, text: getComputedStyle(document.body).color, line: line.backgroundColor, h: line.height, weight: getComputedStyle(sel).fontWeight };
  });
  expect(look.color).toBe(look.text);
  expect(look.line).toBe(look.text);
  expect(look.h).toBe('1px');
  expect(look.weight).toBe('400');
  /* one row: the tools sit at the end, and the tabs reach the bar's line */
  const row = await page.evaluate(() => {
    const b = document.querySelector('#doc-tbq .tab-bar').getBoundingClientRect();
    const n = document.getElementById('doc-tbq-nav').getBoundingClientRect();
    const t = document.querySelector('#doc-tbq .tab-bar-actions').getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(document.querySelector('#doc-tbq .tab-bar')).paddingRight);
    const line = parseFloat(getComputedStyle(document.querySelector('#doc-tbq .tab-bar')).borderBottomWidth);
    return { sameRow: Math.abs(n.top - t.top) < 2, atEnd: Math.abs(b.right - pad - t.right) < 1, navToLine: Math.abs(b.bottom - line - n.bottom) < 1 };
  });
  expect(row).toEqual({ sameRow: true, atEnd: true, navToLine: true });
  /* the tools come after the tabs in the tab order */
  await nav.locator('.tab-btn').first().focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#doc-tbq-filter')).toBeFocused();
  /* the filter and the person narrow the panel */
  await page.locator('#doc-tbq-filter').fill('exchange');
  await expect(page.locator('#doc-tbq-p1 li:not([hidden])')).toHaveCount(2);
  await page.locator('#doc-tbq-filter').fill('');
  await page.locator('#doc-tbq-who').selectOption('thomas');
  await expect(page.locator('#doc-tbq-p1 li:not([hidden])')).toHaveCount(2);
  await page.locator('#doc-tbq-filter').fill('zebra');
  await expect(page.locator('#doc-tbq-p1 .doc-tbq-none')).toBeVisible();
  /* maximize is a toggle that names its state; close leaves a way back */
  const before = await page.locator('#doc-tbq-p1').evaluate((p) => p.getBoundingClientRect().height);
  await page.locator('#doc-tbq-max').click();
  await expect(page.locator('#doc-tbq-max')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#doc-tbq-max')).toHaveAttribute('aria-label', 'Restore the panel size');
  expect(await page.locator('#doc-tbq-p1').evaluate((p) => p.getBoundingClientRect().height)).toBeGreaterThan(before);
  await page.locator('#doc-tbq-close').click();
  await expect(page.locator('#doc-tbq')).toBeHidden();
  await expect(page.locator('#doc-tbq-show')).toBeFocused();
  await page.locator('#doc-tbq-show').click();
  await expect(page.locator('#doc-tbq')).toBeVisible();
  await expect(page.locator('#doc-tbq-show')).toBeHidden();
  /* narrow: the tools move to a row above the tabs, which keep the line */
  await page.locator('#doc-tbq-style button[value="folder"]').click();
  await page.locator('#tb-panel .doc-resize').evaluate((f) => { f.style.width = '22rem'; });
  await expect.poll(() => page.evaluate(() => document.querySelector('#doc-tbq .tab-bar-actions').getBoundingClientRect().bottom <= document.getElementById('doc-tbq-nav').getBoundingClientRect().top + 1)).toBe(true);
  const kept = await page.evaluate(() => {
    const b = document.querySelector('#doc-tbq .tab-bar').getBoundingClientRect();
    return Math.abs(b.bottom - document.getElementById('doc-tbq-nav').getBoundingClientRect().bottom) < 1;
  });
  expect(kept).toBe(true);
  /* high contrast: a white strip, the chosen tab and the dividers outlined in black */
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'high-contrast'));
  await expect.poll(() => nav.evaluate((n) => {
    const bar = getComputedStyle(n.closest('.tab-bar'));
    return { strip: bar.backgroundColor, edge: getComputedStyle(n.querySelector('.tab-btn')).borderTopColor, divider: getComputedStyle(n.querySelectorAll('.tab-btn')[2], '::before').backgroundColor };
  })).toEqual({ strip: 'rgb(255, 255, 255)', edge: 'rgb(0, 0, 0)', divider: 'rgb(0, 0, 0)' });
});

/* ---------- Navigation: Pagination ---------- */

test('pagination: the buttons join into one bar by default, square numbers between rounded ends, and spaced keeps them apart', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'pagination');
  const look = await page.locator('#pg-basic .pagination').evaluate((nav) => {
    const kids = [...nav.children].map((k) => getComputedStyle(k));
    const one = nav.querySelector('[aria-label="Page 1"]').getBoundingClientRect();
    return {
      firstRadius: kids[0].borderTopLeftRadius,
      firstEnd: kids[0].borderTopRightRadius,
      middle: kids[2].borderTopLeftRadius,
      lastRadius: kids[kids.length - 1].borderBottomRightRadius,
      overlap: kids[1].marginLeft,
      square: Math.round(one.width) === Math.round(one.height),
      arrow: getComputedStyle(nav.querySelector('.page-prev'), '::before').maskImage.includes('m15 19-7-7 7-7'),
      label: nav.querySelector('.page-label').getBoundingClientRect().width > 20,
    };
  });
  expect(look.firstRadius).not.toBe('0px');
  expect(look.firstEnd).toBe('0px');
  expect(look.middle).toBe('0px');
  expect(look.lastRadius).not.toBe('0px');
  expect(look.overlap).toBe('-1px');
  expect(look.square).toBe(true);
  expect(look.arrow).toBe(true);
  expect(look.label).toBe(true);
  /* a disabled step is drawn in the disabled color, not faded */
  await expect(page.locator('#pg-basic .page-prev')).toHaveCSS('opacity', '1');
  /* spaced: apart, every cell rounded */
  const spaced = page.locator('#pg-spaced .pagination');
  await expect(spaced).toHaveCSS('column-gap', '4px');
  expect(await spaced.locator('.page-btn').nth(2).evaluate((b) => getComputedStyle(b).borderTopLeftRadius)).not.toBe('0px');
  /* links look like the buttons, and a step with nowhere to go is not a link */
  await expect(page.locator('#pg-links a.page-btn').first()).toHaveCSS('text-decoration-line', 'none');
  await expect(page.locator('#pg-links .page-prev')).toHaveAttribute('aria-disabled', 'true');
  /* the arrows turn around in right-to-left text */
  const flip = await page.locator('#pg-basic .page-next').evaluate((b) => {
    b.setAttribute('dir', 'rtl');
    const t = getComputedStyle(b, '::after').transform;
    b.removeAttribute('dir');
    return t;
  });
  expect(flip).toBe('matrix(-1, 0, 0, 1, 0, 0)');
});

test('pagination: data-pagination draws the bar, moves it on a click, fires page-change and keeps focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'pagination');
  const nav = page.locator('#doc-pg-live');
  const numbers = () => nav.locator('.page-btn:not(.page-prev):not(.page-next)').allTextContents();
  expect(await numbers()).toEqual(['1', '2', '10']);
  await expect(nav.locator('.page-ellipsis')).toHaveCount(1);
  await expect(nav.locator('.page-prev')).toBeDisabled();
  await expect(nav.locator('[aria-current="page"]')).toHaveAttribute('aria-label', 'Page 1');
  await nav.getByRole('button', { name: 'Page 2' }).click();
  await expect(page.locator('#doc-pg-info')).toHaveText('Showing 6 to 10 of 48 orders');
  await expect(nav.locator('[aria-current="page"]')).toHaveText('2');
  await expect(nav.getByRole('button', { name: 'Page 2' })).toBeFocused();
  await nav.locator('.page-next').click();
  await expect(page.locator('#doc-pg-info')).toHaveText('Showing 11 to 15 of 48 orders');
  expect(await numbers()).toEqual(['1', '2', '3', '4', '10']);
  await expect(nav.locator('.page-next')).toBeFocused();
  /* set() moves it from script without firing the event */
  await page.evaluate(() => WebziconUI.pagination.set(document.getElementById('doc-pg-live'), 10));
  await expect(nav.locator('.page-next')).toBeDisabled();
  expect(await numbers()).toEqual(['1', '9', '10']);
  await expect(page.locator('#doc-pg-info')).toHaveText('Showing 11 to 15 of 48 orders');
});

test('pagination: a narrow bar keeps only the arrows, drops its window, and never overflows a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'pagination');
  const nav = page.locator('#doc-pg-narrow');
  const numbers = () => nav.locator('.page-btn:not(.page-prev):not(.page-next)').allTextContents();
  expect(await numbers()).toEqual(['1', '6', '7', '8', '24']);
  await page.locator('#pg-narrow .doc-resize').evaluate((f) => { f.style.width = '18rem'; });
  await expect.poll(numbers).toEqual(['1', '7', '24']);
  const fit = await nav.evaluate((n) => ({ fits: n.scrollWidth <= n.clientWidth + 1, label: n.querySelector('.page-label').getBoundingClientRect().width }));
  expect(fit.fits).toBe(true);
  expect(fit.label).toBeLessThanOrEqual(1);
  await expect(nav.locator('.page-prev')).toHaveAccessibleName('Previous');
  /* on a phone, no bar on the page runs past its space */
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'pagination');
  const over = await page.evaluate(() => [...document.querySelectorAll('.pagination')]
    .filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.getAttribute('aria-label')));
  expect(over).toEqual([]);
});

/* ---------- Navigation: Stepper ---------- */

test('stepper: finished steps show a check, a step can need attention, and Back and Continue move the live example', async ({ page }) => {
  await gotoDoc(page, 'stepper');
  const marker = (sel) => page.locator(sel).evaluate((m) => ({ size: getComputedStyle(m).fontSize, glyph: getComputedStyle(m, '::before').maskImage }));
  /* a finished step's number gives way to a drawn check */
  const done = await marker('#st-labels .stepper-step:first-child .stepper-marker');
  expect(done.size).toBe('0px');
  expect(done.glyph).toContain('M5 12.5');
  /* an icon marker keeps its icon */
  expect(await page.locator('#st-styles .stepper-step.is-complete .stepper-marker .icon').first().isVisible()).toBe(true);
  /* .stepper-numbered keeps the numbers */
  const numbered = await page.locator('#st-labels .stepper').evaluate((s) => {
    s.classList.add('stepper-numbered');
    const m = s.querySelector('.stepper-marker');
    const r = [getComputedStyle(m).fontSize, getComputedStyle(m, '::before').content];
    s.classList.remove('stepper-numbered');
    return r;
  });
  expect(numbered[0]).not.toBe('0px');
  expect(numbered[1]).toBe('none');
  /* the error mark: an exclamation, a red label, hidden words, cleared by set() */
  const err = page.locator('#doc-st-error');
  expect((await marker('#doc-st-error .is-error .stepper-marker')).glyph).toContain('M12 5v8.5');
  await page.locator('#doc-st-fix').click();
  await expect(err.locator('.is-error')).toHaveCount(0);
  await expect(err.locator('.stepper-step').nth(1)).toHaveClass(/is-complete/);
  await expect(err.locator('.stepper-step').nth(1).locator('.sr-only')).toHaveText('Completed: ');
  await page.locator('#doc-st-fix').click();
  await expect(err.locator('.stepper-step').nth(1)).toHaveClass(/is-error/);
  await expect(err.locator('.stepper-step').nth(1).locator('.sr-only')).toHaveText('Needs attention: ');
  /* Back and Continue drive the live stepper */
  const live = page.locator('#doc-st-live');
  await page.locator('#doc-st-next').click();
  await expect(live.locator('[aria-current="step"]')).toContainText('Payment');
  await page.locator('#doc-st-back').click();
  await page.locator('#doc-st-back').click();
  await expect(live.locator('[aria-current="step"]')).toContainText('Customer');
  await expect(page.locator('#doc-st-back')).toBeDisabled();
  await expect(live.locator('.is-complete')).toHaveCount(0);
});

test('stepper: links back work only behind the current step, the vertical layout stands in a column, and a crowded row shows one label', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'stepper');
  const links = page.locator('#st-navigation .stepper');
  await expect(links.locator('a.stepper-label').first()).toHaveCSS('text-decoration-line', 'underline');
  await links.evaluate((s) => WebziconUI.stepper.set(s, 1));
  await expect(links.locator('a.stepper-label').nth(1)).toHaveAttribute('aria-disabled', 'true');
  await expect(links.locator('a.stepper-label').nth(1)).toHaveAttribute('tabindex', '-1');
  await links.evaluate((s) => WebziconUI.stepper.set(s, 3));
  await expect(links.locator('a.stepper-label').nth(1)).not.toHaveAttribute('aria-disabled', 'true');
  /* vertical: markers down one column, labels beside them, a line between */
  const v = await page.locator('#st-vertical .stepper').evaluate((s) => {
    const steps = [...s.querySelectorAll('.stepper-step')];
    const m = steps.map((st) => st.querySelector('.stepper-marker').getBoundingClientRect());
    const l = steps[0].querySelector('.stepper-label').getBoundingClientRect();
    return {
      sameColumn: new Set(m.map((r) => Math.round(r.left))).size === 1,
      descending: m[1].top > m[0].bottom,
      beside: l.left > m[0].right,
      line: getComputedStyle(steps[0], '::after').content,
      lastLine: getComputedStyle(steps[steps.length - 1], '::after').content,
    };
  });
  expect(v).toEqual({ sameColumn: true, descending: true, beside: true, line: '""', lastLine: 'none' });
  /* five steps in 20rem: only the current label shows, the rest stay for screen readers */
  const shown = () => page.locator('#doc-st-narrow .stepper-label').evaluateAll((ls) => ls.map((l) => l.getBoundingClientRect().width > 2));
  expect(await shown()).toEqual([true, true, true, true, true]);
  await page.locator('#st-narrow .doc-resize').evaluate((f) => { f.style.width = '20rem'; });
  await expect.poll(shown).toEqual([false, false, true, false, false]);
  /* four steps in the same width keep their labels */
  await page.locator('#st-narrow .doc-resize').evaluate((f) => { f.querySelector('.stepper-step:last-child').remove(); });
  await expect.poll(shown).toEqual([true, true, true, true]);
});

test('task list: the whole row is the link, hints sit under the name, and the live list counts and unlocks the last task', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'task-list');
  const live = page.locator('#doc-tl-live');
  /* the link's click area is the row: a click beside the badge follows it */
  const row = live.locator('.task-item').nth(2);
  const geo = await row.evaluate((li) => {
    const a = li.querySelector('a.task-name').getBoundingClientRect();
    const after = getComputedStyle(li.querySelector('a.task-name'), '::after');
    return { linkNarrow: a.width < li.getBoundingClientRect().width / 2, inset: after.position, describedBy: li.querySelector('a').getAttribute('aria-describedby') };
  });
  expect(geo).toEqual({ linkNarrow: true, inset: 'absolute', describedBy: 'doc-tl-s3' });
  await row.scrollIntoViewIfNeeded();
  const box = await row.boundingBox();
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2);
  await expect(live.locator('#doc-tl-s3')).toHaveText('In progress');
  /* a hint sits under its name, and the badge stays in the end column */
  const last = live.locator('.task-item').last();
  const hint = await last.evaluate((li) => {
    const n = li.querySelector('.task-name').getBoundingClientRect();
    const h = li.querySelector('.task-hint').getBoundingClientRect();
    const b = li.querySelector('.badge').getBoundingClientRect();
    return { under: h.top >= n.bottom - 1 && Math.abs(h.left - n.left) < 1, end: b.left > h.right };
  });
  expect(hint).toEqual({ under: true, end: true });
  await expect(last.locator('a')).toHaveCount(0);
  /* finish the first four: the count follows and the last task becomes a link */
  for (const i of [1, 2, 2, 3, 3]) await live.locator(`[data-task="${i}"]`).click();
  await expect(page.locator('#doc-tl-count')).toHaveText('4 of 5 tasks done. Everything is ready to launch.');
  await expect(last.locator('a.task-name')).toHaveText('Review and launch');
  await page.locator('#doc-tl-reset').click();
  await expect(page.locator('#doc-tl-count')).toContainText('1 of 5 tasks done.');
  /* status marks sit in a leading column: a check cut from a disc, a half fill, a dashed ring */
  const marks = await page.locator('#tl-marked .task-item').evaluateAll((rows) => rows.map((li) => {
    const m = getComputedStyle(li, '::before');
    const name = li.querySelector('.task-name').getBoundingClientRect();
    return { mask: m.maskImage !== 'none', fill: m.backgroundImage.startsWith('conic'), dashed: m.borderTopStyle === 'dashed', before: li.getBoundingClientRect().left + 30 < name.right && parseFloat(m.width) > 15 };
  }));
  expect(marks.map((m) => [m.mask, m.fill, m.dashed])).toEqual([[true, false, false], [true, false, false], [false, true, false], [false, false, false], [false, false, true]]);
  /* a checklist row ticks its box anywhere on the row, and the count follows */
  const checkRow = page.locator('#doc-tl-check .task-item').nth(3);
  await checkRow.scrollIntoViewIfNeeded();
  const cb = await checkRow.boundingBox();
  await page.mouse.click(cb.x + cb.width * 0.7, cb.y + cb.height / 2);
  await expect(checkRow.locator('.task-check')).toBeChecked();
  await expect(page.locator('#doc-tl-check-count')).toHaveText('3 of 6 checks done.');
});

test('in-page nav: a narrow layout folds the nav above the article, the button opens it, and the track follows right-to-left text', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'in-page-nav');
  const nav = page.locator('#doc-ip-nav');
  const toggle = nav.locator('.toc-toggle');
  /* wide: beside the article, the title shown and the button hidden */
  await expect(toggle).toBeHidden();
  await expect(nav.locator('.toc-title')).toBeVisible();
  const side = await page.locator('#ip-basic .toc-layout').evaluate((l) => {
    const a = l.querySelector('.doc-ip-panel').getBoundingClientRect();
    const n = l.querySelector('.toc-nav').getBoundingClientRect();
    return n.left > a.right;
  });
  expect(side).toBe(true);
  /* narrow: above the article, folded behind its button */
  await page.locator('#ip-basic .doc-resize').evaluate((f) => { f.style.width = '22rem'; });
  await expect(toggle).toBeVisible();
  await expect(nav.locator('.toc-body')).toBeHidden();
  const above = await page.locator('#ip-basic .toc-layout').evaluate((l) => l.querySelector('.toc-nav').getBoundingClientRect().bottom <= l.querySelector('.doc-ip-panel').getBoundingClientRect().top);
  expect(above).toBe(true);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.locator('.toc-body')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  /* following a link folds the list and focuses the heading */
  await toggle.click();
  await nav.getByRole('link', { name: 'Refunds', exact: true }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#doc-ip-article h2', { hasText: 'Refunds' })).toBeFocused();
  /* the options rebuild the same nav */
  await page.locator('#doc-ip-depth button[value="h2"]').click();
  await expect.poll(() => nav.locator('.toc-link').count()).toBe(8);
  /* rebuilding or following a link never scrolls the docs page itself */
  await page.locator('#ip-basic .doc-resize').evaluate((f) => { f.style.width = ''; });
  await page.locator('#doc-ip-ink').scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => (document.scrollingElement.scrollTop + (document.querySelector('.app-shell-workspace, main')?.scrollTop || 0)));
  await page.locator('#doc-ip-ink button[value="gradient"]').click();
  await page.locator('#doc-ip-progress').click({ force: true });
  await nav.getByRole('link', { name: 'Questions', exact: true }).click();
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => (document.scrollingElement.scrollTop + (document.querySelector('.app-shell-workspace, main')?.scrollTop || 0)));
  expect(Math.abs(after - before)).toBeLessThan(40);
  /* right to left: the track sits at the right edge of the list */
  const rtl = await page.locator('#ip-rtl .toc-nav').evaluate((n) => {
    const svg = n.querySelector('.toc-svg').getBoundingClientRect();
    const links = n.querySelector('.toc-links').getBoundingClientRect();
    return svg.right > links.right - 20;
  });
  expect(rtl).toBe(true);
});

test('tree view: type-ahead and * move through the tree, right-to-left trades the arrow keys, and children load on demand', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'tree-view');
  const tree = page.locator('#doc-tv-catalog');
  await tree.locator('.tree-item', { hasText: 'Furniture' }).focus();
  /* a letter jumps to the next item starting with it, again to the one after */
  await page.keyboard.press('s');
  await expect(tree.locator('.tree-item', { hasText: 'Stools' })).toBeFocused();
  await page.keyboard.press('s');
  await expect(tree.locator('.tree-item', { hasText: 'Storage' })).toBeFocused();
  /* * opens every group beside the current one */
  await page.keyboard.press('*');
  await expect(tree.locator('.tree-item', { hasText: 'Lighting' })).toHaveAttribute('aria-expanded', 'true');
  await expect(tree.locator('.tree-item', { hasText: 'Storage' })).toHaveAttribute('aria-expanded', 'true');
  /* choosing a leaf selects it and shows its details */
  await tree.locator('.tree-item', { hasText: 'Desk lamps' }).click();
  await expect(tree.locator('.tree-item', { hasText: 'Desk lamps' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#doc-tv-detail')).toContainText('37 products in stock.');
  await page.locator('#doc-tv-collapse').click();
  await expect(tree.locator('.tree-item[aria-expanded="true"]')).toHaveCount(0);
  /* right to left: Left opens, the closed arrow points left */
  const rtl = page.locator('#tv-rtl .tree');
  const lighting = rtl.locator('.tree-item', { hasText: 'Lighting' });
  expect(await lighting.evaluate((b) => getComputedStyle(b, '::before').transform)).toBe('matrix(-1, 0, 0, 1, 0, 0)');
  await lighting.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(lighting).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(lighting).toHaveAttribute('aria-expanded', 'false');
  /* indent guides line up with the arrow above them */
  const guide = await page.locator('#tv-lines .tree').evaluate((t) => {
    const arrow = t.querySelector('.tree-item');
    const a = arrow.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(arrow).paddingInlineStart);
    const group = arrow.parentElement.querySelector(':scope > ul').getBoundingClientRect();
    return Math.abs(group.left - (a.left + pad + 7)) < 1.5;
  });
  expect(guide).toBe(true);
  /* lazy: busy while loading, then the children arrive */
  const east = page.locator('#doc-tv-lazy .tree-item', { hasText: 'East warehouse' });
  await east.click();
  await expect(east).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#doc-tv-lazy .tree-item', { hasText: 'Aisle 2: Desks' })).toBeVisible();
  await expect(east).not.toHaveAttribute('aria-busy');
});

test('tree view: groups fade as they open, folders draw open, long names show in a tooltip, and open groups are remembered', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'tree-view');
  await page.evaluate(() => localStorage.removeItem('webzicon-ui-tree-docs-order-documents'));
  await gotoDoc(page, 'tree-view');
  const tree = page.locator('#tv-lines .tree');
  const contracts = tree.locator('.tree-item', { hasText: 'Contracts' });
  await contracts.scrollIntoViewIfNeeded();
  /* groups move on opacity and position only, and the closed one is gone */
  const group = contracts.locator('xpath=following-sibling::ul');
  expect(await group.evaluate((g) => getComputedStyle(g).transitionProperty)).toContain('opacity');
  await expect(group).toBeHidden();
  const icon = contracts.locator('.icon-folder');
  const closedIcon = await icon.evaluate((i) => getComputedStyle(i).getPropertyValue('--icon-image'));
  await contracts.click();
  await expect(group).toBeVisible();
  await expect.poll(() => group.evaluate((g) => getComputedStyle(g).opacity)).toBe('1');
  /* the closed folder now draws open */
  expect(await icon.evaluate((i) => getComputedStyle(i).getPropertyValue('--icon-image'))).not.toBe(closedIcon);
  /* a cut name shows whole in a tooltip; one that fits shows none */
  const long = tree.locator('.tree-item', { hasText: 'Supplier agreement' });
  const cut = await long.locator('.tree-label').evaluate((l) => l.scrollWidth > l.clientWidth);
  expect(cut).toBe(true);
  await long.hover();
  await expect(page.locator('.tooltip')).toHaveText(/Northeast Office Furniture Wholesale, 2026 to 2028\.pdf/);
  await tree.locator('.tree-item', { hasText: 'Price list.pdf' }).hover();
  await expect(page.locator('.tooltip')).toHaveCount(0);
  /* keyboard focus shows it too */
  await contracts.focus();
  await page.keyboard.press('ArrowDown');
  await expect(long).toBeFocused();
  await expect(page.locator('.tooltip')).toHaveText(/Northeast Office Furniture Wholesale/);
  /* reload: Contracts is still open, and Orders 2026 still open as it was */
  await gotoDoc(page, 'tree-view');
  await expect(page.locator('#tv-lines .tree-item', { hasText: 'Contracts' })).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#tv-lines .tree-item', { hasText: 'Contracts' }).click();
  await gotoDoc(page, 'tree-view');
  await expect(page.locator('#tv-lines .tree-item', { hasText: 'Contracts' })).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => localStorage.removeItem('webzicon-ui-tree-docs-order-documents'));
});

test('command palette: typed letters are marked, hints are keys, the footer names the keys, and the log records a choice', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'command-palette');
  await page.locator('#doc-cp-open').click();
  const panel = page.locator('.command-palette');
  await expect(page.locator('.command-palette-input')).toBeFocused();
  /* the focus line under the field, not a clipped ring */
  await expect(page.locator('.command-palette-input')).toHaveCSS('outline-style', 'none');
  const line = await page.locator('.command-palette-field').evaluate((f) => getComputedStyle(f).boxShadow);
  expect(line).toContain('inset');
  /* a sequence hint is two keys with "then" between */
  const orders = panel.locator('.command-palette-item', { hasText: 'All open and past orders' });
  await expect(orders.locator('.command-palette-hint .kbd-seq > kbd')).toHaveCount(2);
  /* "then" sits centered between the keys, across and up and down */
  const join = await orders.locator('.kbd-seq > kbd').nth(1).evaluate((k) => {
    const prev = k.previousElementSibling.getBoundingClientRect();
    const r = k.getBoundingClientRect();
    const before = getComputedStyle(k, '::before');
    /* its right edge sits that far from the key's padding edge, and the
       50% translate puts its center there */
    return { gapMid: (prev.right + r.left) / 2, center: r.right - 1 - parseFloat(before.right), translate: before.translate };
  });
  expect(join.translate).toBe('50% -50%');
  expect(Math.abs(join.center - join.gapMid)).toBeLessThan(1.5);
  await expect(panel.locator('.command-palette-footer')).toHaveAttribute('aria-hidden', 'true');
  await expect(panel.locator('.command-palette-footer kbd')).toHaveCount(4);
  /* typing marks the run in each label */
  await page.keyboard.type('or');
  await expect(panel.locator('.command-palette-label mark').first()).toHaveText(/or/i);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('rosa');
  const rosa = panel.locator('.command-palette-item').filter({ has: page.locator('.command-palette-label', { hasText: 'Rosa Delgado' }) });
  await expect(rosa).toBeVisible();
  await expect(rosa.locator('mark')).toHaveText('Rosa');
  await page.keyboard.press('Enter');
  await expect(panel).toBeHidden();
  await expect(page.locator('#doc-cp-log li').first()).toHaveText('customer:rosa-delgado from "rosa"');
  /* its trigger and log sit side by side, not under Confirmation Panel's layout */
  expect(await page.locator('.doc-pal-split').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
});

test('links: the back link draws its chevron, hugs its words with the focus ring, and external links show a box with an arrow', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await gotoDoc(page, 'links');
  const back = page.locator('#links .back-link').nth(1);
  const before = await back.evaluate((a) => {
    const cs = getComputedStyle(a, '::before');
    return { content: cs.content, mask: cs.maskImage || cs.webkitMaskImage };
  });
  /* a drawn chevron with no text of its own, so the underline runs under the words only */
  expect(before.content).not.toContain('‹');
  expect(before.mask).toContain('svg');
  await back.hover();
  await expect(back).toHaveCSS('text-decoration-line', 'underline');
  /* keyboard focus: the ring, around the link alone, in the hover color without the underline */
  await page.mouse.move(0, 0);
  /* focused from the keyboard (WebKit, like Safari, leaves links out of the
     Tab order unless the person turns them on, so a key press and then focus) */
  await page.keyboard.press('Shift');
  await back.focus();
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS('outline-style', 'solid');
  await expect(back).toHaveCSS('text-decoration-line', 'none');
  const widths = await back.evaluate((a) => [a.getBoundingClientRect().width, a.parentElement.getBoundingClientRect().width]);
  expect(widths[0]).toBeLessThan(widths[1] / 2);
  /* the chevron turns around in right-to-left text */
  expect(await back.evaluate((a) => { a.dir = 'rtl'; return getComputedStyle(a, '::before').transform; })).toBe('matrix(-1, 0, 0, 1, 0, 0)');
  /* leaving in the same tab: an arrow alone; opening a new tab: the arrow leaving a box */
  const marks = await page.locator('#lk-external .link-external').evaluateAll((as) => as.map((a) => [a.target, getComputedStyle(a, '::after').maskImage || getComputedStyle(a, '::after').webkitMaskImage]));
  expect(marks[0][0]).toBe('');
  expect(marks[0][1]).toContain('m4.5 19.5 15-15');
  expect(marks[1][0]).toBe('_blank');
  expect(marks[1][1]).toContain('M13.5 6H5.25');
});

test('links: a download link shows its mark and size, the back link example goes and returns, and data-external-links marks what leaves the site', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoDoc(page, 'links');
  /* download: a tray with an arrow after the words, the type and size quieter */
  const dl = page.locator('#lk-download .link-download').first();
  expect(await dl.evaluate((a) => getComputedStyle(a, '::after').maskImage || getComputedStyle(a, '::after').webkitMaskImage)).toContain('M3 16.5v2.25');
  await expect(dl).toHaveAttribute('download', /\.csv$/);
  const meta = await dl.locator('.link-meta').evaluate((m) => [getComputedStyle(m).color, getComputedStyle(m.parentElement).color]);
  expect(meta[0]).not.toBe(meta[1]);
  /* the back link: open an order, then back to the list with focus on the order */
  const first = page.locator('#doc-lk-list [data-order]').first();
  await first.click();
  await expect(page.locator('#doc-lk-list')).toBeHidden();
  await expect(page.locator('#doc-lk-order-title')).toBeFocused();
  await page.locator('#doc-lk-back').click();
  await expect(page.locator('#doc-lk-order')).toBeHidden();
  await expect(first).toBeFocused();
  /* the article: only the link that leaves the site is marked, with its hidden words */
  const article = page.locator('#doc-lk-article');
  const marks = () => article.evaluate((a) => [...a.querySelectorAll('a')].map((x) => [x.classList.contains('link-external'), (x.querySelector('.sr-only') || {}).textContent || '']));
  expect(await marks()).toEqual([[false, ''], [true, ' (external site)'], [false, '']]);
  /* a link added later is marked once the script runs again */
  await page.locator('#doc-lk-add').click();
  expect((await marks())[3]).toEqual([true, ' (external site)']);
  /* new-tab: a target and rel="noopener" too */
  const nt = await page.evaluate(() => {
    const box = document.createElement('div');
    box.setAttribute('data-external-links', 'new-tab');
    box.innerHTML = '<a href="https://example.com/a">A</a><a href="/docs/links">B</a>';
    document.querySelector('#lk-auto .doc-example-preview').appendChild(box);
    WebziconUI.init(box);
    const [a, b] = box.querySelectorAll('a');
    const out = [a.target, a.rel, a.textContent, b.className, b.target];
    box.remove();
    return out;
  });
  expect(nt).toEqual(['_blank', 'noopener', 'A (opens in new tab)', '', '']);
});

test('keyboard shortcuts: sequences and single keys run, never while typing, and single keys can be turned off', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'shortcuts');
  const view = page.locator('#doc-sc-view');
  const current = page.locator('#doc-sc-list [aria-current="true"] .list-group-title');
  await page.locator('#sc-basic .doc-section-desc').first().click();
  /* G then C, then J twice */
  await page.keyboard.press('g');
  await page.keyboard.press('c');
  await expect(view).toHaveText('Customers');
  await page.keyboard.press('j');
  await page.keyboard.press('j');
  await expect(current).toHaveText('Sana Chowdhury');
  await page.keyboard.press('k');
  await expect(current).toHaveText('Daniel Bishop');
  /* / goes to the search, and there N is only a letter */
  await page.keyboard.press('/');
  await expect(page.locator('#doc-sc-search')).toBeFocused();
  await page.keyboard.press('n');
  await expect(page.locator('#doc-sc-search')).toHaveValue('n');
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.locator('#doc-sc-search').fill('');
  await page.locator('#sc-basic .doc-section-desc').first().click();
  /* N runs outside a field */
  await page.keyboard.press('n');
  await expect(page.locator('.toast').filter({ hasText: 'New order WZ-2026-0048 started.' })).toHaveCount(1);
  /* the reference: wide, two columns, a filter, the switch and a drawn close */
  await page.keyboard.press('?');
  const dialog = page.locator('.modal.shortcuts-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveClass(/modal-lg/);
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const cols = await dialog.locator('.shortcuts-group').evaluateAll((gs) => new Set(gs.map((g) => Math.round(g.getBoundingClientRect().left))).size);
  expect(cols).toBe(2);
  await dialog.locator('.shortcuts-filter').fill('order');
  await expect(dialog.locator('.shortcuts-row:visible')).toHaveCount(2);
  await expect(dialog.locator('.shortcuts-group:visible .shortcuts-group-title')).toHaveText(['Navigation', 'Orders']);
  await dialog.locator('.shortcuts-filter').fill('zzz');
  await expect(dialog.locator('.shortcuts-empty')).toBeVisible();
  await dialog.locator('.shortcuts-filter').fill('');
  /* turning single keys off from the reference: dimmed, remembered, and J does nothing */
  await dialog.locator('.shortcuts-footer .switch').click();
  await expect(dialog).toHaveClass(/is-single-off/);
  expect(await page.evaluate(() => localStorage.getItem('webzicon-ui-shortcuts-single-keys'))).toBe('off');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('#doc-sc-single')).not.toBeChecked();
  await page.locator('#sc-basic .doc-section-desc').first().click();
  await page.keyboard.press('j');
  await expect(current).toHaveText('Daniel Bishop');
  await page.keyboard.press('?');
  await expect(dialog).toBeHidden();
  /* a combination still opens it */
  await page.keyboard.press('Control+/');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  /* the page's switch turns them back on */
  await page.locator('#sc-single .switch').click();
  await expect.poll(() => page.evaluate(() => WebziconUI.shortcuts.singleKeys())).toBe(true);
  await page.locator('#sc-basic .doc-section-desc').first().click();
  await page.keyboard.press('j');
  await expect(current).toHaveText('Sana Chowdhury');
});

test('back to top: inside a panel it sticks to the panel, scrolls it back and focuses the start, and takes positions, progress and up-only reveal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'back-to-top');
  const frame = page.locator('#doc-bt-frame');
  const btn = page.locator('#doc-bt-btn');
  await frame.scrollIntoViewIfNeeded();
  await expect(btn).toHaveClass(/is-contained/);
  await expect(btn).toBeHidden();
  await frame.evaluate((f) => { f.scrollTop = 400; });
  await expect(btn).toBeVisible();
  /* it sits in the panel, at its bottom center */
  const place = async () => page.evaluate(() => {
    const f = document.getElementById('doc-bt-frame').getBoundingClientRect();
    const b = document.getElementById('doc-bt-btn').getBoundingClientRect();
    return { inside: b.bottom <= f.bottom + 1 && b.top >= f.top, center: Math.abs((b.left + b.right) / 2 - (f.left + f.right) / 2) < 4, end: f.right - b.right < 40 };
  });
  expect(await place()).toMatchObject({ inside: true, center: true });
  /* End moves it to the end corner */
  await page.locator('#doc-bt-pos button[value="back-to-top-end"]').click();
  await expect(btn).toHaveClass(/back-to-top-end/);
  expect(await place()).toMatchObject({ inside: true, end: true });
  /* progress: a share of the way down, drawn as a conic edge */
  await page.locator('#bt-basic .switch').first().click();
  await expect(btn).toHaveClass(/back-to-top-progress/);
  const prog = await btn.evaluate((b) => [parseFloat(b.style.getPropertyValue('--back-to-top-progress')), getComputedStyle(b, '::before').backgroundImage]);
  expect(prog[0]).toBeGreaterThan(0);
  expect(prog[0]).toBeLessThan(1);
  expect(prog[1]).toContain('conic-gradient');
  /* pressing it scrolls the panel back and focuses the guide's heading */
  await btn.click();
  await expect.poll(() => frame.evaluate((f) => f.scrollTop)).toBe(0);
  await expect(page.locator('#doc-bt-start')).toBeFocused();
  /* only when scrolling up: hidden going down, shown coming back up */
  await page.locator('#bt-basic .switch').nth(1).click();
  await expect(btn).toHaveAttribute('data-back-to-top-reveal', 'up');
  await page.locator('#doc-bt-start').blur();
  await frame.evaluate((f) => { f.scrollTop = 500; });
  await page.waitForTimeout(150);
  await expect(btn).toBeHidden();
  await frame.evaluate((f) => { f.scrollTop = 300; });
  await expect(btn).toBeVisible();
});

test('back to top: an up-only button stays hidden at the end of its panel, though hiding it shortens the panel', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'back-to-top');
  const frame = page.locator('#doc-bt-frame');
  const btn = page.locator('#doc-bt-btn');
  await frame.scrollIntoViewIfNeeded();
  await page.locator('#bt-basic .switch').nth(1).click();
  await expect(btn).toHaveAttribute('data-back-to-top-reveal', 'up');
  /* finished transitions, so the hidden button really leaves the layout */
  const settle = () => page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  /* down, then a little up: shown, and the panel now scrolls further.
     The progress reaching 1 says the library has seen the scroll. */
  const progress = () => btn.evaluate((b) => b.style.getPropertyValue('--back-to-top-progress'));
  await frame.evaluate((f) => { f.scrollTop = f.scrollHeight; });
  await expect.poll(progress).toBe('1');
  await expect(btn).toHaveClass(/\bhidden\b/);
  await settle();
  await frame.evaluate((f) => { f.scrollTop -= 40; });
  await expect(btn).not.toHaveClass(/\bhidden\b/);
  await settle();
  const shownEnd = await frame.evaluate((f) => f.scrollHeight - f.clientHeight);
  /* down to that end: it hides, the panel shortens and the browser pulls
     the position back, which is not the reader scrolling up */
  await frame.evaluate((f) => { f.scrollTop = f.scrollHeight; });
  await expect(btn).toHaveClass(/\bhidden\b/);
  await settle();
  await expect.poll(() => frame.evaluate((f) => f.scrollHeight - f.clientHeight)).toBeLessThan(shownEnd);
  await page.waitForTimeout(300);
  await settle();
  await expect(btn).toHaveClass(/\bhidden\b/);
  await expect(btn).toBeHidden();
});

test('toasts: each tone draws its icon, a toast changes in place, a repeat counts up, four at most, and the time-left bar pauses', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'toasts');
  const region = page.locator('.toast-region:not(.toast-region-contained)');
  for (const v of ['info', 'success', 'warning', 'danger']) await page.locator(`#doc-toast-tones [data-variant="${v}"]`).click();
  await expect(region.locator('.toast')).toHaveCount(4);
  /* an icon per tone, a drawn close, and the edge on the start side */
  expect(await region.locator('.toast').evaluateAll((ts) => ts.map((t) => [!!t.querySelector('svg.toast-icon'), !!t.querySelector('.toast-dismiss svg'), getComputedStyle(t).borderInlineStartWidth]))).toEqual(Array(4).fill([true, true, '3px']));
  await expect(region.locator('.toast').last()).toHaveAttribute('role', 'alert');
  /* a fifth sends the oldest away */
  await page.locator('#doc-toast-titled').click();
  await expect.poll(() => region.locator('.toast:not(.is-dismissing)').count()).toBe(4);
  await expect(region.locator('.toast')).not.toContainText(['queued for packing']);
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  /* the same message counts up instead of stacking */
  await page.locator('#doc-toast-copy').click();
  await page.locator('#doc-toast-copy').click();
  await expect(region.locator('.toast')).toHaveCount(1);
  await expect(region.locator('.toast-count')).toHaveText('×2');
  await expect(region.locator('.toast .sr-only')).toHaveText(' (shown 2 times)');
  /* the time left: a bar that pauses while the pointer is on the toast */
  await page.locator('#doc-toast-timer').click();
  const timed = region.locator('.toast', { hasText: 'marked as packed' });
  await expect(timed.locator('.toast-timer')).toHaveCount(1);
  await timed.hover();
  await expect(timed).toHaveClass(/is-paused/);
  expect(await timed.locator('.toast-timer').evaluate((b) => getComputedStyle(b).animationPlayState)).toBe('paused');
  await page.mouse.move(0, 0);
  await expect(timed).not.toHaveClass(/is-paused/);
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  /* update(): one toast that turns from the work into its outcome */
  await page.locator('#doc-toast-send').click();
  const sending = region.locator('.toast');
  await expect(sending).toContainText('Sending invoice');
  await expect(sending.locator('.toast-dismiss')).toHaveCount(0);
  await expect(sending).toContainText('24 invoices sent to customers.', { timeout: 6000 });
  await expect(region.locator('.toast')).toHaveCount(1);
  await expect(sending).toHaveClass(/toast-success/);
  await expect(sending.locator('.toast-title')).toHaveCount(0);
  await expect(sending.locator('.toast-dismiss')).toHaveCount(1);
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  /* promise(): a failure turns red and stays */
  await page.locator('#doc-toast-fail').click();
  const charge = region.locator('.toast');
  await expect(charge).toContainText('Charging the card');
  await expect(charge).toContainText('Charge failed: the card was declined.');
  await expect(charge).toHaveClass(/toast-danger/);
  await expect(charge).toHaveAttribute('role', 'alert');
  /* Undo runs and closes */
  await page.locator('#doc-toast-archive').click();
  await expect(page.locator('#doc-toast-order')).toHaveClass(/is-archived/);
  await region.locator('.toast-action', { hasText: 'Undo' }).click();
  await expect(page.locator('#doc-toast-order')).not.toHaveClass(/is-archived/);
  await expect(region.locator('.toast', { hasText: 'restored' })).toHaveCount(1);
});

test('progress: the upload fills its bar and label, the export slides before it measures, and the rings fill clockwise', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'spinner-progress');
  /* the label row: name at the start, value at the end */
  const row = await page.locator('#sp-progress .progress-label').evaluate((r) => [getComputedStyle(r).display, getComputedStyle(r).justifyContent]);
  expect(row).toEqual(['flex', 'space-between']);
  await page.locator('#doc-sp-upload').click();
  await expect(page.locator('#doc-sp-upload-status')).toHaveText('Invoice uploaded.', { timeout: 8000 });
  await expect(page.locator('#doc-sp-bar')).toHaveAttribute('aria-valuenow', '100');
  await expect(page.locator('#doc-sp-value')).toHaveText('100%');
  /* indeterminate: no value, a sliding segment, then a measured bar */
  await page.locator('#doc-sp-export-go').click();
  const exp = page.locator('#doc-sp-export');
  await expect(exp).toHaveClass(/progress-indeterminate/);
  expect(await exp.getAttribute('aria-valuenow')).toBeNull();
  expect(await exp.locator('.progress-fill').evaluate((f) => getComputedStyle(f).animationName)).toBe('progress-indeterminate');
  await expect(page.locator('#doc-sp-export-value')).toHaveText('238 orders exported', { timeout: 8000 });
  await expect(exp).not.toHaveClass(/progress-indeterminate/);
  /* the rings: a conic fill from the value, sizes from the classes */
  const rings = page.locator('#doc-sp-rings .progress-ring');
  expect(await rings.evaluateAll((rs) => rs.map((r) => Math.round(r.getBoundingClientRect().width)))).toEqual([24, 48, 72]);
  await page.locator('#doc-sp-pack').click();
  await expect(rings.first()).toHaveAttribute('aria-valuenow', '60');
  await expect.poll(() => rings.nth(1).evaluate((r) => getComputedStyle(r, '::before').backgroundImage)).toContain('conic-gradient');
  await expect.poll(() => rings.nth(1).evaluate((r) => parseFloat(getComputedStyle(r).getPropertyValue('--progress-ring-at')))).toBe(60);
  await expect(rings.nth(1).locator('.progress-ring-value')).toHaveText('60%');
  await expect(rings.first().locator('.progress-ring-value')).toBeHidden();
});

test('loading overlay: waits before it shows, fades in, makes what it covers inert, and takes a cancel and a progress bar', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'loading-overlay');
  const host = page.locator('#doc-lo-host');
  /* a quick refresh: busy at once, but no overlay ever shows */
  await page.locator('#doc-lo-fast').click();
  await expect(host).toHaveAttribute('aria-busy', 'true');
  await expect(host.locator('.loading-overlay')).toHaveCount(0);
  await expect(page.locator('#doc-lo-status')).toHaveText('Refreshed: 19 orders today.');
  await expect(host.locator('.loading-overlay')).toHaveCount(0);
  await expect(host).not.toHaveAttribute('aria-busy');
  /* a slow one: the overlay after the delay, fading in, the content inert */
  await page.locator('#doc-lo-slow').click();
  await expect(host.locator('.loading-overlay')).toHaveCount(1);
  expect(await host.locator('.loading-overlay').evaluate((o) => getComputedStyle(o).animationName)).toBe('loading-in');
  expect(await host.evaluate((h) => [...h.children].map((c) => c.classList.contains('loading-overlay') ? 'overlay' : c.inert))).toEqual([true, true, 'overlay']);
  await expect(page.locator('#doc-lo-status')).toHaveText('Refreshed: 20 orders today.');
  await expect(host.locator('.loading-overlay')).toHaveCount(0);
  expect(await host.evaluate((h) => [...h.children].some((c) => c.inert))).toBe(false);
  /* the export: focus inside moves to Stop, the bar and text move, Stop lifts it */
  await host.locator('.card-footer a').focus();
  await page.locator('#doc-lo-export').click();
  const stop = host.locator('.loading-cancel');
  await expect(stop).toHaveText('Stop export');
  await expect(host.locator('.loading-progress')).toHaveAttribute('role', 'progressbar');
  await expect(host.locator('.loading-message')).toContainText('Exporting');
  await expect.poll(() => host.locator('.loading-progress').getAttribute('aria-valuenow')).not.toBe('0');
  await stop.click();
  await expect(page.locator('#doc-lo-status')).toContainText('Export stopped at');
  await expect(host.locator('.loading-overlay')).toHaveCount(0);
  /* focus that was inside comes back when the overlay lifts */
  await host.locator('.card-footer a').focus();
  await page.evaluate(() => WebziconUI.loading.show(document.getElementById('doc-lo-host'), { text: 'Checking', delay: 0, cancel() {} }));
  await expect(host.locator('.loading-cancel')).toBeFocused();
  await page.evaluate(() => WebziconUI.loading.hide(document.getElementById('doc-lo-host')));
  await expect(host.locator('.card-footer a')).toBeFocused();
});

test('skeletons: lines keep the spacing of text, the band sweeps at 45 degrees, and the card that loads keeps its size and fades in', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'skeletons');
  const slot = page.locator('#doc-sk-slot');
  await expect(slot).toHaveAttribute('aria-busy', 'true');
  const before = await slot.evaluate((s) => s.getBoundingClientRect().height);
  /* the band: one 135-degree gradient fixed to the window, so every shape
     shows its own part of the same band */
  const band = await page.locator('#doc-sk-skeleton .skeleton-image').evaluate((e) => {
    const cs = getComputedStyle(e);
    return [cs.backgroundImage.includes('135deg'), cs.backgroundAttachment, cs.animationName];
  });
  expect(band).toEqual([true, 'fixed', 'skeleton-sweep']);
  /* two shapes at the same moment carry the same band position */
  const pos = await page.locator('#doc-sk-skeleton .skeleton').evaluateAll((es) => [...new Set(es.map((e) => getComputedStyle(e).backgroundPositionX))].length);
  expect(pos).toBe(1);
  /* lines one text line apart, and widths that vary in .skeleton-lines */
  const lines = await page.locator('#sk-lines .skeleton-lines').evaluate((box) => {
    const ls = [...box.querySelectorAll('.skeleton-text')].map((l) => l.getBoundingClientRect());
    const lh = parseFloat(getComputedStyle(box).lineHeight);
    return { pitch: Math.round(ls[1].top - ls[0].top) === Math.round(lh), widths: new Set(ls.map((r) => Math.round(r.width))).size, lastShort: ls[4].width < ls[0].width * 0.7 };
  });
  expect(lines).toEqual({ pitch: true, widths: 5, lastShort: true });
  /* the title stands farther from the first line than the lines from each other */
  const gaps = await page.locator('#sk-lines .doc-sk-para').evaluate((box) => {
    const t = box.querySelector('.skeleton-title').getBoundingClientRect();
    const ls = [...box.querySelectorAll('.skeleton-text')].map((l) => l.getBoundingClientRect());
    return { title: ls[0].top - t.bottom, line: ls[1].top - ls[0].bottom };
  });
  expect(gaps.title).toBeGreaterThan(gaps.line);
  /* the card arrives the same size, fading in, and the region is no longer busy */
  await expect(slot.locator('.doc-sk-card.skeleton-reveal')).toHaveCount(1, { timeout: 5000 });
  expect(await slot.locator('.skeleton-reveal').evaluate((c) => getComputedStyle(c).animationName)).toBe('skeleton-reveal');
  await expect(slot).not.toHaveAttribute('aria-busy');
  expect(Math.abs((await slot.evaluate((s) => s.getBoundingClientRect().height)) - before)).toBeLessThan(1);
  /* Reload brings the skeleton back, and the card again */
  await page.locator('#doc-sk-reload').click();
  await expect(page.locator('#doc-sk-skeleton')).toBeVisible();
  await expect(slot.locator('.skeleton-reveal')).toHaveCount(1, { timeout: 5000 });
  /* right to left, the band sweeps the other way */
  expect(await page.locator('#sk-lines .skeleton-text').first().evaluate((e) => { e.dir = 'rtl'; return getComputedStyle(e).animationDirection; })).toBe('reverse');
});

/* ---------- Media Frame ---------- */

test('media frame: the viewer swaps an image, a wide image, a PDF and a file with no preview without the card moving', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'media-frame');
  const measure = () => page.evaluate(() => {
    const r = (sel) => document.querySelector(sel).getBoundingClientRect();
    return { frame: Math.round(r('#doc-mf-frame').height), card: Math.round(r('#doc-mf-shown').height), next: Math.round(r('#mf-when').top + scrollY) };
  });
  const first = await measure();
  const kinds = { photo: 'IMG', lamp: 'IMG', invoice: 'IFRAME', labels: 'DIV' };
  for (const [file, tag] of Object.entries(kinds)) {
    await page.locator(`[data-mf-file="${file}"]`).click();
    await expect(page.locator(`[data-mf-file="${file}"]`)).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('[data-mf-file][aria-current]')).toHaveCount(1);
    expect(await page.locator('#doc-mf-frame > *').evaluate((c) => c.tagName)).toBe(tag);
    expect(await measure(), file).toEqual(first);
  }
  /* the file with no preview says so and offers the download inside the frame */
  await expect(page.locator('#doc-mf-frame .empty-title')).toHaveText('No preview for ZIP files');
  await expect(page.locator('#doc-mf-frame .btn')).toHaveText('Download');
  /* the PDF is named for screen readers */
  await page.locator('[data-mf-file="invoice"]').click();
  await expect(page.locator('#doc-mf-frame iframe')).toHaveAttribute('title', /Invoice WZ-INV-2026-0051/);
});

test('media frame: a frame never grows past the screen, and an empty state inside it is padded and never cut off', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await gotoDoc(page, 'media-frame');
  const frame = await page.locator('#doc-mf-frame').evaluate((f) => ({ h: f.getBoundingClientRect().height, max: getComputedStyle(f).maxBlockSize }));
  expect(frame.h).toBeLessThanOrEqual(360 * 0.85 + 1);
  await page.setViewportSize({ width: 1440, height: 900 });
  const empty = await page.locator('#mf-states .media-frame .empty-state').evaluate((e) => {
    const f = e.parentElement.getBoundingClientRect();
    const r = e.getBoundingClientRect();
    return {
      pad: parseFloat(getComputedStyle(e).paddingTop), inside: r.top >= f.top - 0.5 && r.bottom <= f.bottom + 0.5, scrolls: getComputedStyle(e).overflowY,
      /* it fits this frame with no scrollbar, and spans it, so any scrollbar a shorter one needs sits at the frame's edge */
      overflow: e.scrollHeight - e.clientHeight, width: Math.round(r.width) - Math.round(e.parentElement.clientWidth),
      /* the docs' own paragraph rule leaves the library's empty state alone */
      titleTop: getComputedStyle(e.querySelector('.empty-title')).marginTop,
    };
  });
  expect(empty.overflow).toBe(0);
  expect(empty.width).toBe(0);
  expect(empty.titleTop).toBe('0px');
  expect(empty.pad).toBeLessThanOrEqual(24);
  expect(empty.pad).toBeGreaterThan(0);
  expect(empty.inside).toBe(true);
  expect(empty.scrolls).toBe('auto');
  /* the spinner is announced */
  await expect(page.locator('#mf-states .media-frame .spinner')).toHaveAttribute('role', 'status');
});

test('media frame: directly in a card it runs flush to the edges, and inside the card body it keeps its own border', async ({ page }) => {
  await gotoDoc(page, 'media-frame');
  const [flush, inner] = await page.locator('#mf-card .media-frame').evaluateAll((frames) => frames.map((f) => {
    const card = f.closest('.card').getBoundingClientRect();
    const r = f.getBoundingClientRect();
    return { border: getComputedStyle(f).borderTopWidth, edges: Math.round(r.left - card.left) + Math.round(card.right - r.right), radius: getComputedStyle(f).borderTopLeftRadius };
  }));
  expect(flush.border).toBe('0px');
  expect(flush.edges).toBeLessThanOrEqual(2);
  expect(inner.border).toBe('1px');
  expect(inner.edges).toBeGreaterThan(16);
  expect(inner.radius).not.toBe('0px');
});

/* ---------- Alerts ---------- */

test('alerts: each tone draws its own icon on the first line, and an own icon or --alert-icon: none replaces it', async ({ page }) => {
  await gotoDoc(page, 'alerts');
  const tones = await page.locator('#alert-variants .alert').evaluateAll((alerts) => alerts.map((a) => {
    const icon = getComputedStyle(a, '::before');
    const text = a.firstElementChild;
    const lh = parseFloat(getComputedStyle(text).lineHeight);
    const top = text.getBoundingClientRect().top;
    const iconTop = a.getBoundingClientRect().top + parseFloat(getComputedStyle(a).paddingTop) + parseFloat(icon.marginTop);
    return { mask: icon.maskImage, display: icon.display, offset: (iconTop + parseFloat(icon.height) / 2) - (top + lh / 2) };
  }));
  expect(tones).toHaveLength(5);
  for (const t of tones) {
    expect(t.display).toBe('block');
    expect(t.mask).toContain('svg');
    expect(Math.abs(t.offset)).toBeLessThanOrEqual(1);
  }
  expect(new Set(tones.map((t) => t.mask)).size).toBe(5);
  const replaced = await page.evaluate(() => {
    const host = document.querySelector('#alert-variants .doc-example-preview');
    const own = document.createElement('div');
    own.className = 'alert alert-info';
    const icon = document.createElement('span');
    icon.className = 'icon icon-package';
    const text = document.createElement('div');
    text.textContent = 'Own icon';
    own.append(icon, text);
    const none = document.createElement('div');
    none.className = 'alert alert-info';
    none.style.setProperty('--alert-icon', 'none');
    none.append(document.createElement('div'));
    host.append(own, none);
    const out = [getComputedStyle(own, '::before').display, getComputedStyle(none, '::before').display];
    own.remove();
    none.remove();
    return out;
  });
  expect(replaced).toEqual(['none', 'none']);
});

test('alerts: an alert with no tone draws no icon, and a tone of your own draws its glyph with readable text in every theme', async ({ page }) => {
  await gotoDoc(page, 'alerts');
  /* no tone, no glyph: nothing is generated (this used to be a solid square) */
  const plain = await page.evaluate(() => {
    const host = document.querySelector('#alert-variants .doc-example-preview');
    const a = document.createElement('div');
    a.className = 'alert';
    a.append(document.createElement('div'));
    host.append(a);
    const content = getComputedStyle(a, '::before').content;
    a.remove();
    return content;
  });
  expect(plain).toBe('none');
  /* the neutral tone and the page's own holiday tone draw their glyphs, and
     the glyph image itself is pushed out of the clipped box */
  const glyphs = await page.locator('.alert-neutral, .alert-holiday').evaluateAll((alerts) => alerts.map((a) => {
    const s = getComputedStyle(a, '::before');
    return { content: s.content, mask: s.maskImage || s.webkitMaskImage, overflow: s.overflowX, indent: s.textIndent };
  }));
  expect(glyphs).toHaveLength(5); /* neutral, the holiday notice and its three corners */
  for (const g of glyphs) {
    expect(g.content).toContain('svg');
    expect(g.mask).toContain('svg');
    expect(g.overflow).toBe('hidden');
    expect(parseFloat(g.indent)).toBeGreaterThanOrEqual(40);
  }
  /* text against its background, the background laid over what is behind it */
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const ratios = await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      const rgba = (c) => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
      const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
      const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const ground = (el) => { const chain = []; for (let e = el; e; e = e.parentElement) chain.push(rgba(getComputedStyle(e).backgroundColor)); let c = [255, 255, 255]; for (const layer of chain.reverse()) c = over(layer, c); return c; };
      return [...document.querySelectorAll('.alert-neutral, .alert-holiday')].map((a) => {
        const fg = over(rgba(getComputedStyle(a).color), ground(a));
        const bg = ground(a);
        const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
      });
    }, theme);
    for (const r of ratios) expect(r, `${theme} contrast`).toBeGreaterThanOrEqual(4.5);
  }
});

test('alerts: the close button is a drawn 24px target, and the accent edge follows the text direction', async ({ page }) => {
  await gotoDoc(page, 'alerts');
  const close = await page.locator('#alert-dismiss .alert-dismiss').first().evaluate((b) => {
    const r = b.getBoundingClientRect();
    return { w: r.width, h: r.height, mask: getComputedStyle(b, '::before').maskImage, text: b.textContent };
  });
  expect(close.w).toBeGreaterThanOrEqual(24);
  expect(close.h).toBeGreaterThanOrEqual(24);
  expect(close.mask).toContain('svg');
  expect(close.text).toBe('');
  const edges = await page.evaluate(() => {
    const host = document.querySelector('#alert-variants .doc-example-preview');
    const read = (dir) => {
      const a = document.createElement('div');
      a.className = 'alert alert-info';
      a.dir = dir;
      a.style.setProperty('--alert-accent-width', '4px');
      a.append(document.createElement('div'));
      host.append(a);
      const cs = getComputedStyle(a);
      const out = { left: cs.borderLeftWidth, right: cs.borderRightWidth };
      a.remove();
      return out;
    };
    return { ltr: read('ltr'), rtl: read('rtl') };
  });
  expect(edges.ltr).toEqual({ left: '4px', right: '1px' });
  expect(edges.rtl).toEqual({ left: '1px', right: '4px' });
});

test('alerts: dismissing fires webzicon:alert-dismiss, moves focus on, and can be stopped or sent elsewhere', async ({ page }) => {
  await gotoDoc(page, 'alerts');
  const first = page.locator('#doc-al-dismiss .alert-dismiss').first();
  await first.focus();
  await page.keyboard.press('Enter');
  /* focus went to the next thing to tab to: the second alert's close button */
  await expect(page.locator('#doc-al-dismiss .alert')).toHaveCount(1);
  await expect(page.locator('#doc-al-dismiss .alert-dismiss')).toBeFocused();
  await expect(page.locator('#doc-al-dismissed')).toContainText('Dismissed: Your changes to WZ-2026-0051 were saved.');
  /* a canceled dismissal leaves the alert where it is */
  await page.evaluate(() => document.getElementById('doc-al-dismiss').addEventListener('webzicon:alert-dismiss', (e) => e.preventDefault(), { once: true }));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await expect(page.locator('#doc-al-dismiss .alert')).toHaveCount(1);
  /* data-dismiss-return names where focus goes instead */
  await page.locator('#doc-al-dismiss .alert').evaluate((a) => a.setAttribute('data-dismiss-return', '#doc-al-save'));
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-al-dismiss .alert')).toHaveCount(0);
  await expect(page.locator('#doc-al-save')).toBeFocused();
});

test('callout: the edge and its corners follow the text direction, and the shape knobs take effect', async ({ page }) => {
  await gotoDoc(page, 'callout');
  const read = await page.evaluate(() => {
    const host = document.querySelector('#co-shape .doc-example-preview');
    const probe = (dir, style) => {
      const c = document.createElement('div');
      c.className = 'callout callout-info';
      c.dir = dir;
      if (style) c.setAttribute('style', style);
      c.textContent = 'Probe';
      host.append(c);
      const s = getComputedStyle(c);
      const out = {
        left: s.borderLeftWidth, right: s.borderRightWidth, top: s.borderTopWidth,
        tl: s.borderTopLeftRadius, tr: s.borderTopRightRadius, bl: s.borderBottomLeftRadius, br: s.borderBottomRightRadius,
        color: s.borderLeftColor, rightColor: s.borderRightColor,
      };
      c.remove();
      return out;
    };
    return {
      ltr: probe('ltr'),
      rtl: probe('rtl'),
      square: probe('ltr', '--callout-radius: 0'),
      round: probe('ltr', '--callout-start-radius: 6px; --callout-radius: 20px'),
      thin: probe('ltr', '--callout-accent-width: 0'),
      tone: probe('ltr', '--callout-info-accent: rgb(1, 2, 3)'),
    };
  });
  expect(read.ltr).toMatchObject({ left: '4px', right: '0px', top: '0px', tl: '0px', bl: '0px', tr: '10px', br: '10px' });
  expect(read.rtl).toMatchObject({ left: '0px', right: '4px', tl: '10px', bl: '10px', tr: '0px', br: '0px' });
  expect(read.square).toMatchObject({ tr: '0px', br: '0px' });
  expect(read.round).toMatchObject({ tl: '6px', bl: '6px', tr: '20px', br: '20px' });
  expect(read.thin.left).toBe('0px');
  expect(read.tone.color).toBe('rgb(1, 2, 3)');
});

test('callout: an icon sits on the first line beside the title, and paragraphs and lists keep the callout color', async ({ page }) => {
  await gotoDoc(page, 'callout');
  const icons = await page.locator('#co-icon .callout').evaluateAll((all) => all.map((c) => {
    const icon = c.querySelector(':scope > .icon').getBoundingClientRect();
    const title = c.querySelector('.callout-title');
    const lh = parseFloat(getComputedStyle(title).lineHeight);
    const top = title.getBoundingClientRect().top;
    return { display: getComputedStyle(c).display, offset: (icon.top + icon.height / 2) - (top + lh / 2), before: icon.right <= title.getBoundingClientRect().left };
  }));
  expect(icons).toHaveLength(2);
  for (const i of icons) {
    expect(i.display).toBe('flex');
    expect(Math.abs(i.offset)).toBeLessThanOrEqual(1);
    expect(i.before).toBe(true);
  }
  const content = await page.locator('#co-content .callout').evaluate((c) => {
    const s = (el) => getComputedStyle(el);
    const li = c.querySelectorAll('li');
    return {
      color: s(c).color, p: s(c.querySelector('p')).color, li: s(li[0]).color,
      gap: li[1].getBoundingClientRect().top - li[0].getBoundingClientRect().bottom,
      lastMargin: s(c.querySelector('p')).marginBottom,
    };
  });
  expect(content.p).toBe(content.color);
  expect(content.li).toBe(content.color);
  expect(content.gap).toBeGreaterThan(0);
  expect(content.lastMargin).toBe('0px');
});

test('callout: closing a tip fires webzicon:callout-dismiss, moves focus on, and the close button is a drawn 24px target', async ({ page }) => {
  await gotoDoc(page, 'callout');
  const close = await page.locator('#doc-co-dismiss .callout-dismiss').first().evaluate((b) => {
    const r = b.getBoundingClientRect();
    return { w: r.width, h: r.height, mask: getComputedStyle(b, '::before').maskImage, text: b.textContent };
  });
  expect(close.w).toBeGreaterThanOrEqual(24);
  expect(close.h).toBeGreaterThanOrEqual(24);
  expect(close.mask).toContain('svg');
  expect(close.text).toBe('');
  await page.locator('#doc-co-dismiss .callout-dismiss').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-co-dismiss .callout')).toHaveCount(1);
  await expect(page.locator('#doc-co-dismiss .callout-dismiss')).toBeFocused();
  await expect(page.locator('#doc-co-dismissed')).toContainText('Dismissed: New: bulk price edits.');
});

test('site banner: on a phone a sentence and its link wrap as one paragraph, and the text stays centered beside the close button', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'site-banner');
  const flow = await page.locator('#sb-variants .site-banner').first().evaluate((b) => {
    const a = b.querySelector('a');
    const text = document.createRange();
    text.selectNodeContents(b);
    const lines = [...text.getClientRects()].map((r) => Math.round(r.top));
    return { display: getComputedStyle(b).display, link: getComputedStyle(a).display, lines: new Set(lines).size, align: getComputedStyle(b).textAlign };
  });
  expect(flow.display).toBe('block');
  expect(flow.link).toBe('inline');
  expect(flow.lines).toBeGreaterThan(1);
  expect(flow.align).toBe('center');
  await page.setViewportSize({ width: 1440, height: 900 });
  const centered = await page.locator('#doc-sb-dismiss .site-banner').evaluate((b) => {
    const btn = b.querySelector('.banner-dismiss');
    const words = document.createRange();
    words.setStartBefore(b.firstChild);
    words.setEndBefore(btn);
    const r = words.getBoundingClientRect();
    const box = b.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    return { offset: (r.left + r.right) / 2 - (box.left + box.right) / 2, end: box.right - br.right, w: br.width, h: br.height, mask: getComputedStyle(btn, '::before').maskImage };
  });
  /* the icon sits in front of the words, so allow for half its width */
  expect(Math.abs(centered.offset)).toBeLessThanOrEqual(16);
  expect(centered.end).toBeLessThanOrEqual(12);
  expect(centered.w).toBeGreaterThanOrEqual(24);
  expect(centered.h).toBeGreaterThanOrEqual(24);
  expect(centered.mask).toContain('svg');
});

test('site banner: each tone draws its own icon on the first line, an own icon replaces it, and the close button follows the text direction', async ({ page }) => {
  await gotoDoc(page, 'site-banner');
  const tones = await page.locator('#sb-variants .site-banner').evaluateAll((all) => all.map((b) => {
    const s = getComputedStyle(b, '::before');
    return { content: s.content, display: s.display };
  }));
  expect(tones).toHaveLength(3);
  for (const t of tones) {
    expect(t.content).toContain('svg');
    expect(t.display).toBe('inline-block');
  }
  expect(new Set(tones.map((t) => t.content)).size).toBe(3);
  const own = await page.locator('#sb-align .site-banner').evaluateAll((all) => all.map((b) => {
    const icon = b.querySelector(':scope > .icon');
    const out = { before: getComputedStyle(b, '::before').display, align: getComputedStyle(b).textAlign };
    if (icon) {
      const lh = parseFloat(getComputedStyle(b).lineHeight);
      const top = b.getBoundingClientRect().top + parseFloat(getComputedStyle(b).paddingTop);
      const r = icon.getBoundingClientRect();
      out.offset = (r.top + r.height / 2) - (top + lh / 2);
    }
    return out;
  }));
  expect(own[0].align).toBe('start');
  expect(own[1].before).toBe('none');
  expect(Math.abs(own[1].offset)).toBeLessThanOrEqual(1);
  expect(own[2].before).toBe('none');
  const sides = await page.locator('#doc-sb-dismiss .site-banner').evaluate((b) => {
    const read = () => {
      const box = b.getBoundingClientRect();
      const r = b.querySelector('.banner-dismiss').getBoundingClientRect();
      return { start: r.left - box.left, end: box.right - r.right };
    };
    const ltr = read();
    b.dir = 'rtl';
    const rtl = read();
    b.removeAttribute('dir');
    return { ltr, rtl };
  });
  expect(sides.ltr.end).toBeLessThan(sides.ltr.start);
  expect(sides.rtl.start).toBeLessThan(sides.rtl.end);
});

test('site banner: closing fires webzicon:site-banner-dismiss and moves focus on, and the offline banner shows while offline', async ({ page, context }) => {
  await gotoDoc(page, 'site-banner');
  await page.locator('#doc-sb-dismiss .banner-dismiss').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-sb-dismiss .site-banner')).toHaveCount(0);
  /* the next thing to tab to: the next example's view switch */
  await expect(page.locator('#sb-offline .doc-example-view .tab-btn[data-view="preview"]')).toBeFocused();
  await expect(page.locator('#doc-sb-dismissed')).toContainText('Dismissed: holiday-hours-2026.');
  const banner = page.locator('#doc-sb-offline');
  await expect(banner).toHaveAttribute('role', 'status');
  await expect(banner).toBeHidden();
  await page.locator('#doc-sb-offline-toggle').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-sb-offline-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(banner).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(banner).toBeHidden();
  /* the real thing: the browser reports the connection dropped */
  await context.setOffline(true);
  await expect(banner).toBeVisible();
  await context.setOffline(false);
  await expect(banner).toBeHidden();
});

test('confirmation panel: success and neutral panels read at 4.5:1 in every theme, and the title grows with the panel', async ({ page }) => {
  await gotoDoc(page, 'confirmation-panel');
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const ratios = await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      const rgba = (c) => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
      const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
      const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const ground = (el) => { const chain = []; for (let e = el; e; e = e.parentElement) chain.push(rgba(getComputedStyle(e).backgroundColor)); let c = [255, 255, 255]; for (const layer of chain.reverse()) c = over(layer, c); return c; };
      return [...document.querySelectorAll('.confirm-panel-body')].map((b) => {
        const bg = ground(b);
        const fg = over(rgba(getComputedStyle(b).color), bg);
        const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
        return { neutral: b.closest('.confirm-panel').classList.contains('confirm-panel-neutral'), ratio: (hi + 0.05) / (lo + 0.05) };
      });
    }, theme);
    expect(ratios.some((r) => r.neutral)).toBe(true);
    for (const r of ratios) expect(r.ratio, `${theme} ${r.neutral ? 'neutral' : 'success'}`).toBeGreaterThanOrEqual(4.5);
  }
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  /* in rem, since the page's root size itself scales on a large screen */
  const size = (sel) => page.locator(sel).evaluate((t) => parseFloat(getComputedStyle(t).fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize));
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await size('#cp-icon .confirm-panel-title')).toBeCloseTo(1.5, 2);
  await page.setViewportSize({ width: 2560, height: 1000 });
  expect(await size('#cp-icon .confirm-panel-title')).toBeCloseTo(1.875, 2);
});

test('confirmation panel: the reference stays on one line on a phone, and the panel keeps a frame in print and in forced colors', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'confirmation-panel');
  const ref = await page.locator('#doc-cp-ref').evaluate((r) => {
    const range = document.createRange();
    range.selectNodeContents(r);
    return { lines: new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size, wrap: getComputedStyle(r.parentElement).whiteSpace };
  });
  expect(ref).toEqual({ lines: 1, wrap: 'nowrap' });
  await page.emulateMedia({ media: 'print' });
  const printed = await page.locator('#cp-basic .confirm-panel').evaluate((p) => {
    const s = getComputedStyle(p);
    return { bg: s.backgroundColor, color: s.color, border: s.borderTopWidth };
  });
  expect(printed).toEqual({ bg: 'rgba(0, 0, 0, 0)', color: 'rgb(0, 0, 0)', border: '2px' });
  await page.emulateMedia({ media: 'screen' });
  if (browserName === 'chromium') {
    await page.emulateMedia({ forcedColors: 'active' });
    expect(await page.locator('#cp-basic .confirm-panel').evaluate((p) => getComputedStyle(p).borderTopWidth)).toBe('2px');
    await page.emulateMedia({ forcedColors: 'none' });
  }
});

test('confirmation panel: in a single-page flow the panel replaces the form and focus moves to its title', async ({ page }) => {
  await gotoDoc(page, 'confirmation-panel');
  await page.locator('#doc-cp-form button').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-cp-form')).toBeHidden();
  await expect(page.locator('#doc-cp-done-title')).toBeFocused();
  await expect(page.locator('#doc-cp-done-title')).toHaveAttribute('tabindex', '-1');
  await page.locator('#doc-cp-again').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-cp-form button')).toBeFocused();
  await expect(page.locator('#doc-cp-done')).toBeHidden();
});

/* ---------- Prose ---------- */

test('prose: paragraphs take the prose size and color, the block starts and ends flush, and headings clear a top bar', async ({ page }) => {
  await gotoDoc(page, 'prose');
  const r = await page.evaluate(() => {
    const cs = (e) => getComputedStyle(e);
    const basic = document.querySelector('#pr-basic .prose');
    const p = basic.querySelector('p');
    const ruled = document.querySelector('#pr-bordered .prose');
    const rem = parseFloat(cs(document.documentElement).fontSize);
    return {
      pSize: cs(p).fontSize, articleSize: cs(basic).fontSize,
      pColor: cs(p).color, articleColor: cs(basic).color,
      lastEnd: cs(basic.lastElementChild).marginBottom,
      firstStart: cs(ruled.firstElementChild).marginTop,
      scroll: parseFloat(cs(document.getElementById('doc-pr-start')).scrollMarginTop) / rem,
    };
  });
  expect(r.pSize).toBe(r.articleSize);
  expect(r.pColor).toBe(r.articleColor);
  expect(r.lastEnd).toBe('0px');
  expect(r.firstStart).toBe('0px');
  expect(r.scroll).toBeCloseTo(4.5, 2);
});

test('prose: the quote edge, list indent and table headers follow the text direction', async ({ page }) => {
  await gotoDoc(page, 'prose');
  const r = await page.locator('#pr-elements .prose').evaluate((a) => {
    a.setAttribute('dir', 'rtl');
    const cs = (sel) => getComputedStyle(a.querySelector(sel));
    return {
      quoteRight: cs('blockquote').borderRightWidth, quoteLeft: cs('blockquote').borderLeftWidth,
      listRight: cs('ol').paddingRight, listLeft: cs('ol').paddingLeft,
      th: cs('th').textAlign,
    };
  });
  expect(r.quoteRight).toBe('4px');
  expect(r.quoteLeft).toBe('0px');
  expect(parseFloat(r.listRight)).toBeGreaterThan(0);
  expect(r.listLeft).toBe('0px');
  expect(['start', 'right']).toContain(r.th);
});

test('prose: task-list boxes are drawn at full strength in every theme, and a second line hangs under the words', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'prose');
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const r = await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
      const boxes = [...document.querySelectorAll('#pr-tasks .prose li > input')];
      const open = boxes.find((b) => !b.checked);
      const done = boxes.find((b) => b.checked);
      const ground = (el) => { for (let e = el.parentElement; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return rgb(c); } return [255, 255, 255]; };
      return {
        open: ratio(rgb(getComputedStyle(open).borderTopColor), ground(open)),
        done: ratio(rgb(getComputedStyle(done).borderTopColor), ground(done)),
        opacity: getComputedStyle(open).opacity,
      };
    }, theme);
    expect(r.open, `${theme} unchecked border`).toBeGreaterThanOrEqual(3);
    expect(r.done, `${theme} checked edge`).toBeGreaterThanOrEqual(3);
    expect(r.opacity).toBe('1');
  }
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  /* the first item wraps on a phone: both lines start at the same place */
  const lines = await page.locator('#pr-tasks .prose li').first().evaluate((li) => {
    const range = document.createRange();
    range.selectNodeContents(li);
    const box = li.querySelector('input').getBoundingClientRect();
    const text = [...range.getClientRects()].filter((x) => x.width > 0 && x.left > box.right);
    return { starts: [...new Set(text.map((x) => Math.round(x.left)))], tops: new Set(text.map((x) => Math.round(x.top))).size };
  });
  expect(lines.tops).toBeGreaterThan(1);
  expect(lines.starts).toHaveLength(1);
  if (browserName === 'chromium') {
    await page.emulateMedia({ forcedColors: 'active' });
    expect(await page.locator('#pr-tasks .prose li > input').first().evaluate((b) => getComputedStyle(b).appearance)).toBe('auto');
    await page.emulateMedia({ forcedColors: 'none' });
  }
});

test('prose: a spec ID stays on one line, an image keeps its shape, and the measure demo switches the reading width', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'prose');
  const id = await page.locator('#pr-bordered td').first().evaluate((td) => {
    const range = document.createRange();
    range.selectNodeContents(td);
    return new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size;
  });
  expect(id).toBe(1);
  const img = await page.locator('#pr-elements .prose img').evaluate((i) => {
    i.closest('figure').style.width = '80px';
    const r = i.getBoundingClientRect();
    return r.height / r.width;
  });
  expect(img).toBeCloseTo(1, 2);

  await page.setViewportSize({ width: 1920, height: 1000 });
  const article = page.locator('#doc-pr-measured');
  const width = () => article.evaluate((a) => a.getBoundingClientRect().width / parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(await width()).toBeCloseTo(42, 1);
  await page.locator('#pr-measure .segmented-option', { hasText: 'This site' }).click();
  const site = await width();
  expect(site).toBeGreaterThan(42);
  await page.locator('#pr-measure .segmented-option', { hasText: 'Full width' }).click();
  await expect(article).toHaveClass(/prose-full/);
  expect(await width()).toBeGreaterThan(site);
});

test('alerts: a save that fails adds a role="alert" message, and focus stays on the button', async ({ page }) => {
  await gotoDoc(page, 'alerts');
  const save = page.locator('#doc-al-save');
  /* from the keyboard, since Safari doesn't focus a button it clicks */
  await save.focus();
  await page.keyboard.press('Enter');
  const failed = page.locator('#doc-al-live .alert');
  await expect(failed).toHaveAttribute('role', 'alert');
  await expect(failed).toHaveClass(/alert-danger/);
  await expect(save).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-al-live .alert')).toHaveAttribute('role', 'status');
  await expect(page.locator('#doc-al-live .alert')).toHaveCount(1);
});

/* ---------- Button group ---------- */

test('a button group joins a menu member, parts filled buttons with a gap, and follows the text direction', async ({ page }) => {
  await gotoDoc(page, 'button-group');
  /* a menu at the end takes the end corners and shares the seam */
  const more = await page.locator('#doc-bg-more').evaluate((g) => {
    const dup = g.children[1].getBoundingClientRect();
    const trig = g.querySelector('.menu-trigger');
    const cs = getComputedStyle(trig);
    return { overlap: Math.round((dup.right - trig.getBoundingClientRect().left) * 10) / 10, start: cs.borderTopLeftRadius, end: cs.borderTopRightRadius };
  });
  expect(more.overlap).toBe(1);
  expect(more.start).toBe('0px');
  expect(more.end).not.toBe('0px');
  /* filled buttons part with a 1px gap */
  const gap = await page.locator('#doc-bg-styles .btn-group').first().evaluate((g) => {
    const [a, b] = g.querySelectorAll('.btn');
    return Math.round((b.getBoundingClientRect().left - a.getBoundingClientRect().right) * 10) / 10;
  });
  expect(gap).toBe(1);
  /* right to left: the round corners stay on the outside, and the radio pill starts at the right */
  const rtl = await page.evaluate(async () => {
    const host = document.querySelector('#bg-actions .doc-example-preview');
    host.insertAdjacentHTML('beforeend', '<div id="rtl-probe" dir="rtl"><div class="btn-group" role="group" aria-label="x"><button class="btn btn-outline">A</button><button class="btn btn-outline">B</button></div>'
      + '<div class="segmented" role="radiogroup" aria-label="y"><label class="segmented-option"><input type="radio" name="rp" checked><span class="segmented-label">A</span></label><label class="segmented-option"><input type="radio" name="rp"><span class="segmented-label">B</span></label></div></div>');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const [first, second] = document.querySelectorAll('#rtl-probe .btn');
    const seg = document.querySelector('#rtl-probe .segmented');
    const firstOpt = seg.querySelector('.segmented-option').getBoundingClientRect();
    const segBox = seg.getBoundingClientRect();
    return {
      firstRight: getComputedStyle(first).borderTopRightRadius !== '0px',
      firstLeft: getComputedStyle(first).borderTopLeftRadius,
      seam: Math.round(first.getBoundingClientRect().left - second.getBoundingClientRect().right),
      /* the first option sits at the right, and the pill's transform moves it nowhere */
      firstAtRight: firstOpt.right > segBox.left + segBox.width / 2,
      pillMoved: getComputedStyle(seg, '::before').transform,
    };
  });
  expect(rtl).toEqual({ firstRight: true, firstLeft: '0px', seam: -1, firstAtRight: true, pillMoved: 'matrix(1, 0, 0, 1, 0, 0)' });
  /* and the second option's pill moves toward the left */
  const moved = await page.evaluate(async () => {
    const radios = document.querySelectorAll('#rtl-probe input');
    radios[1].checked = true;
    const seg = document.querySelector('#rtl-probe .segmented');
    seg.style.setProperty('--duration-base', '0ms');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return new DOMMatrix(getComputedStyle(seg, '::before').transform).m41;
  });
  expect(moved).toBeLessThan(0);
});

test('both kinds of segmented control share a default button height and text size', async ({ page }) => {
  await gotoDoc(page, 'button-group');
  const sizes = await page.locator('#bg-corners').evaluate((s) => {
    const btn = s.querySelector('.btn-group .btn');
    const seg = s.querySelector('.segmented');
    return {
      heights: Math.abs(btn.getBoundingClientRect().height - seg.getBoundingClientRect().height) < 0.5,
      fonts: [getComputedStyle(btn).fontSize, getComputedStyle(seg.querySelector('.segmented-option')).fontSize],
    };
  });
  expect(sizes.heights).toBe(true);
  expect(sizes.fonts[0]).toBe(sizes.fonts[1]);
});

test('on a phone a block group shares its row and a wide group scrolls inside itself', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'button-group');
  const geo = await page.evaluate(() => {
    const block = document.getElementById('doc-bg-block');
    const wide = document.getElementById('doc-bg-wide');
    const frame = block.closest('.doc-phone-frame');
    const ws = [...block.children].map((b) => b.getBoundingClientRect().width);
    const fcs = getComputedStyle(frame);
    const inner = frame.clientWidth - parseFloat(fcs.paddingLeft) - parseFloat(fcs.paddingRight);
    const span = block.lastElementChild.getBoundingClientRect().right - block.firstElementChild.getBoundingClientRect().left;
    return {
      equal: Math.max(...ws) - Math.min(...ws) <= 1,
      fills: Math.abs(span - inner) < 2,
      wideScrolls: wide.scrollWidth > wide.clientWidth,
      page: document.documentElement.scrollWidth,
    };
  });
  expect(geo).toEqual({ equal: true, fills: true, wideScrolls: true, page: 375 });
  /* focusing the last option scrolls it into view, with room for its ring */
  const year = page.locator('#doc-bg-wide .btn', { hasText: 'Year' });
  await year.focus();
  const seen = await year.evaluate((b) => {
    const g = b.parentElement.getBoundingClientRect();
    const r = b.getBoundingClientRect();
    return r.right + 3 <= g.right + 0.5 && r.top - 3 >= g.top - 0.5;
  });
  expect(seen).toBe(true);
});

test('button group docs: density, list or grid, and the date filter act on real orders', async ({ page }) => {
  await gotoDoc(page, 'button-group');
  const density = page.locator('#doc-bg-density');
  await page.locator('#doc-bg-seg .btn', { hasText: 'Compact' }).click();
  await expect(density).toHaveClass(/table-compact/);
  await page.locator('#doc-bg-seg .btn', { hasText: 'Comfortable' }).click();
  await expect(density).not.toHaveClass(/table-compact/);

  await page.locator('#doc-bg-view').getByRole('button', { name: 'Grid' }).click();
  await expect(page.locator('#doc-bg-orders')).toHaveClass(/auto-grid/);

  const rows = page.locator('#doc-bg-filter-table tbody tr:not([hidden])');
  const count = page.locator('#doc-bg-filter-count');
  await expect(rows).toHaveCount(3);
  await page.locator('#doc-bg-filter .btn', { hasText: '30 days' }).click();
  await expect(rows).toHaveCount(5);
  await expect(count).toHaveText('5 orders in the last 30 days');
  await page.locator('#doc-bg-filter .btn', { hasText: 'All time' }).click();
  await expect(rows).toHaveCount(6);
  await expect(count).toHaveText('6 orders in all');

  await page.locator('#doc-bg-export .btn', { hasText: 'Excel' }).click();
  await expect(page.locator('.toast', { hasText: 'Exporting 10 orders as Excel.' })).toBeVisible();
});

test('button group docs: short titles, no hand-written attribute block, and every class described', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'button-group');
  await expect(page.locator('#bg-a11y pre')).toHaveCount(0);
  await expect(page.locator('#button-group .doc-example-title', { hasText: 'Try it' })).toHaveCount(0);
  const lines = await page.locator('#button-group .doc-example-title').evaluateAll((ts) => ts.map((t) => {
    const lh = parseFloat(getComputedStyle(t).lineHeight) || 16;
    return Math.round(t.getBoundingClientRect().height / lh);
  }));
  expect(Math.max(...lines)).toBeLessThanOrEqual(2);
  const row = (c) => page.locator(`tr:has(td code:text-is("${c}"))`).first();
  for (const c of ['.btn-group', '.btn-group-block', '.segmented', '.segmented-option']) {
    await expect(row(c)).not.toContainText('Not yet described');
  }
});

/* ---------- Buttons ---------- */

test('.btn-block fills its row on a phone and wraps a long label instead of widening the page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'buttons');
  const geo = await page.locator('#doc-btn-phone').evaluate((box) => {
    const [ship, print] = box.querySelectorAll('.btn-block');
    const inner = box.getBoundingClientRect().width;
    const lh = parseFloat(getComputedStyle(print).lineHeight);
    return {
      fills: [ship, print].every((b) => Math.abs(b.getBoundingClientRect().width - inner) < 1),
      wraps: print.scrollWidth <= print.clientWidth && print.getBoundingClientRect().height > lh * 2,
      page: document.documentElement.scrollWidth,
    };
  });
  expect(geo).toEqual({ fills: true, wraps: true, page: 375 });
});

test('buttons docs: a busy button stops a second press and an aria-disabled one stays focusable', async ({ page }) => {
  await gotoDoc(page, 'buttons');
  const save = page.locator('#doc-btn-save');
  const status = page.locator('#doc-btn-status');
  await save.click();
  await expect(save).toHaveAttribute('aria-busy', 'true');
  await expect(status).toHaveText('Saving order WZ-2026-0047…');
  /* the leading icon gives way to the spinner, and the label stays */
  const busy = await save.evaluate((b) => ({
    icon: getComputedStyle(b.querySelector('.icon')).display,
    spinner: getComputedStyle(b, '::before').content,
    events: getComputedStyle(b).pointerEvents,
  }));
  expect(busy).toEqual({ icon: 'none', spinner: '""', events: 'none' });
  await expect(save).not.toHaveAttribute('aria-busy', /.*/, { timeout: 4000 });
  await expect(status).toHaveText('Order WZ-2026-0047 saved.');

  const ship = page.locator('#doc-btn-ship');
  /* keyboard focus, from the button before it: a tooltip answers Tab, not a script's focus() */
  await save.focus();
  await page.keyboard.press('Tab');
  await expect(ship).toBeFocused();
  await expect(page.locator('[role="tooltip"]')).toContainText('tracking number');
  await expect(page.locator('[role="tooltip"]')).toBeVisible();
});

test('buttons docs: the order footer asks before canceling, and Show archived reveals archived orders', async ({ page }) => {
  await gotoDoc(page, 'buttons');
  await page.locator('#doc-btn-footer .btn', { hasText: 'Mark shipped' }).click();
  await expect(page.locator('.toast', { hasText: 'WZ-2026-0047 marked shipped' })).toBeVisible();
  await page.locator('#doc-btn-footer .btn', { hasText: 'Cancel order' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Cancel WZ-2026-0047?');
  await dialog.getByRole('button', { name: 'Keep it' }).click();
  await expect(dialog).toBeHidden();

  const rows = page.locator('#doc-btn-archived-table tbody tr:not([hidden])');
  await expect(rows).toHaveCount(3);
  await page.locator('#doc-btn-archived').click();
  await expect(rows).toHaveCount(5);
  await expect(page.locator('#doc-btn-archived-count')).toHaveText('5 orders shown, 2 of them archived');
});

test('buttons docs: short titles, four recipes, recipe code that matches its preview, and every class described', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'buttons');
  const titles = page.locator('#buttons .doc-example-title, #toggle-button .doc-example-title');
  await expect(titles.filter({ hasText: /^(Preview|Try it)$/ })).toHaveCount(0);
  const lines = await titles.evaluateAll((ts) => ts.map((t) => {
    const lh = parseFloat(getComputedStyle(t).lineHeight) || 16;
    return Math.round(t.getBoundingClientRect().height / lh);
  }));
  expect(Math.max(...lines)).toBeLessThanOrEqual(2);
  await expect(page.locator('#buttons h2', { hasText: 'API Reference' })).toHaveCount(0);
  await expect(page.locator('#btn-recipes')).toContainText("['flat', 'raised', 'bevel', 'tinted']");
  await expect(page.locator('#btn-recipes')).toContainText('Four looks ship with the library');

  /* every knob the CSS sample sets is set the same way on the preview */
  const pairs = await page.locator('#btn-recipe .doc-example').evaluateAll((exs) => exs.map((ex) => {
    const style = ex.querySelector('.doc-example-preview .cluster').getAttribute('style');
    const code = ex.querySelector('pre[data-panel="html"]').textContent;
    const set = [...code.matchAll(/(--[\w-]+): ([^;]+);/g)].map(([, k, v]) => [k, v]);
    return { label: ex.querySelector('.doc-example-view').textContent.includes('CSS'),
      same: set.length > 0 && set.every(([k, v]) => style.includes(`${k}:${v};`)) };
  }));
  expect(pairs).toEqual([{ label: true, same: true }, { label: true, same: true }]);

  const row = (c) => page.locator(`tr:has(td code:text-is("${c}"))`).first();
  for (const c of ['.btn-primary', '.btn-ghost', '.btn-xs', '.btn-block', 'data-wz-toggle']) {
    await expect(row(c)).not.toContainText('Not yet described');
  }
  await expect(row('.btn-block')).toContainText('fill its row');
});

/* ---------- Copy button ---------- */

/* the clipboard is stubbed so the write resolves in every engine, and it
   keeps what was written so a test can read it back */
async function stubClipboard(page) {
  await page.evaluate(() => {
    window.copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: (t) => { window.copied.push(t); return Promise.resolve(); } } });
  });
}
const lastCopy = (page) => page.evaluate(() => window.copied[window.copied.length - 1]);

test('a copy button copies text as it reads: an address keeps its lines and loses the markup indentation', async ({ page }) => {
  await gotoDoc(page, 'copy-button');
  await stubClipboard(page);
  await page.locator('#cb-check .btn', { hasText: 'Copy address' }).click();
  expect((await lastCopy(page)).replace(/\r\n/g, '\n')).toBe('Leila Ahmed\n24 Harbor Street\nPortland, ME 04101');
  await page.getByRole('button', { name: 'Copy the order number' }).click();
  expect(await lastCopy(page)).toBe('WZ-2026-0047');
  await page.locator('#cb-field .btn', { hasText: 'Copy link' }).click();
  expect(await lastCopy(page)).toBe('https://track.example.com/1Z999AA10123456784');
  await page.locator('#cb-literal .doc-example-preview .btn').click();
  expect(await lastCopy(page)).toBe('1Z999AA10123456784');
  /* text in a <pre> still copies exactly as written */
  const pre = await page.evaluate(async () => {
    const host = document.querySelector('#cb-basic .doc-example-preview');
    host.insertAdjacentHTML('beforeend', '<pre id="pre-probe">  a\n    b\n</pre><button type="button" id="pre-btn" data-copy-target="#pre-probe">Copy</button>');
    document.getElementById('pre-btn').click();
    await new Promise((r) => setTimeout(r, 50));
    return window.copied[window.copied.length - 1];
  });
  expect(pre).toBe('  a\n    b\n');
});

test('a copy button with a label swaps its icon for a check beside the label, not above it', async ({ page }) => {
  await gotoDoc(page, 'copy-button');
  await stubClipboard(page);
  const btn = page.locator('#cb-check .btn', { hasText: 'Copy email' });
  const geo = () => btn.evaluate((b) => {
    const r = (el) => el.getBoundingClientRect();
    const icon = r(b.querySelector('.copy-icon'));
    const check = r(b.querySelector('.copy-check'));
    const range = document.createRange();
    range.selectNodeContents(b);
    const label = [...range.getClientRects()].pop();
    return {
      /* the check rests scaled down, so compare centers */
      sameCell: Math.abs((icon.left + icon.right) - (check.left + check.right)) < 2 && Math.abs((icon.top + icon.bottom) - (check.top + check.bottom)) < 2,
      beside: icon.right <= label.left + 1 && Math.abs((icon.top + icon.bottom) / 2 - (label.top + label.bottom) / 2) < 3,
      oneLine: r(b).height < 40,
    };
  });
  expect(await geo()).toEqual({ sameCell: true, beside: true, oneLine: true });
  await btn.click();
  await expect(btn).toHaveClass(/is-copied/);
  await expect.poll(() => btn.locator('.copy-check').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

test('copy button docs: a copy from a menu shows a toast, and the page is written for Order Desk', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'copy-button');
  await stubClipboard(page);
  await page.locator('#cb-toast .menu-trigger').click();
  await page.getByRole('menuitem', { name: 'Copy order number' }).click();
  await expect(page.locator('.toast', { hasText: 'Order number copied' })).toBeVisible();
  expect(await lastCopy(page)).toBe('WZ-2026-0047');

  const titles = page.locator('#copy-button .doc-example-title');
  await expect(titles.filter({ hasText: /Try it/ })).toHaveCount(0);
  const lines = await titles.evaluateAll((ts) => ts.map((t) => Math.round(t.getBoundingClientRect().height / (parseFloat(getComputedStyle(t).lineHeight) || 16))));
  expect(Math.max(...lines)).toBeLessThanOrEqual(2);
  await expect(page.locator('#cb-a11y pre')).toHaveCount(0);
  await expect(page.locator('#copy-button')).not.toContainText(/ACCT-7781|dbo\.|alex@example/);
  await expect(page.locator('#copy-button .doc-example-preview [style*="surface-sunken"]')).toHaveCount(0);
  const row = (c) => page.locator(`tr:has(td code:text-is("${c}"))`).first();
  for (const c of ['data-copy', 'data-copy-toast']) await expect(row(c)).not.toContainText('Not yet described');
  for (const c of ['.copy-icon', '.copy-check']) await expect(row(c)).toContainText('Part, inside');
});

/* ---------- Dropdowns ---------- */

test('a dropdown shows its pre-selected value, draws a chevron, fills its field and opens a list wide enough to read', async ({ page }) => {
  await gotoDoc(page, 'dropdowns');
  const trigger = page.locator('#doc-dd-trigger');
  await expect(trigger.locator('.placeholder')).toHaveText('Paid');
  await expect(trigger.locator('.placeholder')).toHaveClass(/is-chosen/);
  await expect(trigger).toHaveAccessibleName('Order status Paid');
  /* a chevron is drawn when the trigger has none of its own, and turns while open */
  const chevron = () => trigger.evaluate((t) => {
    const cs = getComputedStyle(t, '::after');
    return { shown: cs.content !== 'none' && cs.width === '16px', turned: cs.transform !== 'none' };
  });
  expect(await chevron()).toEqual({ shown: true, turned: false });
  /* it fills its field */
  const fills = await page.locator('#doc-dd-status').evaluate((d) => Math.abs(d.querySelector('.dropdown-trigger').getBoundingClientRect().width - d.parentElement.getBoundingClientRect().width) < 1);
  expect(fills).toBe(true);
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(async () => (await chevron()).turned).toBe(true);
  await page.keyboard.press('Escape');

  /* a trigger with its own .chevron draws no second one, and a narrow one still opens a 12rem list */
  const narrow = await page.evaluate(async () => {
    const host = document.querySelector('#dd-basic .doc-example-preview');
    host.insertAdjacentHTML('beforeend', '<div style="width:6rem" id="narrow-probe"><div class="dropdown" data-dropdown><button type="button" class="dropdown-trigger" aria-label="Size"><span class="placeholder">S</span><svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"></svg></button><div class="dropdown-menu hidden"><div class="dropdown-items"><div class="dropdown-item">Small and slim</div></div></div></div></div>');
    window.WebziconUI.init(host);
    const t = document.querySelector('#narrow-probe .dropdown-trigger');
    const own = getComputedStyle(t, '::after').content;
    t.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const menu = document.querySelector('#narrow-probe .dropdown-menu');
    return { own, width: menu.getBoundingClientRect().width, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) };
  });
  expect(narrow.own).toBe('none');
  expect(narrow.width).toBeGreaterThanOrEqual(12 * narrow.rem - 0.5);
});

test('dropdown docs: each choice says what it changed, an app-drawn trigger follows the event, and an empty list explains itself', async ({ page }) => {
  await gotoDoc(page, 'dropdowns');
  await page.locator('#doc-dd-trigger').click();
  await page.getByRole('option', { name: 'Shipped' }).click();
  await expect(page.locator('#doc-dd-status-said')).toHaveText('Showing 2 shipped orders.');
  await page.locator('#doc-dd-trigger').click();
  await page.getByRole('option', { name: 'Any status' }).click();
  await expect(page.locator('#doc-dd-status-said')).toHaveText('Showing all 6 orders.');

  await page.locator('#doc-dd2-trigger').click();
  await page.getByRole('option', { name: /Kim Lee/ }).click();
  await expect(page.locator('#doc-dd-assign-said')).toHaveText('WZ-2026-0047 assigned to Kim Lee.');

  await page.locator('#doc-dd-color-trigger').click();
  await page.getByRole('option', { name: 'Rose' }).click();
  await expect(page.locator('#doc-dd-color-swatch')).toHaveClass('swatch tint-rose');
  await expect(page.locator('#doc-dd-color-name')).toHaveText('Rose');

  await page.locator('#doc-dd3-trigger').click();
  await expect(page.locator('.dropdown-empty', { hasText: 'No reviewers in the Mountain region' })).toBeVisible();
  await page.keyboard.press('Escape');
});

test('dropdown docs: short titles, the shared cast, no hand-written class block, and When to use first', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'dropdowns');
  const titles = page.locator('#dropdowns .doc-example-title');
  await expect(titles.filter({ hasText: /^(Try it|Preview|Classes)/ })).toHaveCount(0);
  const lines = await titles.evaluateAll((ts) => ts.map((t) => Math.round(t.getBoundingClientRect().height / (parseFloat(getComputedStyle(t).lineHeight) || 16))));
  expect(Math.max(...lines)).toBeLessThanOrEqual(2);
  await expect(page.locator('#dropdowns')).not.toContainText(/Karen Lopez|Sam Okafor/);
  await expect(page.locator('#dd-a11y pre')).toHaveCount(0);
  const order = await page.locator('#dropdowns > .doc-subsection').evaluateAll((s) => s.map((x) => x.id));
  expect(order.indexOf('dd-choosing')).toBe(0);
  expect(order.indexOf('dd-leading')).toBeLessThan(order.indexOf('dd-a11y'));
  /* the preview reserves no empty height for the menu */
  const tall = await page.locator('#dd-basic .doc-example-preview').evaluate((p) => p.style.minHeight);
  expect(tall).toBe('');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

/* ---------- Toolbar ---------- */

test('a toolbar wraps on a phone instead of spilling out, and its fields are as tall as its buttons', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'toolbar');
  for (const id of ['#doc-tb-format', '#doc-tb-orders-bar']) {
    const bar = page.locator(id);
    const fit = await bar.evaluate((b) => ({ sw: b.scrollWidth, cw: b.clientWidth }));
    expect(fit.sw, id).toBeLessThanOrEqual(fit.cw);
    const heights = await bar.locator('button, select, input').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);
    expect(heights, id).toEqual([32]);
  }
  /* the formatting strip needs two rows at this width: the select wrapped */
  const rows = await page.locator('#doc-tb-format').evaluate((b) => new Set([...b.querySelectorAll('button, select')].map((e) => Math.round(e.getBoundingClientRect().top))).size);
  expect(rows).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('toolbar docs: the toggles and the alignment group format the note, by mouse and keyboard', async ({ page }) => {
  await gotoDoc(page, 'toolbar');
  const note = page.locator('#doc-tb-note');
  const bold = page.getByRole('button', { name: 'Bold' });
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  await bold.click();
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  expect(await note.evaluate((n) => getComputedStyle(n).fontWeight)).toBe('600');
  await page.getByRole('button', { name: 'Italic' }).click();
  expect(await note.evaluate((n) => getComputedStyle(n).fontStyle)).toBe('italic');
  await bold.click();
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  expect(await note.evaluate((n) => getComputedStyle(n).fontWeight)).toBe('400');

  /* a choose-one group: one stays pressed and the highlight follows it */
  const group = page.getByRole('group', { name: 'Alignment' });
  const left = group.getByRole('button', { name: 'Align left' });
  const center = group.getByRole('button', { name: 'Align center' });
  await center.click();
  await expect(center).toHaveAttribute('aria-pressed', 'true');
  await expect(left).toHaveAttribute('aria-pressed', 'false');
  await expect(group.locator('[aria-pressed="true"]')).toHaveCount(1);
  expect(await note.evaluate((n) => getComputedStyle(n).textAlign)).toBe('center');
  await expect.poll(() => group.evaluate((g) => g.style.getPropertyValue('--indicator-x'))).toBe(String(await center.evaluate((b) => b.offsetLeft)));
  await center.click(); /* pressing the chosen one again changes nothing */
  await expect(center).toHaveAttribute('aria-pressed', 'true');

  /* the keyboard walks the strip and presses within the group */
  await center.focus();
  await page.keyboard.press('ArrowRight');
  const right = group.getByRole('button', { name: 'Align right' });
  await expect(right).toBeFocused();
  await page.keyboard.press('Space');
  await expect(right).toHaveAttribute('aria-pressed', 'true');
  expect(await note.evaluate((n) => getComputedStyle(n).textAlign)).toBe('right');

  await page.locator('#doc-tb-size').selectOption('large');
  await expect(note).toHaveAttribute('data-size', 'large');
  expect(await note.evaluate((n) => parseFloat(getComputedStyle(n).fontSize))).toBeGreaterThan(16);
});

test('toolbar docs: Find filters the orders and says how many, and Export and Print act on what shows', async ({ page }) => {
  await gotoDoc(page, 'toolbar');
  const find = page.locator('#doc-tb-find');
  const shown = page.locator('#doc-tb-shown');
  const rows = page.locator('#doc-tb-orders li');
  await find.fill('rosa');
  await expect(rows.filter({ visible: true })).toHaveCount(1);
  await expect(shown).toHaveText('Showing 1 of 5 orders.');
  await page.getByRole('button', { name: 'Export' }).click();
  await expect(page.locator('.toast', { hasText: 'Exported 1 order to orders.csv' })).toBeVisible();
  await find.fill('0099');
  await expect(rows.filter({ visible: true })).toHaveCount(0);
  await expect(shown).toHaveText('No orders match "0099".');
  await find.fill('');
  await expect(shown).toHaveText('Showing 5 of 5 orders.');
  await page.locator('#doc-tb-orders-bar').getByRole('button', { name: 'Print' }).click();
  await expect(page.locator('.toast', { hasText: 'Sent packing slips for 5 orders to the printer' })).toBeVisible();
  /* the spacer pushes Print to the far end of the strip */
  const ends = await page.locator('#doc-tb-orders-bar').evaluate((b) => {
    const print = b.querySelector('[value="print"]').getBoundingClientRect();
    const bar = b.getBoundingClientRect();
    return Math.round(bar.right - print.right);
  });
  expect(ends).toBeLessThanOrEqual(6);
});

test('toolbar docs: the label designer picks a tool from a vertical choose-one group and zooms the label', async ({ page }) => {
  await gotoDoc(page, 'toolbar');
  const tools = page.locator('#doc-tb-tools');
  const group = tools.getByRole('group', { name: 'Tool' });
  const draw = group.getByRole('button', { name: 'Draw' });
  const said = page.locator('#doc-tb-label-said');
  const canvas = page.locator('#doc-tb-canvas');
  await draw.click();
  await expect(draw).toHaveAttribute('aria-pressed', 'true');
  await expect(group.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'false');
  await expect(canvas).toHaveAttribute('data-tool', 'draw');
  expect(await canvas.evaluate((c) => getComputedStyle(c).cursor)).toBe('crosshair');
  await expect(said).toHaveText('Draw tool, zoom 100%.');
  /* in a column the highlight slides down to the pressed button */
  await expect.poll(() => group.evaluate((g) => g.style.getPropertyValue('--indicator-y'))).toBe(String(await draw.evaluate((b) => b.offsetTop)));

  const zoomIn = tools.getByRole('button', { name: 'Zoom in' });
  await zoomIn.click();
  await zoomIn.click();
  await expect(said).toHaveText('Draw tool, zoom 150%, the largest.');
  await zoomIn.click();
  await expect(said).toHaveText('Draw tool, zoom 150%, the largest.');
  await expect.poll(() => page.locator('.doc-tb-label').evaluate((l) => new DOMMatrix(getComputedStyle(l).transform).a)).toBeCloseTo(1.5, 2);
  const zoomOut = tools.getByRole('button', { name: 'Zoom out' });
  for (let i = 0; i < 5; i += 1) await zoomOut.click();
  await expect(said).toHaveText('Draw tool, zoom 50%, the smallest.');

  /* the arrow keys run down the column */
  await draw.focus();
  await page.keyboard.press('ArrowDown');
  await expect(zoomIn).toBeFocused();
});

test('toolbar: an open dropdown inside the strip keeps its own arrow keys and the roving tab stop', async ({ page }) => {
  await gotoDoc(page, 'toolbar');
  await page.evaluate(() => {
    const host = document.querySelector('#toolbar-basic .doc-example-preview');
    host.insertAdjacentHTML('beforeend', '<div class="toolbar" data-toolbar aria-label="Probe" id="tb-probe"><button type="button" class="btn btn-sm" id="tb-probe-a">A</button><div class="dropdown" data-dropdown><button type="button" class="dropdown-trigger" id="tb-probe-trigger" aria-label="Size"><span class="placeholder">Size</span></button><div class="dropdown-menu hidden"><div class="dropdown-items"><div class="dropdown-item" data-value="s">Small</div><div class="dropdown-item" data-value="l">Large</div></div></div></div><button type="button" class="btn btn-sm" id="tb-probe-b">B</button></div>');
    window.WebziconUI.init(host);
  });
  const trigger = page.locator('#tb-probe-trigger');
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#tb-probe .dropdown-item').first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tb-probe .dropdown-item').first()).toBeFocused();
  const stops = await page.locator('#tb-probe').evaluate((b) => [...b.querySelectorAll('button')].filter((x) => x.tabIndex === 0).map((x) => x.id));
  expect(stops).toEqual(['tb-probe-trigger']);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tb-probe-b')).toBeFocused();
});

test('toolbar docs: short titles, library icons, and no hand-written API block', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'toolbar');
  const titles = page.locator('#toolbar .doc-example-title');
  await expect(titles.filter({ hasText: /^(Try it|Attributes)/ })).toHaveCount(0);
  const lines = await titles.evaluateAll((ts) => ts.map((t) => Math.round(t.getBoundingClientRect().height / (parseFloat(getComputedStyle(t).lineHeight) || 16))));
  expect(Math.max(...lines)).toBeLessThanOrEqual(2);
  await expect(page.locator('#toolbar-api pre')).toHaveCount(0);
  await expect(page.locator('#toolbar-api .doc-subsection-title')).toHaveText('Accessibility');
  for (const name of ['bold', 'italic', 'print', 'edit', 'zoom-in', 'zoom-out']) {
    await expect(page.locator(`#toolbar .doc-example-preview .icon-${name}`).first()).toBeVisible();
  }
});

/* ---------- Confirm Dialog ---------- */

test('a dialog has no lines between its parts unless it asks for them with .modal-divided', async ({ page }) => {
  await gotoDoc(page, 'confirm');
  const lines = () => page.locator('.modal[role="alertdialog"]').evaluate((m) => [
    getComputedStyle(m.querySelector('.modal-header')).borderBottomWidth,
    getComputedStyle(m.querySelector('.modal-footer')).borderTopWidth,
  ]);
  await page.locator('#doc-cf-hold').click();
  await expect(page.locator('.modal[role="alertdialog"]')).toBeVisible();
  expect(await lines()).toEqual(['0px', '0px']);
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal[role="alertdialog"]')).toHaveCount(0);
  await page.locator('#doc-cf-hold-lines').click();
  await expect(page.locator('.modal[role="alertdialog"].modal-divided')).toBeVisible();
  expect(await lines()).toEqual(['1px', '1px']);
});

test('confirm: the dialog and its button keep their size while the work runs and when it fails', async ({ page }) => {
  await gotoDoc(page, 'confirm');
  await page.evaluate(() => {
    window.__settle = null;
    WebziconUI.confirm({
      title: 'Restore version 2?',
      message: 'The order ships to 12 Oak Street, Eugene again.',
      confirmLabel: 'Restore',
      variant: 'warning',
      onConfirm: () => new Promise((resolve, reject) => { window.__settle = { resolve, reject }; }),
    });
  });
  const dialog = page.locator('.modal[role="alertdialog"]');
  await expect(dialog).toBeVisible();
  const ok = dialog.getByRole('button', { name: 'Restore' });
  const size = () => page.evaluate(() => {
    const m = document.querySelector('.modal[role="alertdialog"]');
    const b = m.querySelector('.btn-warning');
    return [m.offsetHeight, b.offsetWidth, Math.round(m.querySelector('.btn-secondary').getBoundingClientRect().left)];
  });
  const before = await size();
  /* the error's line is there from the start, holding its space, with nothing in it */
  await expect(dialog.locator('.confirm-error')).toHaveText('');
  await ok.click();
  await expect(ok).toHaveAttribute('aria-busy', 'true');
  expect(await size()).toEqual(before);
  await page.evaluate(() => window.__settle.reject(new Error('The server did not answer. Try again, and if it still fails, call the warehouse.')));
  await expect(dialog.locator('.confirm-error')).toHaveClass(/is-shown/);
  await expect(dialog.locator('.confirm-error svg')).toBeVisible();
  expect(await size()).toEqual(before);
  await expect(ok).toBeFocused();
});

test('confirm: requireText keeps the confirm button unavailable until the name is typed', async ({ page }) => {
  await gotoDoc(page, 'confirm');
  await page.locator('#doc-cf-delete').click();
  const dialog = page.locator('.modal[role="alertdialog"]');
  const field = dialog.getByLabel('Type Daniel Bishop to confirm.');
  await expect(field).toBeFocused();
  const ok = dialog.getByRole('button', { name: 'Delete customer' });
  await expect(ok).toHaveAttribute('aria-disabled', 'true');
  await field.fill('Daniel');
  await ok.click({ force: true });
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await field.fill('Daniel Bishop');
  await expect(ok).not.toHaveAttribute('aria-disabled', 'true');
  await field.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#doc-cf-customer')).toBeHidden();
  await expect(page.locator('#doc-cf-customer-reset')).toBeFocused();
  await page.locator('#doc-cf-customer-reset').click();
  await expect(page.locator('#doc-cf-delete')).toBeFocused();
});

test('confirm docs: canceling an order names both choices, starts on Keep order, and marks it canceled', async ({ page }) => {
  await gotoDoc(page, 'confirm');
  const row = page.locator('#doc-cf-orders li').first();
  await row.getByRole('button', { name: /Cancel order WZ-2026-0041/ }).click();
  const dialog = page.locator('.modal[role="alertdialog"]');
  await expect(dialog.locator('.modal-title')).toHaveText('Cancel order WZ-2026-0041?');
  await expect(dialog).toContainText('Leila Ahmed gets an email and a refund of $1,240.00.');
  await expect(dialog.getByRole('button', { name: 'Keep order' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel order' }).click();
  await expect(row.locator('[data-doc-cf-status]')).toHaveText('Canceled');
  await expect(row.getByRole('button')).toBeDisabled();
  await expect(page.locator('.toast', { hasText: 'Order WZ-2026-0041 canceled and refunded' })).toBeVisible();
  await page.locator('#doc-cf-orders-reset').click();
  await expect(page.locator('#doc-cf-orders li').first().locator('[data-doc-cf-status]')).toHaveText('Paid');

  /* a plain question starts on its confirm button */
  await page.locator('#doc-cf-slip').click();
  await expect(dialog.getByRole('button', { name: 'Send slip' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-cf-slip-said')).toContainText('Packing slip sent to the warehouse at');
});

test('confirm docs: restoring an address waits for the work, and a failed try stays open', async ({ page }) => {
  test.setTimeout(30000);
  await gotoDoc(page, 'confirm');
  const versions = page.locator('#doc-cf-versions');
  await versions.getByRole('button', { name: 'Restore version 2…' }).click();
  const dialog = page.locator('.modal[role="alertdialog"]');
  await dialog.getByRole('button', { name: 'Restore' }).click();
  await expect(dialog).toHaveCount(0, { timeout: 5000 });
  await expect(versions.locator('li[data-version="2"] [data-doc-cf-current]')).toBeVisible();
  await expect(versions.locator('li[data-version="3"] [data-doc-cf-restore]')).toBeVisible();
  /* the second try fails and the dialog stays with the error */
  await versions.getByRole('button', { name: 'Restore version 1…' }).click();
  await dialog.getByRole('button', { name: 'Restore' }).click();
  await expect(dialog.locator('.confirm-error')).toHaveText('The server did not answer. Try again.', { timeout: 5000 });
  await expect(versions.locator('li[data-version="2"] [data-doc-cf-current]')).toBeVisible();
});

test('a toast action runs and closes the toast, and the docs archive an order with Undo', async ({ page }) => {
  await gotoDoc(page, 'confirm');
  const list = page.locator('#doc-cf-archive');
  await list.getByRole('button', { name: 'Archive order WZ-2026-0046' }).click();
  await expect(list.locator('li').first()).toBeHidden();
  await expect(list.getByRole('button', { name: 'Archive order WZ-2026-0047' })).toBeFocused();
  const toast = page.locator('.toast', { hasText: 'Order WZ-2026-0046 archived' });
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(list.locator('li').first()).toBeVisible();
  await expect(list.getByRole('button', { name: 'Archive order WZ-2026-0046' })).toBeFocused();
  await expect(toast).toHaveCount(0);
  /* archiving all three leaves a note in their place, focused */
  for (const id of ['0046', '0047', '0048']) await list.getByRole('button', { name: `Archive order WZ-2026-${id}` }).click();
  await expect(page.locator('#doc-cf-archive-empty')).toBeFocused();
  await expect(list).toBeHidden();
});

test('confirm docs: short titles, an Options table for every option, and no hand-written API block', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'confirm');
  const titles = page.locator('#confirm .doc-example-title');
  await expect(titles.filter({ hasText: /^(Try|API)/ })).toHaveCount(0);
  const lines = await titles.evaluateAll((ts) => ts.map((t) => Math.round(t.getBoundingClientRect().height / (parseFloat(getComputedStyle(t).lineHeight) || 16))));
  expect(Math.max(...lines)).toBeLessThanOrEqual(2);
  await expect(page.locator('#cf-a11y pre')).toHaveCount(0);
  const options = await page.locator('#cf-options tbody td:first-child code').allTextContents();
  expect(options).toEqual(['title', 'message', 'confirmLabel', 'cancelLabel', 'variant', 'danger', 'onConfirm', 'pendingMessage', 'errorMessage', 'requireText', 'requireLabel', 'divided']);
  /* the examples' handlers live in the page script, not in onclick attributes */
  await expect(page.locator('#confirm [onclick]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

/* ---------- Drawer ---------- */

test('a drawer has no lines between its parts unless .drawer-divided, and comes in three widths', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'drawer');
  const panel = page.locator('#doc-dw-size-panel');
  const look = () => panel.evaluate((d) => ({
    w: Math.round(d.getBoundingClientRect().width),
    head: getComputedStyle(d.querySelector('.drawer-header')).borderBottomWidth,
    foot: getComputedStyle(d.querySelector('.drawer-footer')).borderTopWidth,
  }));
  for (const [size, w, line] of [['drawer-sm', 320, '0px'], ['', 384, '0px'], ['drawer-lg', 576, '0px'], ['drawer-lg drawer-divided', 576, '1px']]) {
    await page.locator(`[data-doc-dw-size="${size}"]`).click();
    await expect(panel).toBeVisible();
    await expect.poll(look).toEqual({ w, head: line, foot: line });
    await page.keyboard.press('Escape');
    await expect(page.locator('#doc-dw-size')).toHaveClass(/hidden/);
  }
  /* --drawer-width sets any other width */
  await page.locator('[data-doc-dw-size=""]').click();
  await panel.evaluate((d) => d.style.setProperty('--drawer-width', '30rem'));
  await expect.poll(look).toMatchObject({ w: 480 });
});

test('drawer docs: Details fills the order drawer, and its main button is last in the footer', async ({ page }) => {
  await gotoDoc(page, 'drawer');
  const details = page.getByRole('button', { name: 'Details for order WZ-2026-0042' });
  await details.click();
  const drawer = page.getByRole('dialog', { name: 'Order WZ-2026-0042' });
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('Daniel Bishop');
  await expect(drawer).toContainText('9 Birch Court, Bend');
  const print = drawer.getByRole('button', { name: 'Print packing slip' });
  await expect(print).toBeFocused();
  await print.click();
  await expect(page.locator('.toast', { hasText: 'Packing slip for WZ-2026-0042 sent to the printer' })).toBeVisible();
  await expect(details).toBeFocused();
  /* every footer on the page ends with its main action, and every header closes with the library icon */
  const last = await page.locator('#drawer .drawer-footer').evaluateAll((fs) => fs.map((f) => f.lastElementChild.classList.contains('btn-primary')));
  expect(last.every(Boolean)).toBe(true);
  const icons = await page.locator('#drawer .drawer-header [data-modal-close]').evaluateAll((bs) => bs.map((b) => !!b.querySelector('.icon-close') && !/✕|×/.test(b.textContent)));
  expect(icons.length).toBeGreaterThan(4);
  expect(icons.every(Boolean)).toBe(true);
});

test('drawer docs: the menu slides from the left, marks the section chosen and closes', async ({ page }) => {
  await gotoDoc(page, 'drawer');
  await page.getByRole('button', { name: 'Menu' }).click();
  const menu = page.locator('#doc-dw-menu .drawer');
  await expect(menu).toHaveClass(/drawer-left/);
  await expect.poll(() => menu.evaluate((d) => Math.round(d.getBoundingClientRect().left))).toBe(0);
  await expect(menu.getByRole('link', { name: 'Orders' })).toBeFocused();
  await menu.getByRole('link', { name: 'Customers' }).click();
  await expect(page.locator('#doc-dw-menu')).toHaveClass(/hidden/);
  await expect(page.locator('#doc-dw-menu-said')).toHaveText('Showing Customers.');
  /* the drawer is hidden now, so find the link by its class rather than its role */
  await expect(menu.locator('.sidebar-link', { hasText: 'Customers' })).toHaveAttribute('aria-current', 'page');
  await expect(menu.locator('[aria-current]')).toHaveCount(1);
});

test('drawer docs: the filters apply to the list, the badge counts them, and an unapplied change is forgotten', async ({ page }) => {
  await gotoDoc(page, 'drawer');
  const open = page.locator('#doc-dw-filters-open');
  const shown = page.locator('#doc-dw-shown');
  const rows = page.locator('#doc-dw-results li');
  await expect(rows.filter({ visible: true })).toHaveCount(2);
  await open.click();
  const drawer = page.getByRole('dialog', { name: 'Filter orders' });
  await expect(drawer.locator('select')).not.toHaveClass(/form-select-native/);
  await drawer.getByLabel('Shipped').check();
  await drawer.getByRole('button', { name: 'Apply filters' }).click();
  await expect(shown).toHaveText('Showing 4 of 6 orders.');
  await expect(page.locator('#doc-dw-filter-count')).toHaveText('3');
  await expect(open).toHaveAttribute('aria-label', 'Filters, 3 applied');
  await expect(open).toBeFocused();
  /* a change closed without applying is not kept */
  await open.click();
  await drawer.getByLabel('Delivered').check();
  await page.keyboard.press('Escape');
  await open.click();
  await expect(drawer.getByLabel('Delivered')).not.toBeChecked();
  await drawer.locator('select').selectOption('7');
  await drawer.getByRole('button', { name: 'Apply filters' }).click();
  await expect(shown).toHaveText('Showing 3 of 6 orders.');
  await expect(page.locator('#doc-dw-filter-count')).toHaveText('4');
  await open.click();
  await drawer.getByRole('button', { name: 'Clear all' }).click();
  await drawer.getByRole('button', { name: 'Apply filters' }).click();
  await expect(shown).toHaveText('Showing 6 of 6 orders.');
  await expect(page.locator('#doc-dw-filter-count')).toBeHidden();
  await expect(open).toHaveAttribute('aria-label', 'Filters');
});

test('a drawer with unsaved changes asks before Escape, the backdrop or Cancel close it, and close() does not', async ({ page }) => {
  await gotoDoc(page, 'drawer');
  const backdrop = page.locator('#doc-dw-edit');
  /* a confirm that is closing stays in the page until its exit has played */
  const confirm = page.locator('.modal-backdrop:not(.hidden) .modal[role="alertdialog"]');
  /* nothing changed: Escape simply closes */
  await page.locator('#doc-dw-edit-open').click();
  await expect(page.locator('#doc-dw-street')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(backdrop).toHaveClass(/hidden/);
  await expect(confirm).toHaveCount(0);
  /* a change: Escape asks, and Keep editing leaves it open */
  await page.locator('#doc-dw-edit-open').click();
  await page.locator('#doc-dw-street').fill('12 Oak Street');
  await page.keyboard.press('Escape');
  await expect(confirm.locator('.modal-title')).toHaveText('Discard your changes?');
  await expect(confirm.getByRole('button', { name: 'Keep editing' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(confirm).toHaveCount(0);
  await expect(backdrop).not.toHaveClass(/hidden/);
  /* the Cancel button asks too, and the backdrop does */
  await backdrop.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Keep editing' }).click();
  await backdrop.click({ position: { x: 10, y: 300 } });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Discard changes' }).click();
  await expect(backdrop).toHaveClass(/hidden/);
  await expect(page.locator('#doc-dw-address')).toHaveText('48 Maple Avenue, Springfield');
  /* saving closes without asking and keeps the new address */
  await page.locator('#doc-dw-edit-open').click();
  await page.locator('#doc-dw-street').fill('12 Oak Street');
  await page.locator('#doc-dw-city').fill('Eugene');
  await backdrop.getByRole('button', { name: 'Save address' }).click();
  await expect(backdrop).toHaveClass(/hidden/);
  await expect(confirm).toHaveCount(0);
  await expect(page.locator('#doc-dw-address')).toHaveText('12 Oak Street, Eugene');
});

test('a modal fires a cancelable before-close for Escape, the backdrop and a close button, with the reason', async ({ page }) => {
  await gotoDoc(page, 'modals');
  const opener = page.locator('[data-modal-open="doc-md-basic"]').first();
  await page.evaluate(() => {
    window.__reasons = [];
    document.getElementById('doc-md-basic').addEventListener('webzicon:modal-before-close', (e) => {
      window.__reasons.push(e.detail.reason + (e.detail.trigger ? ':' + e.detail.trigger.tagName : ''));
      if (window.__reasons.length < 3) e.preventDefault();
    });
  });
  await opener.click();
  const backdrop = page.locator('#doc-md-basic');
  await expect(backdrop).not.toHaveClass(/hidden/);
  await page.keyboard.press('Escape');
  await backdrop.click({ position: { x: 5, y: 5 } });
  await expect(backdrop).not.toHaveClass(/hidden/);
  await backdrop.locator('.modal-header [data-modal-close]').click();
  await expect(backdrop).toHaveClass(/hidden/);
  expect(await page.evaluate(() => window.__reasons)).toEqual(['escape', 'backdrop', 'button:BUTTON']);
  /* close() from script is not asked about */
  await opener.click();
  await page.evaluate(() => WebziconUI.modal.close('doc-md-basic'));
  await expect(backdrop).toHaveClass(/hidden/);
  expect(await page.evaluate(() => window.__reasons.length)).toBe(3);
});

test('drawer docs: short titles, each drawer in its example so the HTML tab shows it, and no hand-written block', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'drawer');
  const titles = page.locator('#drawer .doc-example-title');
  await expect(titles.filter({ hasText: /^(Try|Markup)/ })).toHaveCount(0);
  await expect(page.locator('#dw-a11y pre')).toHaveCount(0);
  await expect(page.locator('#drawer .drawer-backdrop:not(.doc-example-preview .drawer-backdrop)')).toHaveCount(0);
  const html = await page.locator('#dw-basic .doc-example-code pre').first().textContent();
  expect(html).toContain('class="drawer-backdrop hidden"');
  expect(html).toContain('drawer-footer');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

/* ---------- Modals ---------- */

test('modals docs: a note needs text, joins the order once saved, and focus goes back to the button', async ({ page }) => {
  await gotoDoc(page, 'modals');
  const open = page.locator('#doc-md-basic-open');
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Add a note' });
  const note = page.locator('#doc-md-note');
  await expect(note).toBeFocused();
  const height = await dialog.evaluate((m) => m.offsetHeight);
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(page.locator('#doc-md-note-error')).toHaveText('Write the note first.');
  await expect(note).toHaveAttribute('aria-invalid', 'true');
  expect(await dialog.evaluate((m) => m.offsetHeight)).toBe(height);
  await note.fill('Ship with the March invoice.');
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(page.locator('#doc-md-basic')).toHaveClass(/hidden/);
  await expect(page.locator('#doc-md-notes li')).toHaveCount(2);
  await expect(page.locator('#doc-md-notes li').last()).toContainText('Alex Morgan');
  await expect(page.locator('#doc-md-notes li').last()).toContainText('Ship with the March invoice.');
  await expect(open).toBeFocused();
  /* every footer on the page ends with its main action, and every close icon is the library's */
  const last = await page.locator('#modals .modal-footer').evaluateAll((fs) => fs.map((f) => f.lastElementChild.classList.contains('btn-primary')));
  expect(last.length).toBeGreaterThan(7);
  expect(last.every(Boolean)).toBe(true);
  const icons = await page.locator('#modals .modal-header [data-modal-close]').evaluateAll((bs) => bs.map((b) => !!b.querySelector('.icon-close') && !/✕|×/.test(b.textContent)));
  expect(icons.length).toBeGreaterThan(5);
  expect(icons.every(Boolean)).toBe(true);
});

test('modals docs: the four widths, lines only with .modal-divided, and every size fills a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'modals');
  const look = (id) => page.locator(`#${id} .modal`).evaluate((m) => ({
    w: Math.round(m.getBoundingClientRect().width),
    head: getComputedStyle(m.querySelector('.modal-header')).borderBottomWidth,
    foot: getComputedStyle(m.querySelector('.modal-footer')).borderTopWidth,
  }));
  for (const [opener, id, w, line] of [
    ['[data-modal-open="doc-md-sm"]', 'doc-md-sm', 448, '0px'],
    ['[data-modal-open="doc-md-md"]', 'doc-md-md', 512, '0px'],
    ['[data-modal-open="doc-md-lg"]', 'doc-md-lg', 672, '0px'],
    ['[data-modal-open="doc-md-xl"]', 'doc-md-xl', 896, '1px'],
  ]) {
    await page.locator(opener).click();
    await expect(page.locator(`#${id}`)).not.toHaveClass(/hidden/);
    await expect.poll(() => look(id)).toEqual({ w, head: line, foot: line });
    await page.keyboard.press('Escape');
    await expect(page.locator(`#${id}`)).toHaveClass(/hidden/);
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await page.locator('[data-modal-open="doc-md-xl"]').click();
  await expect.poll(() => look('doc-md-xl')).toMatchObject({ w: 343 });
  /* the wide table scrolls inside the dialog rather than widening the page */
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.getByRole('button', { name: 'Print pick list' }).click();
  await expect(page.locator('.toast', { hasText: 'Pick list sent to the warehouse printer' })).toBeVisible();
});

test('modals docs: a static modal ignores the backdrop, takes an answer, and Escape still closes it', async ({ page }) => {
  await gotoDoc(page, 'modals');
  const backdrop = page.locator('#doc-md-static');
  const said = page.locator('#doc-md-static-said');
  await page.locator('[data-modal-open="doc-md-static"]').click();
  await expect(page.getByRole('button', { name: 'Split in two' })).toBeFocused();
  await backdrop.click({ position: { x: 5, y: 5 } });
  await expect(backdrop).not.toHaveClass(/hidden/);
  await page.keyboard.press('Escape');
  await expect(backdrop).toHaveClass(/hidden/);
  await expect(said).toHaveText('Not shipped: closed without a choice.');
  await page.locator('[data-modal-open="doc-md-static"]').click();
  await page.getByRole('button', { name: 'Ship by freight' }).click();
  await expect(backdrop).toHaveClass(/hidden/);
  await expect(said).toHaveText('Shipping WZ-2026-0045 by freight.');
});

test('modals docs: the description is linked, and a field error shows without resizing the dialog', async ({ page }) => {
  await gotoDoc(page, 'modals');
  await page.getByRole('button', { name: 'Rename Walnut desk organizer' }).click();
  const dialog = page.locator('#doc-md-rename .modal');
  await expect(dialog).toHaveAccessibleName('Rename product');
  await expect(dialog).toHaveAccessibleDescription(/storefront and on new invoices/);
  const name = page.locator('#doc-md-rename-name');
  const error = page.locator('#doc-md-rename-error');
  await expect(name).toHaveValue('Walnut desk organizer');
  const height = await dialog.evaluate((m) => m.offsetHeight);
  await name.fill('');
  await name.press('Enter');
  await expect(error).toHaveText('Enter a name.');
  await expect(name).toHaveClass(/is-error/);
  /* the docs' own paragraph style does not reach into a dialog */
  expect(await error.evaluate((e) => getComputedStyle(e).color)).toBe(await page.evaluate(() => {
    const p = document.createElement('p');
    p.className = 'form-error';
    document.body.append(p);
    const c = getComputedStyle(p).color;
    p.remove();
    return c;
  }));
  await name.fill('brass LAMP');
  await name.press('Enter');
  await expect(error).toHaveText('Another product is already called Brass lamp.');
  expect(await dialog.evaluate((m) => m.offsetHeight)).toBe(height);
  await name.fill('Walnut desk tray');
  await dialog.getByRole('button', { name: 'Rename' }).click();
  await expect(page.locator('#doc-md-rename')).toHaveClass(/hidden/);
  await expect(page.locator('#doc-md-products li').first()).toContainText('Walnut desk tray');
  await expect(page.getByRole('button', { name: 'Rename Walnut desk tray' })).toBeFocused();
});

test('modals docs: a reply with text asks before Escape, the backdrop or Cancel throw it away', async ({ page }) => {
  await gotoDoc(page, 'modals');
  const backdrop = page.locator('#doc-md-reply');
  const confirm = page.locator('.modal-backdrop:not(.hidden) .modal[role="alertdialog"]');
  await page.locator('#doc-md-reply-open').click();
  await page.keyboard.press('Escape');
  await expect(backdrop).toHaveClass(/hidden/);
  await page.locator('#doc-md-reply-open').click();
  await page.locator('#doc-md-reply-text').fill('Yes, it ships Thursday.');
  await page.keyboard.press('Escape');
  await expect(confirm.locator('.modal-title')).toHaveText('Discard this reply?');
  await confirm.getByRole('button', { name: 'Keep writing' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(backdrop).not.toHaveClass(/hidden/);
  await backdrop.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Keep writing' }).click();
  await backdrop.getByRole('button', { name: 'Send reply' }).click();
  await expect(backdrop).toHaveClass(/hidden/);
  await expect(page.locator('#doc-md-reply-said')).toHaveText('Replied to Leila Ahmed just now.');
  await expect(page.locator('.toast', { hasText: 'Reply sent to Leila Ahmed' })).toBeVisible();
});

test('modals docs: a busy refund ignores Escape and the backdrop, keeps its size, then closes itself', async ({ page }) => {
  await gotoDoc(page, 'modals');
  await page.locator('#doc-md-refund-open').click();
  const backdrop = page.locator('#doc-md-refund');
  const panel = page.locator('#doc-md-refund-panel');
  const amount = page.locator('#doc-md-refund-amount');
  await expect(amount).toHaveValue('212.00');
  await amount.fill('300');
  await amount.press('Enter');
  await expect(page.locator('#doc-md-refund-error')).toHaveText('Enter an amount up to $212.00.');
  const height = await panel.evaluate((m) => m.offsetHeight);
  await amount.fill('12.50');
  await panel.getByRole('button', { name: 'Issue refund' }).click();
  await expect(panel).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#doc-md-refund-error')).toHaveText('Refunding $12.50…');
  await expect(panel.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(await panel.evaluate((m) => m.offsetHeight)).toBe(height);
  await page.keyboard.press('Escape');
  await backdrop.click({ position: { x: 5, y: 5 } });
  await expect(backdrop).not.toHaveClass(/hidden/);
  await expect(backdrop).toHaveClass(/hidden/, { timeout: 5000 });
  await expect(panel).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#doc-md-refund-left')).toHaveText('$199.50');
  await expect(page.locator('.toast', { hasText: 'Refunded $12.50 to Rosa Delgado' })).toBeVisible();
});

test('modals docs: each dialog in its example, no hand-written block, and the reference lists only its own events', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'modals');
  await expect(page.locator('#modals .doc-example-title').filter({ hasText: /^(Try|Markup)/ })).toHaveCount(0);
  await expect(page.locator('#md-a11y pre')).toHaveCount(0);
  await expect(page.locator('#modals .modal-backdrop:not(.doc-example-preview .modal-backdrop)')).toHaveCount(0);
  const html = await page.locator('#md-basic .doc-example-code pre').first().textContent();
  expect(html).toContain('class="modal-backdrop hidden"');
  expect(html).toContain('modal-footer');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  /* the classes table now has every modal class, with notes, and code in a note is code */
  const classes = page.locator('#modals-classes');
  for (const c of ['modal-xl', 'modal-description', 'modal-divided']) {
    await expect(classes.locator('code', { hasText: new RegExp(`^\\.${c}$`) })).toHaveCount(1);
  }
  await expect(classes.locator('code', { hasText: /^\.form-error$/ })).toHaveCount(0);
  expect(await classes.locator('td.desc').evaluateAll((ds) => ds.some((d) => d.textContent.includes('`')))).toBe(false);
  const reference = await page.locator('#modals-js-api').textContent();
  expect(reference).toContain('webzicon:modal-before-close');
  expect(reference).not.toContain('webzicon:drawer');
  expect(reference).not.toContain('Not yet described');
  await gotoDoc(page, 'drawer');
  /* the drawer's own block; the modal's follows it on purpose (jsUses) */
  const drawerRef = (await page.locator('#drawer-js-api').textContent()).split('WebziconUI.modal')[0];
  expect(drawerRef).toContain('webzicon:drawer-before-close');
  expect(drawerRef).not.toContain('webzicon:modal');
});

test('a dialog footer wraps its buttons on a narrow screen instead of overflowing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await gotoDoc(page, 'modals');
  await page.locator('[data-modal-open="doc-md-static"]').click();
  const footer = page.locator('#doc-md-static .modal-footer');
  await expect(footer).toBeVisible();
  expect(await footer.evaluate((f) => getComputedStyle(f).flexWrap)).toBe('wrap');
  expect(await footer.evaluate((f) => f.scrollWidth <= f.clientWidth)).toBe(true);
});

/* ---------- Popover ---------- */

test('popover docs: a titled panel is a dialog that points at its trigger, and a closing button acts and returns focus', async ({ page }) => {
  await gotoDoc(page, 'popover');
  const hold = page.locator('#doc-pv-hold');
  const trigger = hold.locator('.popover-trigger');
  await trigger.click();
  const panel = page.getByRole('dialog', { name: 'Payment declined' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Email Daniel Bishop' })).toBeFocused();
  /* the pointer sits on the side facing the trigger, under its middle */
  const aim = await page.evaluate(() => {
    const p = document.querySelector('#doc-pv-hold .popover-panel');
    const t = document.querySelector('#doc-pv-hold .popover-trigger').getBoundingClientRect();
    const r = p.getBoundingClientRect();
    const before = getComputedStyle(p, '::before');
    const x = r.left + parseFloat(before.left) + parseFloat(before.width) / 2;
    return { place: p.getAttribute('data-placement'), facing: p.getAttribute('data-placement') === 'bottom' ? r.top >= t.bottom : r.bottom <= t.top, off: Math.abs(x - (t.left + t.width / 2)), content: before.content };
  });
  expect(aim.content).not.toBe('none');
  expect(aim.facing).toBe(true);
  expect(aim.off).toBeLessThan(2);
  await panel.getByRole('button', { name: 'Retry payment' }).click();
  await expect(hold.locator('.popover-panel')).toHaveClass(/hidden/);
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText('Payment details');
  await expect(page.locator('#doc-pv-status')).toHaveText('Paid');
  await expect(page.locator('.toast', { hasText: 'Payment for WZ-2026-0042 went through' })).toBeVisible();
});

test('info tips: normal weight inside a label, a rich tip moved in from a hidden element, and the pointer on the icon', async ({ page }) => {
  await gotoDoc(page, 'popover');
  const fee = page.getByRole('button', { name: 'About the restocking fee' });
  await fee.click();
  const feePanel = page.locator('.info-tip-wrap .popover-panel').first();
  await expect(feePanel).toContainText('Enter 0 to waive it.');
  expect(await feePanel.evaluate((p) => getComputedStyle(p).fontWeight)).toBe('400');
  const aim = await page.evaluate(() => {
    const p = document.querySelector('.info-tip-wrap .popover-panel');
    const t = document.querySelector('.info-tip').getBoundingClientRect();
    const r = p.getBoundingClientRect();
    const before = getComputedStyle(p, '::before');
    return Math.abs(r.left + parseFloat(before.left) + parseFloat(before.width) / 2 - (t.left + t.width / 2));
  });
  expect(aim).toBeLessThan(2);
  await page.keyboard.press('Escape');
  await expect(fee).toBeFocused();
  await page.getByRole('button', { name: 'About the return window' }).click();
  const rich = page.getByRole('dialog', { name: 'Return window' });
  await expect(rich).toBeVisible();
  await expect(rich.getByRole('link', { name: 'Read the returns policy' })).toBeFocused();
  expect(await page.locator('#doc-pv-window-help').evaluate((d) => d.hidden || !d.closest('.popover-panel'))).toBe(false);
});

test('a hover card stays open when its name is clicked, shows on focus without taking it, and hands focus back to its name', async ({ page }) => {
  await gotoDoc(page, 'popover');
  const card = page.locator('#doc-pv-person');
  const trigger = card.locator('.popover-trigger');
  const panel = card.locator('.popover-panel');
  await trigger.hover();
  await expect(panel).not.toHaveClass(/hidden/);
  await trigger.click();
  await page.waitForTimeout(300);
  await expect(panel).not.toHaveClass(/hidden/);
  await expect(page.getByRole('dialog', { name: 'Maria Alvarez' })).toBeVisible();
  /* (Safari does not focus a clicked button, so focus may still be on the
     page here; Escape still reaches the card and hands focus to the name) */
  await page.keyboard.press('Escape');
  await expect(panel).toHaveClass(/hidden/);
  await expect(trigger).toBeFocused();
  /* keyboard: focus shows the card and stays on the name; Tab moves in */
  await page.mouse.move(5, 5);
  await trigger.blur();
  await trigger.focus();
  await expect(panel).not.toHaveClass(/hidden/);
  await expect(trigger).toBeFocused();
  /* Safari's Tab skips links unless the reader turns that on, so WebKit
     moves to the card's link directly; the others Tab there */
  const link = card.getByRole('link', { name: 'See products in review' });
  if (test.info().project.name === 'webkit') await link.focus();
  else await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  /* the pointer leaving while focus is in the card brings focus back to the name */
  await trigger.hover();
  await page.mouse.move(5, 5);
  await expect(panel).toHaveClass(/hidden/, { timeout: 3000 });
  await expect(trigger).toBeFocused();
});

test('an open popup closes once its trigger scrolls out of view, without scrolling the page back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoDoc(page, 'popover');
  const trigger = page.locator('#doc-pv-hold .popover-trigger');
  await trigger.click();
  const panel = page.locator('#doc-pv-hold .popover-panel');
  await expect(panel).not.toHaveClass(/hidden/);
  /* a small scroll keeps it open and on its trigger */
  const scroller = () => page.evaluate(() => {
    const m = document.querySelector('main.shell-workspace');
    return m && m.scrollHeight > m.clientHeight ? m.scrollTop : window.scrollY;
  });
  const scrollBy = (dy) => page.evaluate((d) => {
    const m = document.querySelector('main.shell-workspace');
    if (m && m.scrollHeight > m.clientHeight) m.scrollBy(0, d); else window.scrollBy(0, d);
  }, dy);
  await scrollBy(40);
  await page.waitForTimeout(150);
  await expect(panel).not.toHaveClass(/hidden/);
  const top = await trigger.evaluate((t) => t.getBoundingClientRect().bottom);
  await scrollBy(Math.ceil(top) + 20);
  await expect(panel).toHaveClass(/hidden/);
  const after = await scroller();
  await expect(trigger).toBeFocused();
  await page.waitForTimeout(150);
  expect(await scroller()).toBe(after);
  /* every popup does the same: a dropdown */
  await gotoDoc(page, 'dropdowns');
  const dd = page.locator('#doc-dd-trigger');
  await dd.click();
  await expect(page.locator('#doc-dd-status .dropdown-menu')).not.toHaveClass(/hidden/);
  const ddBottom = await dd.evaluate((t) => t.getBoundingClientRect().bottom);
  await scrollBy(Math.ceil(ddBottom) + 20);
  await expect(page.locator('#doc-dd-status .dropdown-menu')).toHaveClass(/hidden/);
  await expect(dd).toHaveAttribute('aria-expanded', 'false');
});

test('popover docs: no inline styles in the examples, short titles, and every popover class in the table', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'popover');
  await expect(page.locator(':is(#popover, #info-tip, #hover-card) .doc-example-preview [style]')).toHaveCount(0);
  await expect(page.locator(':is(#popover, #info-tip, #hover-card) .doc-example-title').filter({ hasText: /^Try/ })).toHaveCount(0);
  const html = await page.locator('#popover-basic .doc-example-code pre').first().textContent();
  expect(html).toContain('popover-title');
  expect(html).toContain('data-popover-close');
  const classes = page.locator('#popover-classes');
  for (const c of ['popover-title', 'popover-actions', 'popover-panel-sm', 'info-tip']) {
    const row = classes.locator('tr', { has: page.locator('code', { hasText: new RegExp(`^\\.${c}$`) }) });
    await expect(row).toHaveCount(1);
    await expect(row.locator('td.desc')).not.toBeEmpty();
  }
  await expect(classes.locator('code', { hasText: /^\.popover-body$/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

/* ---------- Tooltip ---------- */

test('a truncated button shows an ellipsis and keeps the start of its label', async ({ page }) => {
  await gotoDoc(page, 'tooltip');
  const r = await page.evaluate(() => {
    const b = document.createElement('button');
    b.className = 'btn btn-outline truncate';
    b.style.width = '9rem';
    b.textContent = 'Linen notebook set, three sizes, dotted pages';
    document.querySelector('#tooltip').append(b);
    const range = document.createRange();
    range.selectNodeContents(b);
    const text = range.getClientRects()[0];
    const box = b.getBoundingClientRect();
    const out = { display: getComputedStyle(b).display, overflow: getComputedStyle(b).textOverflow, cut: b.scrollWidth > b.clientWidth, startsInside: text.left >= box.left };
    b.remove();
    return out;
  });
  expect(r).toEqual({ display: 'inline-block', overflow: 'ellipsis', cut: true, startsInside: true });
});

test('tooltip docs: only the cut-off product name gets a tooltip, with its full text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoDoc(page, 'tooltip');
  const names = page.locator('#tt-overflow .doc-tt-name');
  await names.nth(1).hover();
  await expect(page.locator('.tooltip.is-open')).toHaveText('Linen notebook set, three sizes, dotted pages');
  await page.mouse.move(5, 5);
  await expect(page.locator('.tooltip.is-open')).toHaveCount(0);
  await names.nth(0).hover();
  await page.waitForTimeout(800);
  await expect(page.locator('.tooltip.is-open')).toHaveCount(0);
});

test('tooltip docs: Order Desk content, library icons, short titles, no inline styles and no hand-written block', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'tooltip');
  const text = await page.locator('#tooltip').textContent();
  expect(text).not.toContain('decision letter');
  expect(text).not.toContain('letter we sent');
  await expect(page.locator('#tooltip .doc-example-title').filter({ hasText: /^(Try|Preview|Attributes)/ })).toHaveCount(0);
  await expect(page.locator('#tooltip .doc-example-preview [style]')).toHaveCount(0);
  await expect(page.locator('#tooltip .doc-example-preview svg')).toHaveCount(0);
  await expect(page.locator('#tt-a11y pre')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

/* ---------- Avatar ---------- */

test('avatar docs: everyone with a photo shows it, and the photo lies over initials that show if it fails', async ({ page }) => {
  await gotoDoc(page, 'avatar');
  const photo = { KL: 'kim-lee', DM: 'dana-mitchell', MA: 'maria-alvarez', PS: 'priya-shah', OW: 'owen-walsh', JC: 'james-carter' };
  const bare = await page.locator('#avatar .avatar:not(:has(img))').evaluateAll((as) => as.map((a) => a.textContent.trim()));
  for (const initials of bare) expect(Object.keys(photo), `${initials} has a photo`).not.toContain(initials);
  await expect(page.locator('#avatar')).not.toContainText('Karen');
  /* the photo covers the circle, and a photo that fails leaves the initials */
  const r = await page.evaluate(async () => {
    const a = document.createElement('span');
    a.className = 'avatar';
    a.innerHTML = 'KL<img src="data:," alt="">';
    document.querySelector('#avatar').append(a);
    const img = a.querySelector('img');
    await new Promise((res) => { if (img.complete) res(); else { img.onerror = res; img.onload = res; } });
    const cs = getComputedStyle(img);
    const out = { position: cs.position, cover: img.getBoundingClientRect().width === a.getBoundingClientRect().width, loaded: img.naturalWidth > 0, text: a.textContent };
    a.remove();
    return out;
  });
  expect(r).toEqual({ position: 'absolute', cover: true, loaded: false, text: 'KL' });
});

test('an avatar group overlaps by size so initials stay whole, in either order, and the count names the rest', async ({ page }) => {
  await gotoDoc(page, 'avatar');
  const g = await page.evaluate(() => {
    const first = document.querySelector('#av-groups .avatar-group:not(.avatar-group-end-on-top)');
    const end = document.querySelector('#av-groups .avatar-group-end-on-top');
    return {
      overlapSm: getComputedStyle(end.children[1]).marginInlineStart,
      overlap: getComputedStyle(first.children[1]).marginInlineStart,
    };
  });
  expect(g.overlapSm).toBe('-4px');
  expect(g.overlap).toBe('-6px');
  /* whichever circle lies on top, its edge and ring stay clear of the initials under it */
  const clearOf = (sel, endOnTop) => page.locator(sel).evaluateAll((as, e) => as.slice(0, -1).map((a, i) => {
    const next = as[i + 1];
    const under = e ? a : next;
    if (under.querySelector('img')) return true;
    const range = document.createRange();
    range.selectNodeContents(under.firstChild);
    const text = range.getBoundingClientRect();
    return e ? text.right <= next.getBoundingClientRect().left - 2 + 0.5
      : text.left >= a.getBoundingClientRect().right + 2 - 0.5;
  }), endOnTop);
  expect((await clearOf('#av-groups .avatar-group-end-on-top .avatar', true)).every(Boolean)).toBe(true);
  expect((await clearOf('#av-groups .avatar-group:not(.avatar-group-end-on-top) .avatar', false)).every(Boolean)).toBe(true);
  /* the count's tooltip names the rest */
  await page.getByRole('button', { name: '2 more: Owen Walsh and James Carter' }).hover();
  await expect(page.locator('.tooltip.is-open')).toContainText('Owen Walsh and James Carter');
});

test('presence dots grow a little with the avatar and sit on its edge at the lower right; badges sit at the upper right', async ({ page }) => {
  await gotoDoc(page, 'avatar');
  const marks = await page.locator('.doc-av-scale .avatar-wrap').evaluateAll((ws) => ws.map((w) => {
    const a = w.querySelector('.avatar').getBoundingClientRect();
    const d = w.querySelector('.status-dot').getBoundingClientRect();
    const r = a.width / 2;
    const cx = a.left + r; const cy = a.top + r;
    const dx = d.left + d.width / 2 - cx; const dy = d.top + d.height / 2 - cy;
    return {
      dot: Math.round(d.width),
      onEdge: Math.abs(Math.hypot(dx, dy) - r) < 1.5,
      lowerRight: dx > 0 && dy > 0,
    };
  }));
  expect(marks.map((m) => m.dot)).toEqual([8, 10, 12]);
  expect(marks.every((m) => m.onEdge && m.lowerRight)).toBe(true);
  const badges = await page.locator('#av-badges .avatar-wrap').evaluateAll((ws) => ws.map((w) => {
    const a = w.querySelector('.avatar').getBoundingClientRect();
    const b = w.querySelector('.avatar-badge').getBoundingClientRect();
    return b.left + b.width / 2 > a.left + a.width / 2 && b.top + b.height / 2 < a.top + a.height / 2;
  }));
  expect(badges.length).toBe(4);
  expect(badges.every(Boolean)).toBe(true);
  /* an icon in a badge is nearly the badge's size, even inside a list row, and stays clear of its edge */
  const crown = await page.locator('#av-badges .avatar-badge:has(.icon)').evaluate((b) => b.querySelector('.icon').getBoundingClientRect().width / b.getBoundingClientRect().width);
  expect(crown).toBeGreaterThan(0.7);
  expect(crown).toBeLessThan(0.85);
  /* the docs show a dot or a badge on an avatar, not both */
  await expect(page.locator('#avatar .avatar-wrap:has(.status-dot):has(.avatar-badge)')).toHaveCount(0);
  /* every mark carries its own label */
  const unlabeled = await page.locator('#avatar :is(.status-dot, .avatar-badge):not([role="img"][aria-label])').count();
  expect(unlabeled).toBe(0);
});

test('a bordered avatar draws its ring inside in the hue, and the gaps round dots, badges and neighbors are cut out', async ({ page }) => {
  await gotoDoc(page, 'avatar');
  const r = await page.evaluate(() => {
    const bordered = document.querySelector('#av-colors .avatar-bordered');
    const cs = getComputedStyle(bordered);
    const probe = document.createElement('span');
    probe.className = 'tint-amber';
    probe.style.color = 'var(--hue-text)';
    document.body.append(probe);
    const hue = getComputedStyle(probe).color;
    probe.remove();
    const mask = (el) => getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage;
    const dotted = document.querySelector('#av-status .avatar-wrap > .avatar');
    const badged = document.querySelector('#av-badges .avatar-wrap > .avatar');
    const group = [...document.querySelectorAll('#av-groups .avatar-group:not(.avatar-group-end-on-top) > *')];
    const ended = [...document.querySelectorAll('#av-groups .avatar-group-end-on-top > *')];
    return {
      width: cs.outlineWidth, offset: cs.outlineOffset, color: cs.outlineColor, hue, size: bordered.getBoundingClientRect().width,
      dotCut: /radial-gradient/.test(mask(dotted)), badgeCut: /radial-gradient/.test(mask(badged)),
      painted: [...document.querySelectorAll('#avatar :is(.status-dot, .avatar-badge, .avatar-group > *)')].some((e) => getComputedStyle(e).boxShadow !== 'none'),
      firstOnTop: group.map((e) => /radial-gradient/.test(mask(e))),
      endOnTop: ended.map((e) => /radial-gradient/.test(mask(e))),
    };
  });
  expect(r.width).toBe('2px');
  expect(r.offset).toBe('-2px');
  expect(r.color).toBe(r.hue);
  expect(r.size).toBe(40);
  expect(r.dotCut).toBe(true);
  expect(r.badgeCut).toBe(true);
  expect(r.painted).toBe(false);
  /* first on top: every later avatar is cut; end on top: every earlier one */
  expect(r.firstOnTop).toEqual([false, true, true, true, true]);
  expect(r.endOnTop).toEqual([true, true, true, false]);
});

test('avatar docs: the contact card opens from the avatar, names the person and closes from Message', async ({ page }) => {
  await gotoDoc(page, 'avatar');
  const trigger = page.getByRole('button', { name: 'Dana Mitchell' }).last();
  await trigger.click();
  const card = page.getByRole('dialog', { name: 'Dana Mitchell' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Team lead');
  await expect(card.getByRole('link', { name: 'dana@example.com' })).toBeVisible();
  await card.getByRole('button', { name: 'Message' }).click();
  await expect(card).toBeHidden();
  await expect(page.locator('.toast', { hasText: 'Chat with Dana Mitchell opened' })).toBeVisible();
});

test('avatar docs: short titles, no inline styles, no hand-written block, CSS only, and every class described', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'avatar');
  await expect(page.locator('#avatar .doc-example-title').filter({ hasText: /^(Preview|Classes)$/ })).toHaveCount(0);
  await expect(page.locator('#avatar .doc-example-preview [style]')).toHaveCount(0);
  await expect(page.locator('#av-a11y pre')).toHaveCount(0);
  await expect(page.locator('.doc-requires .badge')).toHaveText('CSS only');
  const empty = await page.locator('#avatar-classes td.desc').evaluateAll((ds) => ds.filter((d) => !d.textContent.trim()).length);
  expect(empty).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

/* ----------  Badges  ---------- */

test('badges step up in type and icon across the three sizes, and an outline never changes the size', async ({ page }) => {
  await gotoDoc(page, 'badges');
  const measure = (cls) => page.evaluate((c) => {
    const b = document.createElement('span');
    b.className = c;
    b.innerHTML = '<span class="icon icon-shipping" aria-hidden="true"></span>Shipped';
    document.querySelector('#badge-sizes .doc-example-preview').append(b);
    const r = b.getBoundingClientRect();
    const out = { font: parseFloat(getComputedStyle(b).fontSize), icon: Math.round(b.querySelector('.icon').getBoundingClientRect().width), w: r.width, h: r.height };
    b.remove();
    return out;
  }, cls);
  const sm = await measure('badge badge-teal badge-sm');
  const md = await measure('badge badge-teal');
  const lg = await measure('badge badge-teal badge-lg');
  expect(sm.font).toBeLessThan(md.font);
  expect(md.font).toBeLessThan(lg.font);
  expect([sm.icon, md.icon, lg.icon]).toEqual([12, 14, 16]);
  expect(sm.h).toBeLessThan(md.h);
  expect(md.h).toBeLessThan(lg.h);
  for (const size of ['badge-sm', '', 'badge-lg']) {
    const filled = await measure(`badge badge-purple ${size}`);
    const outlined = await measure(`badge badge-purple badge-outline ${size}`);
    expect(outlined.w).toBeCloseTo(filled.w, 1);
    expect(outlined.h).toBeCloseTo(filled.h, 1);
  }
});

test('an empty count bubble is cut out of its control until the control takes focus; a number keeps a ring that a knob recolors', async ({ page }) => {
  await gotoDoc(page, 'badges');
  const anchors = page.locator('#badge-count .badge-anchor');
  const dotControl = anchors.nth(1).locator('button');
  await expect(anchors.nth(1).locator('.notification-badge')).toBeEmpty();
  expect(await dotControl.evaluate((b) => getComputedStyle(b).maskImage)).toContain('radial-gradient');
  /* the hole is centered on the dot */
  const centers = await anchors.nth(1).evaluate((a) => {
    const c = a.querySelector('button').getBoundingClientRect();
    const d = a.querySelector('.notification-badge').getBoundingClientRect();
    return { dx: c.right - (d.left + d.width / 2), dy: (d.top + d.height / 2) - c.top };
  });
  expect(Math.abs(centers.dx - 3)).toBeLessThan(0.75);
  expect(Math.abs(centers.dy - 3)).toBeLessThan(0.75);
  await dotControl.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  if (await dotControl.evaluate((b) => b.matches(':focus-visible'))) {
    expect(await dotControl.evaluate((b) => getComputedStyle(b).maskImage)).toBe('none');
  }
  /* a numbered bubble leaves its control whole and draws a ring instead */
  const numbered = anchors.nth(0);
  expect(await numbered.locator('button').evaluate((b) => getComputedStyle(b).maskImage)).toBe('none');
  const ring = await numbered.locator('.notification-badge').evaluate((b) => getComputedStyle(b).boxShadow);
  expect(ring).toContain('2px');
  await numbered.evaluate((a) => a.style.setProperty('--notification-badge-ring', 'rgb(1, 2, 3)'));
  expect(await numbered.locator('.notification-badge').evaluate((b) => getComputedStyle(b).boxShadow)).toContain('rgb(1, 2, 3)');
  /* the colored bubbles differ from the red default, and every bubble is hidden with its count in the label */
  const bg = (loc) => loc.evaluate((b) => getComputedStyle(b).backgroundColor);
  const red = await bg(numbered.locator('.notification-badge'));
  expect(await bg(page.locator('#badge-count .notification-badge-neutral'))).not.toBe(red);
  expect(await bg(page.locator('#badge-count .notification-badge-info'))).not.toBe(red);
  const bubbles = await page.locator('#badge-count .badge-anchor').evaluateAll((as) => as.map((a) => ({
    hidden: a.querySelector('.notification-badge').getAttribute('aria-hidden'),
    label: a.querySelector('button').getAttribute('aria-label') || '',
    count: a.querySelector('.notification-badge').textContent.replace('+', ''),
  })));
  expect(bubbles.length).toBe(4);
  for (const b of bubbles) {
    expect(b.hidden).toBe('true');
    if (b.count) expect(b.label).toContain(b.count);
  }
});

test('badges docs: tab counts sit inside their tabs, the empty tab has none, and the tabs switch', async ({ page }) => {
  await gotoDoc(page, 'badges');
  const tabs = page.locator('#badge-tabs .doc-example-preview .tab-btn');
  await expect(tabs.nth(0)).toHaveAccessibleName('Orders 12');
  await expect(tabs.nth(1)).toHaveAccessibleName('Returns 3');
  await expect(tabs.nth(2).locator('.badge')).toHaveCount(0);
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#doc-bd-tab-returns')).toBeVisible();
  await expect(page.locator('#doc-bd-tab-orders')).toBeHidden();
});

test('badges docs: the orders table fits a phone by folding the total under the customer, and shows a Total column on a laptop', async ({ page }) => {
  const table = '#badge-context .table-container';
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'badges');
  expect(await page.locator(table).evaluate((t) => t.scrollWidth - t.clientWidth)).toBe(0);
  await expect(page.locator(`${table} th`, { hasText: 'Total' })).toBeHidden();
  await expect(page.locator(`${table} .doc-bd-narrow`).first()).toHaveText(' · $248.00');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator(`${table} th`, { hasText: 'Total' })).toBeVisible();
  await expect(page.locator(`${table} .doc-bd-narrow`).first()).toBeHidden();
});

test('badges docs: Order Desk words, no aria-label on a badge, tints as shared modifiers, every class described, and no repeated anatomy', async ({ page }) => {
  await gotoDoc(page, 'badges');
  const text = await page.locator('#badges').innerText();
  for (const word of ['In review', 'Needs documents', 'Escalated', 'Evidence', 'Queries', 'Declined', 'colour']) {
    expect(text, word).not.toContain(word);
  }
  await expect(page.locator('#badge-colors .badge')).toHaveCount(8 + 21);
  await expect(page.locator('#badges :is(.badge, .notification-badge)[aria-label]')).toHaveCount(0);
  /* (the tabs script sets its indicator's position as a style; nothing else may) */
  await expect(page.locator('#badges .doc-example-preview [style]:not(.tab-nav)')).toHaveCount(0);
  await expect(page.locator('#badges .doc-example-title').filter({ hasText: /^(Preview|Classes)$/ })).toHaveCount(0);
  await expect(page.locator('.doc-requires .badge')).toHaveText('CSS only');
  const rows = await page.locator('#badges-classes tbody tr').evaluateAll((trs) => trs.map((tr) => ({
    cls: tr.cells[0].textContent.trim(), role: tr.cells[1].textContent.trim(), note: tr.cells[2].textContent.trim(),
  })));
  expect(rows.filter((r) => !r.note).map((r) => r.cls)).toEqual([]);
  const tints = rows.filter((r) => r.cls.startsWith('.tint-'));
  expect(tints.length).toBeGreaterThan(0);
  for (const t of tints) expect(t.role).toMatch(/^Modifier, on /);
  expect(rows.find((r) => r.cls === '.badge-teal').note).toContain('teal');
  const parts = await page.locator('#badges-anatomy .anatomy-part').evaluateAll((ps) => ps.map((p) => p.textContent.replace(/\s+/g, ' ').trim()));
  expect(new Set(parts).size).toBe(parts.length);
  await expect(page.locator('#badges-anatomy .anatomy-part code').first()).toHaveText('<span class="badge-anchor">');
});

test('a filter chip and a tag are one pill: same size and neutral fill, both take a tint, and remove buttons show their hover in dark mode', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('webzicon-ui-theme', 'dark'));
  await gotoDoc(page, 'badges');
  const family = page.locator('#badge-family');
  const chip = family.locator('.chip');
  const tag = family.locator('.tag-chip');
  const look = (loc) => loc.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { h: Math.round(el.getBoundingClientRect().height), pad: cs.padding, font: cs.fontSize, weight: cs.fontWeight, bg: cs.backgroundColor, color: cs.color, radius: cs.borderRadius };
  });
  expect(await look(tag)).toEqual(await look(chip));
  /* a tint on the chip, or on the tag input for every tag in it, colors them alike */
  const neutral = (await look(chip)).bg;
  await chip.evaluate((c) => c.classList.add('tint-blue'));
  await family.locator('.tag-input').evaluate((t) => t.classList.add('tint-blue'));
  const tinted = await look(chip);
  expect(tinted.bg).not.toBe(neutral);
  expect((await look(tag)).bg).toBe(tinted.bg);
  expect((await look(tag)).color).toBe(tinted.color);
  /* a tag added later takes the tint from its tag input */
  await family.locator('.tag-input-field').fill('Wholesale');
  await family.locator('.tag-input-field').press('Enter');
  await expect(tag).toHaveCount(2);
  expect((await look(tag.nth(1))).bg).toBe(tinted.bg);
  /* the hover is drawn from the chip's own text color, so it shows on a dark chip */
  for (const sel of ['.chip-remove', '.tag-remove']) {
    const btn = family.locator(sel).first();
    const before = await btn.evaluate((b) => getComputedStyle(b).backgroundColor);
    await btn.hover();
    const after = await btn.evaluate((b) => getComputedStyle(b).backgroundColor);
    expect(after, sel).not.toBe(before);
    expect(after, sel).not.toMatch(/^rgba\(0, 0, 0/);
  }
});

test('badges docs: the family section sets badge, count chip, pressable chip, filter chip and tag side by side, and the pages link to each other', async ({ page }) => {
  await gotoDoc(page, 'badges');
  const items = page.locator('#badge-family .list-group-item');
  await expect(items).toHaveCount(5);
  const kinds = await items.evaluateAll((li) => li.map((i) => i.querySelector('strong').textContent));
  expect(kinds).toEqual(['Badge.', 'Count chip.', 'Pressable chip.', 'Filter chip.', 'Tag.']);
  for (const [i, sel] of [[0, '.badge'], [1, '.count-chip'], [2, '.chip-toggle[aria-pressed]'], [3, '.chip .chip-remove[aria-label]'], [4, '.tag-input .tag-chip .tag-remove[aria-label]']]) {
    await expect(items.nth(i).locator(sel)).toHaveCount(1);
  }
  await expect(page.locator('#badge-family a[href*="tag-input"]')).toHaveCount(1);
  await expect(page.locator('#badge-family a[href*="filter-bar"]')).toHaveCount(3);
  /* the intro, When to use and Accessibility point at the family rather than only at the filter bar */
  await expect(page.locator('#badges > .doc-section-desc a[href="#badge-family"]')).toHaveCount(1);
  await expect(page.locator('#badge-a11y a[href="#badge-family"]')).toHaveCount(1);
  await expect(page.locator('#badge-outline a[href*="tag-input"]')).toHaveCount(1);
  /* the pressable chip toggles and the filter chip comes off */
  const rush = items.nth(2).locator('.chip-toggle');
  await rush.click();
  await expect(rush).toHaveAttribute('aria-pressed', 'false');
  await items.nth(3).locator('.chip-remove').click();
  await expect(items.nth(3).locator('.chip')).toHaveCount(0);
  /* one column on a phone, with nothing pushing past the page */
  await page.setViewportSize({ width: 375, height: 800 });
  const cols = await items.first().evaluate((li) => getComputedStyle(li).gridTemplateColumns.split(' ').length);
  expect(cols).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);

  await gotoDoc(page, 'tag-input');
  await expect(page.locator('#tag-input-when a[href*="badges"][href$="#badge-family"]')).toHaveCount(1);
  await expect(page.locator('#tag-input-when a[href*="filter-bar"][href$="#fb-chips"]')).toHaveCount(1);
  await gotoDoc(page, 'filter-bar');
  await expect(page.locator('#filter-bar-when a[href*="badges"][href$="#badge-family"]')).toHaveCount(1);
});

test('calendar: the month buttons keep focus, the grid is named by its month, and a new month fires calendar-month with its range', async ({ page }) => {
  await gotoDoc(page, 'calendar');
  const cal = page.locator('#doc-calendar');
  await expect(cal.locator('.calendar-grid')).toHaveCount(1);
  /* the host's aria-label is spoken through a group role */
  await expect(cal).toHaveAttribute('role', 'group');
  await expect(cal).toHaveAccessibleName('Shipping schedule');
  await expect(cal.locator('.calendar-grid')).toHaveAccessibleName('September 2026');
  await page.evaluate(() => {
    window.__months = [];
    document.getElementById('doc-calendar').addEventListener('webzicon:calendar-month', (e) => window.__months.push(e.detail));
  });
  const next = cal.getByRole('button', { name: 'Next month' });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(cal.locator('.calendar-label')).toHaveText('October 2026');
  await expect(next).toBeFocused();
  await expect(cal.locator('.calendar-grid')).toHaveAccessibleName('October 2026');
  expect(await page.evaluate(() => window.__months)).toEqual([
    { year: 2026, month: 9, first: '10/01/2026', last: '10/31/2026', from: '09/27/2026', to: '11/07/2026' },
  ]);
  /* Today goes back to the pinned today, which takes the tab stop */
  await cal.getByRole('button', { name: 'Today' }).click();
  await expect(cal.locator('.calendar-label')).toHaveText('September 2026');
  await expect(cal.locator('.calendar-day.is-today')).toHaveAttribute('data-date', '09/14/2026');
  await expect(cal.locator('.calendar-day[tabindex="0"]')).toHaveAttribute('data-date', '09/14/2026');
  expect(await page.evaluate(() => window.__months.length)).toBe(2);
  /* the arrows still cross into the next month, and that fires the event too */
  await cal.locator('[data-date="09/30/2026"]').click();
  await page.keyboard.press('ArrowRight');
  await expect(cal.locator('.calendar-label')).toHaveText('October 2026');
  await expect(cal.locator('[data-date="10/01/2026"]')).toBeFocused();
  expect(await page.evaluate(() => window.__months.length)).toBe(3);
});

test('calendar: a chosen day is marked in place and the list beside it follows, loading each month as it shows', async ({ page }) => {
  await gotoDoc(page, 'calendar');
  const cal = page.locator('#doc-cal-split');
  await expect(cal.locator('.calendar-grid')).toHaveCount(1);
  /* opens with the 14th chosen */
  await expect(cal.locator('.calendar-day.is-selected')).toHaveAttribute('data-date', '09/14/2026');
  await expect(cal.locator('td[aria-selected="true"] [data-date="09/14/2026"]')).toHaveCount(1);
  const day = cal.locator('[data-date="09/18/2026"]');
  await day.click();
  await expect(day).toBeFocused();
  await expect(cal.locator('.calendar-day.is-selected')).toHaveCount(1);
  await expect(cal.locator('td[aria-selected="true"]')).toHaveCount(1);
  await expect(day).toHaveClass(/is-selected/);
  await expect(page.locator('#doc-cal-day-title')).toHaveText('Friday, September 18');
  await expect(page.locator('#doc-cal-day-list .doc-cal-what')).toHaveText(['Inventory count']);
  await expect(page.locator('#doc-cal-day-list .doc-cal-meta')).toHaveText(['7:00 AM · Thomas Brennan']);
  /* an empty day says so */
  await cal.locator('[data-date="09/16/2026"]').click();
  await expect(page.locator('#doc-cal-day-list')).toHaveText('Nothing scheduled.');
  /* the selection stays marked under the pointer, and shows a ring */
  const ring = await cal.locator('[data-date="09/16/2026"]').evaluate((el) => getComputedStyle(el).boxShadow);
  expect(ring).not.toBe('none');
  /* September loaded only the days its grid draws; October loads its own */
  await expect(cal.locator('[data-date="10/12/2026"] .calendar-event')).toHaveCount(0);
  await cal.getByRole('button', { name: 'Next month' }).click();
  await expect(cal.locator('[data-date="10/12/2026"] .calendar-event')).toHaveText(['Wholesale orders ship']);
  await expect(cal.locator('[data-date="10/30/2026"] .calendar-event')).toHaveText(['Month-end close']);
});

test('calendar: events take any tint, older variants and a tint on the host, and their text is readable', async ({ page }) => {
  await gotoDoc(page, 'calendar');
  const cal = page.locator('#doc-calendar');
  await expect(cal.locator('.calendar-grid')).toHaveCount(1);
  const chip = cal.locator('[data-date="09/22/2026"] .calendar-event');
  await expect(chip).toHaveClass(/tint-violet/);
  const colors = await page.evaluate(() => {
    const probe = (cls) => {
      const el = document.createElement('span');
      el.className = cls;
      document.body.appendChild(el);
      const bg = getComputedStyle(el).backgroundColor;
      el.remove();
      return bg;
    };
    const host = document.createElement('div');
    host.className = 'calendar tint-teal';
    document.querySelector('.doc-example-preview').appendChild(host);
    const api = WebziconUI.calendar.init(host, { month: 8, year: 2026, events: [
      { date: '09/02/2026', label: 'Plain' },
      { date: '09/03/2026', label: 'Old warning', variant: 'warning' },
      { date: '09/04/2026', label: 'Bad tint', tint: 'teal x' },
    ] });
    const bg = (d) => getComputedStyle(host.querySelector(`[data-date="${d}"] .calendar-event`)).backgroundColor;
    const out = { plain: bg('09/02/2026'), warning: bg('09/03/2026'), bad: host.querySelector('[data-date="09/04/2026"] .calendar-event').className,
      teal: probe('calendar-event tint-teal'), amber: probe('calendar-event tint-amber'), violet: probe('calendar-event tint-violet'), api: Object.keys(api).sort() };
    host.remove();
    return out;
  });
  expect(colors.plain).toBe(colors.teal);
  expect(colors.warning).toBe(colors.amber);
  expect(colors.bad).toBe('calendar-event');
  expect(colors.api).toEqual(['goTo', 'setEvents']);
  expect(await chip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(colors.violet);
  /* no smaller than the library's smallest text */
  const size = await chip.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(12);
});

test('calendar: a narrow calendar draws dots and "+1", weeks can start on Monday, and Home and End follow that week', async ({ page }) => {
  await gotoDoc(page, 'calendar');
  const cal = page.locator('#doc-cal-narrow');
  await expect(cal.locator('.calendar-grid')).toHaveCount(1);
  await expect(cal.locator('th').first()).toHaveText('Mo');
  await expect(cal.locator('.calendar-day').first()).toHaveAttribute('data-date', '08/31/2026');
  const dot = cal.locator('[data-date="09/22/2026"] .calendar-event');
  const box = await dot.boundingBox();
  expect(box.width).toBeLessThanOrEqual(9);
  expect(box.height).toBeLessThanOrEqual(9);
  const busy = cal.locator('[data-date="09/14/2026"]');
  await expect(busy.locator('.calendar-more')).toHaveText('+1 more');
  expect(await busy.locator('.calendar-more-word').evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  /* the names are still spoken */
  await expect(busy).toHaveAccessibleName(/^September 14\s*, 2026, 4 events: Rush orders due out\s*, Supplier delivery\s*, Returns review\s*, \+1 more\s*: Refund batch sent$/);
  await cal.locator('[data-date="09/16/2026"]').click();
  await page.keyboard.press('Home');
  await expect(cal.locator('[data-date="09/14/2026"]')).toBeFocused();
  await page.keyboard.press('End');
  await expect(cal.locator('[data-date="09/20/2026"]')).toBeFocused();
});

test('calendar: the grid fills its example, sits beside its list on a wide screen and turns to dots on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1400 });
  await gotoDoc(page, 'calendar');
  const split = page.locator('#doc-cal-split');
  await expect(split.locator('.calendar-grid')).toHaveCount(1);
  const grid = await split.boundingBox();
  const list = await page.locator('#doc-cal-day-list').boundingBox();
  expect(list.x).toBeGreaterThan(grid.x + grid.width);
  /* no cap on the main demo: it spans its preview */
  const main = await page.locator('#doc-calendar').boundingBox();
  const preview = await page.locator('#doc-calendar').locator('xpath=..').boundingBox();
  expect(main.width).toBeGreaterThan(preview.width * 0.9);

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await page.locator('body[data-page="calendar"]').waitFor();
  await expect(page.locator('#doc-calendar .calendar-grid')).toHaveCount(1);
  const dot = await page.locator('#doc-calendar [data-date="09/22/2026"] .calendar-event').boundingBox();
  expect(dot.width).toBeLessThanOrEqual(9);
  /* the list goes beneath the grid */
  const g = await page.locator('#doc-cal-split').boundingBox();
  const l = await page.locator('#doc-cal-day-list').boundingBox();
  expect(l.y).toBeGreaterThan(g.y + g.height - 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('charts: every mark is named, the chart is one tab stop, and the arrows move between marks showing each tooltip', async ({ page }) => {
  await gotoDoc(page, 'charts');
  const donut = page.locator('#doc-ch-status');
  await expect(donut).toHaveAttribute('role', 'figure');
  await expect(donut).toHaveAttribute('aria-label', 'Orders by status');
  const slices = donut.locator('.chart-slice');
  await expect(slices).toHaveCount(4);
  await expect(slices.first()).toHaveAccessibleName('Shipped: 796 (62%)');
  /* one tab stop: the first slice takes it, the rest wait for the arrows */
  await expect(donut.locator('[tabindex="0"]')).toHaveCount(1);
  await slices.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(slices.nth(1)).toBeFocused();
  await expect(donut.locator('[tabindex="0"]')).toHaveCount(1);
  const tip = page.locator('.tooltip');
  await expect(tip.locator('.tooltip-title')).toHaveText('Processing');
  await expect(tip.locator('.tooltip-body')).toHaveText('312 (24%)');
  await page.keyboard.press('End');
  await expect(slices.nth(3)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(slices.nth(0)).toBeFocused();

  /* a column chart's period lists every series in its tooltip, one per line */
  const cols = page.locator('#doc-ch-channels');
  const jun = cols.locator('.chart-slot').first();
  await expect(jun).toHaveAccessibleName('Jun: Online: 612, Phone: 214');
  await jun.focus();
  await page.keyboard.press('ArrowRight');
  await expect(cols.locator('.chart-slot').nth(1)).toBeFocused();
  await expect(tip.locator('.tooltip-body')).toHaveText('Online: 655\nPhone: 198', { useInnerText: true });
  /* the value labels and gridlines are not read out */
  await expect(cols.locator('.chart-y')).toHaveAttribute('aria-hidden', 'true');
  await expect(cols.locator('.chart-x')).toHaveAttribute('aria-hidden', 'true');
});

test('charts: update() redraws in place, keeps focus, and drawing twice never stacks a second copy', async ({ page }) => {
  await gotoDoc(page, 'charts');
  const cols = page.locator('#doc-ch-channels');
  await expect(cols.locator('.chart-col')).toHaveCount(12);
  /* the switch stacks the channels: one column per month, totals in the tooltip */
  await page.locator('#doc-ch-stack-switch button[value="stacked"]').click();
  await expect(cols.locator('.chart-col')).toHaveCount(6);
  await expect(cols.locator('.chart-slot').last()).toHaveAccessibleName('Nov: Online: 806, Phone: 176, Total: 982');
  /* focus stays on the same period through an update */
  const sep = cols.locator('.chart-slot').nth(3);
  await sep.focus();
  await page.evaluate(() => document.getElementById('doc-ch-channels').wzChart.update({ stacked: false }));
  await expect(cols.locator('.chart-col')).toHaveCount(12);
  await expect(cols.locator('.chart-slot').nth(3)).toBeFocused();
  /* a second call on the same element replaces the first drawing */
  const counts = await page.evaluate(() => {
    const host = document.getElementById('doc-ch-status');
    const api = WebziconUI.chart.donut(host, { data: [{ label: 'A', value: 1 }, { label: 'B', value: 2 }] });
    const bar = document.getElementById('doc-ch-region');
    WebziconUI.chart.bar(bar, { data: [{ label: 'A', value: 1 }] });
    return { svgs: host.querySelectorAll('svg').length, slices: host.querySelectorAll('.chart-slice').length,
      rows: bar.querySelectorAll('.chart-row').length, keys: Object.keys(api).sort(), same: host.wzChart === api };
  });
  expect(counts).toEqual({ svgs: 1, slices: 2, rows: 1, keys: ['update'], same: true });
});

test('charts: bars share one color and stack several series; columns start at zero on round steps; lines label their end', async ({ page }) => {
  await gotoDoc(page, 'charts');
  const region = page.locator('#doc-chart-bar');
  const fills = await region.locator('.chart-fill').evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(new Set(fills).size).toBe(1);
  await expect(region.locator('.chart-row-label')).toHaveText(['Northeast', 'Southeast', 'Midwest', 'West', 'Southwest']);
  await expect(region.locator('.chart-row-value')).toHaveText(['412', '296', '238', '214', '124']);
  /* the largest bar spans its track */
  await expect.poll(() => region.locator('.chart-fill').first().evaluate((el) => el.getBoundingClientRect().width / el.parentElement.getBoundingClientRect().width)).toBeGreaterThan(0.99);
  /* a palette hue takes the palette's shade: orange is --chart-2 */
  const tinted = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--chart-2)';
    document.body.appendChild(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return { want, got: getComputedStyle(document.querySelectorAll('#doc-ch-region .chart-fill')[4]).backgroundColor };
  });
  expect(tinted.got).toBe(tinted.want);
  const onTime = page.locator('#doc-ch-ontime');
  await expect(onTime.locator('.chart-row').first()).toHaveAccessibleName('Northeast: On time: 388, Late: 24, Total: 412');
  await expect(onTime.locator('.chart-legend li')).toHaveText(['On time', 'Late']);
  /* the part-to-whole bar has no label column */
  await expect(page.locator('#doc-ch-stage .chart-rows')).toHaveClass(/chart-rows-bare/);

  await expect(page.locator('#doc-ch-channels .chart-y span:not(.chart-y-size)')).toHaveText(['0', '200', '400', '600', '800', '1,000']);
  await expect(page.locator('#doc-ch-revenue .chart-y span:not(.chart-y-size)')).toHaveText(['$0k', '$10k', '$20k', '$30k', '$40k']);
  await expect(page.locator('#doc-ch-revenue .chart-end')).toHaveText('$31.6k');
  await expect(page.locator('#doc-ch-weeks .chart-legend-line li')).toHaveText(['This year', 'Last year']);
  await expect(page.locator('#doc-ch-weeks .chart-line')).toHaveCount(2);
  await expect(page.locator('#doc-ch-revenue .chart-area-fill')).toHaveCount(1);
});

test('charts: the table option draws the same figures, on screen or for screen readers only', async ({ page }) => {
  await gotoDoc(page, 'charts');
  const pair = page.locator('#doc-ch-pair');
  const table = pair.locator('.chart-table table');
  await expect(table.locator('thead th')).toHaveText(['Status', 'Orders', 'Share']);
  await expect(table.locator('tbody th')).toHaveText(['Shipped', 'Processing', 'On hold', 'Canceled']);
  await expect(table.locator('tbody tr').first().locator('td')).toHaveText(['796', '62%']);
  await expect(table.locator('caption')).toHaveText('Orders by status');
  /* the table carries the colors, so there is no separate legend */
  await expect(pair.locator('.chart-legend')).toHaveCount(0);
  await expect(table.locator('tbody .chart-swatch')).toHaveCount(4);
  const hidden = await page.evaluate(() => {
    const host = document.createElement('div');
    document.querySelector('.doc-example-preview').appendChild(host);
    WebziconUI.chart.column(host, { label: 'Hidden', labels: ['A', 'B'], data: [3, 4], table: 'hidden' });
    const wrap = host.querySelector('.chart-table');
    const out = { cls: wrap.className, rows: wrap.querySelectorAll('tbody tr').length, height: wrap.getBoundingClientRect().height };
    host.remove();
    return out;
  });
  expect(hidden.cls).toContain('sr-only');
  expect(hidden.rows).toBe(2);
  expect(hidden.height).toBeLessThanOrEqual(1);
});

test('charts: the eight chart colors keep 3:1 against the page in light mode and 5:1 in dark mode', async ({ page }) => {
  for (const theme of ['light', 'dark']) {
    await page.addInitScript((t) => localStorage.setItem('webzicon-ui-theme', t), theme);
    await gotoDoc(page, 'charts');
    const ratios = await page.evaluate(() => {
      const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = (c) => rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
        .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      const probe = document.createElement('span');
      document.body.appendChild(probe);
      const read = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
      const surfaces = ['--surface', '--surface-sunken'].map(read);
      const out = [];
      for (let n = 1; n <= 8; n++) {
        const c = read(`--chart-${n}`);
        for (const s of surfaces) {
          const a = lum(c); const b = lum(s);
          out.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
        }
      }
      probe.remove();
      return out;
    });
    expect(Math.min(...ratios), theme).toBeGreaterThanOrEqual(theme === 'dark' ? 5 : 3);
  }
});

test('charts: the cards grow with the screen, the gauge sizes to its container and moves on update', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1400 });
  await gotoDoc(page, 'charts');
  const tops = await page.locator('.doc-ch-grid > .card').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops).size, 'four chart cards in one row').toBe(1);
  const gauge = page.locator('#doc-gauge-1');
  /* 12rem (the docs grow the root size on a wide screen) */
  await expect.poll(() => gauge.evaluate((el) => el.getBoundingClientRect().width / parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeCloseTo(12, 1);
  /* update moves the arc to the new reading and crosses the warning threshold */
  await page.evaluate(() => document.getElementById('doc-gauge-1').wzChart.update({ value: 80 }));
  await expect(gauge).toHaveAttribute('aria-valuenow', '80');
  await expect.poll(() => gauge.locator('.gauge-fill').evaluate((el) => el.style.stroke)).toContain('warning');

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await page.locator('body[data-page="charts"]').waitFor();
  await expect(page.locator('#doc-chart-donut .chart-slice')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  /* on a phone the bar labels sit above their bars */
  const label = await page.locator('#doc-chart-bar .chart-row-label').first().boundingBox();
  const bar = await page.locator('#doc-chart-bar .chart-track').first().boundingBox();
  expect(bar.y).toBeGreaterThan(label.y + label.height - 1);
});

test('charts: the gap between pie slices is the same width at the middle and at the rim', async ({ page }) => {
  await gotoDoc(page, 'charts');
  const pie = page.locator('#doc-ch-pay');
  await expect(pie.locator('.chart-slice')).toHaveCount(4);
  /* Card runs from 12 to 6 o'clock and PayPal from 6 to 9, so the radius
     at 6 o'clock is their shared edge: a point on it is in neither slice,
     and a point half a unit to either side is in one, near the middle and
     near the rim alike */
  const hits = await pie.evaluate((host) => {
    const [card, paypal] = host.querySelectorAll('.chart-slice');
    const svg = host.querySelector('svg');
    const at = (x, y) => { const pt = svg.createSVGPoint(); pt.x = x; pt.y = y; return pt; };
    return [4, 18].map((r) => ({
      onEdge: card.isPointInFill(at(21, 21 + r)) || paypal.isPointInFill(at(21, 21 + r)),
      cardSide: card.isPointInFill(at(21.6, 21 + r)),
      paypalSide: paypal.isPointInFill(at(20.4, 21 + r)),
    }));
  });
  expect(hits).toEqual([
    { onEdge: false, cardSide: true, paypalSide: true },
    { onEdge: false, cardSide: true, paypalSide: true },
  ]);
});

test('charts: a treemap tiles every part inside its group, sized by value and close to square', async ({ page }) => {
  await gotoDoc(page, 'charts');
  const map = page.locator('#doc-ch-treemap');
  const tiles = map.locator('.chart-tile');
  await expect(tiles).toHaveCount(10);
  await expect(map.locator('.chart-tile-group-label')).toHaveText(['Apparel · $32.1k', 'Home · $24.3k', 'Office · $18k']);
  await expect(tiles.first()).toHaveAccessibleName('Apparel › Jackets: $18.4k (21%)');
  const boxes = await tiles.evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return { name: el.getAttribute('data-tooltip-title'), x: r.x, y: r.y, w: r.width, h: r.height };
  }));
  const plot = await map.locator('.chart-treemap-plot').boundingBox();
  for (const b of boxes) {
    expect(b.x).toBeGreaterThanOrEqual(plot.x - 1);
    expect(b.x + b.w).toBeLessThanOrEqual(plot.x + plot.width + 1);
    expect(b.y + b.h).toBeLessThanOrEqual(plot.y + plot.height + 1);
  }
  /* no two tiles overlap */
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      expect(overlap, `${a.name} and ${b.name}`).toBeLessThan(1);
    }
  }
  /* the biggest tile is not a sliver */
  const jackets = boxes[0];
  expect(Math.max(jackets.w / jackets.h, jackets.h / jackets.w)).toBeLessThan(2.5);
});

test('charts: a scatter places each point on both scales, names it, and moves it on update', async ({ page }) => {
  await gotoDoc(page, 'charts');
  const chart = page.locator('#doc-ch-scatter');
  const points = chart.locator('.chart-point');
  await expect(points).toHaveCount(10);
  await expect(chart.locator('.chart-point-label')).toHaveCount(10);
  await expect(points.first()).toHaveAccessibleName('Jackets: Orders: 212, Return rate: 6.8%, Revenue: $18.4k');
  await expect(chart.locator('.chart-x-num span')).toHaveText(['0', '100', '200', '300', '400', '500']);
  const where = async (i) => {
    const plot = await chart.locator('.chart-plot').boundingBox();
    const p = await points.nth(i).boundingBox();
    return { x: (p.x + p.width / 2 - plot.x) / plot.width, y: (plot.y + plot.height - (p.y + p.height / 2)) / plot.height };
  };
  await expect.poll(async () => (await where(0)).x).toBeCloseTo(212 / 500, 2);
  expect((await where(0)).y).toBeCloseTo(6.8 / 8, 2);
  /* a bubble's area follows its size: Jackets ($18.4k) is the largest */
  const sizes = await points.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  expect(Math.max(...sizes)).toBe(sizes[0]);
  await page.evaluate(() => document.getElementById('doc-ch-scatter').wzChart.update({
    data: [{ label: 'Jackets', x: 400, y: 2, size: 18.4 }, { label: 'Pens', x: 100, y: 1, size: 2.9 }],
  }));
  await expect(points).toHaveCount(2);
  /* the scale now ends at 400, so Jackets sits at the right edge */
  await expect.poll(async () => (await where(0)).x).toBeCloseTo(1, 2);
});

test('charts: a heatmap shades each cell by value and the arrow keys move along rows and columns', async ({ page }) => {
  await gotoDoc(page, 'charts');
  const map = page.locator('#doc-ch-heatmap');
  const cells = map.locator('.chart-heat-cell');
  await expect(cells).toHaveCount(91);
  await expect(cells.nth(3)).toHaveAccessibleName('Mon, 11 AM: 36');
  const shade = (i) => cells.nth(i).evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect.poll(async () => (await shade(3)) !== (await shade(90))).toBe(true);
  await cells.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(cells.nth(13)).toBeFocused();
  await expect(page.locator('.tooltip .tooltip-title')).toHaveText('Tue, 8 AM');
  await page.keyboard.press('ArrowRight');
  await expect(cells.nth(14)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(cells.nth(1)).toBeFocused();
  await expect(map.locator('.chart-heat-scale span:not(.chart-heat-ramp)')).toHaveText(['0', '36']);
});

test('charts: a radar names each measure with every series on it, and its names stay on screen on a phone', async ({ page }) => {
  await gotoDoc(page, 'charts');
  const radar = page.locator('#doc-ch-radar');
  const names = radar.locator('.chart-radar-label');
  await expect(names).toHaveCount(6);
  await expect(names.first()).toHaveAccessibleName('Picking speed: Northeast: 82, West: 68');
  await expect(radar.locator('.chart-radar-shape')).toHaveCount(2);
  await expect(radar.locator('.chart-legend li')).toHaveText(['Northeast', 'West']);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await page.locator('body[data-page="charts"]').waitFor();
  await expect(page.locator('#doc-ch-radar .chart-radar-label')).toHaveCount(6);
  const host = await page.locator('#doc-ch-radar').boundingBox();
  const boxes = await page.locator('#doc-ch-radar .chart-radar-label').evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, r: r.right };
  }));
  for (const b of boxes) {
    expect(b.l).toBeGreaterThanOrEqual(host.x - 1);
    expect(b.r).toBeLessThanOrEqual(host.x + host.width + 1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

/* Code Block & Kbd: rows for numbers, marks and
   diffs, folding, copy without a frame, language names and platform keys */
const fakeClipboard = (page) => page.evaluate(() => {
  window.__copied = null;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } } });
});

test('code block: text is 14px, numbers stay beside a wrapped line, and a copy leaves the numbers out', async ({ page }) => {
  await gotoDoc(page, 'code-block');
  const notes = page.locator('[data-code-label="release_notes.md"]');
  await expect(notes.locator('.code-line')).toHaveCount(6);
  expect(await notes.locator('pre').evaluate((el) => getComputedStyle(el).fontSize)).toBe('14px');
  /* line 3 wraps: taller than one line, its number level with its first row */
  const row = notes.locator('.code-line').nth(2);
  const box = await row.boundingBox();
  const lh = await row.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  expect(box.height).toBeGreaterThan(lh * 1.5);
  const num = await row.locator('.code-num').boundingBox();
  expect(Math.abs(num.y - box.y)).toBeLessThan(2);
  await expect(row.locator('.code-num')).toHaveText('3');
  /* the numbers stay put while a wide block scrolls */
  const sql = page.locator('[data-code-label="late_orders.sql"] pre');
  const before = await sql.locator('.code-num').first().boundingBox();
  await sql.evaluate((el) => { el.scrollLeft = 80; });
  const after = await sql.locator('.code-num').first().boundingBox();
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  /* copy: the code only */
  await fakeClipboard(page);
  const deploy = page.locator('[data-code-label="deploy.ps1"]');
  await deploy.locator('.code-block-copy').click();
  await expect.poll(() => page.evaluate(() => window.__copied)).toMatch(/^# Deploy Order Desk to the web server\nparam\(\n/);
  expect(await page.evaluate(() => /^\s*\d+/m.test(window.__copied.split('\n')[0]))).toBe(false);
});

test('code block: marked lines and a diff say what they are, fill the width, and copy as written', async ({ page }) => {
  await gotoDoc(page, 'code-block');
  const sql = page.locator('[data-code-label="late_orders.sql"]');
  await expect(sql.locator('.code-line.is-marked .code-num')).toHaveText(['4', '5']);
  await expect(sql.locator('.code-line.is-marked .sr-only').first()).toHaveText('Highlighted: ');
  /* the fill runs the whole scrolled width of the code */
  const widths = await sql.locator('pre').evaluate((pre) => ({ line: pre.querySelector('.is-marked').scrollWidth, scroll: pre.scrollWidth }));
  expect(widths.line).toBeGreaterThanOrEqual(widths.scroll - 1);
  const diff = page.locator('[data-code-label="shipping.yml"]');
  await expect(diff.locator('.code-line.is-added')).toHaveCount(2);
  await expect(diff.locator('.code-line.is-removed')).toHaveCount(1);
  await expect(diff.locator('.code-line.is-removed .sr-only')).toHaveText('Removed: ');
  /* the --- and +++ file headers are not changes */
  await expect(diff.locator('.code-line').first()).not.toHaveClass(/is-removed/);
  await expect(diff.locator('.code-line').nth(1)).not.toHaveClass(/is-added/);
  await expect(diff.locator('pre')).toHaveAccessibleName('shipping.yml code sample');
  const copied = await diff.locator('pre').evaluate((pre) => {
    const copy = pre.cloneNode(true);
    copy.querySelectorAll('[data-copy-skip]').forEach((n) => n.remove());
    return copy.textContent;
  });
  expect(copied.split('\n')).toEqual(['--- a/config/shipping.yml', '+++ b/config/shipping.yml', '@@ -4,6 +4,7 @@ carriers:', '   standard:', '     days: 5', '-    free_over: 75', '+    free_over: 60', '   rush:', '     days: 1', '+    cutoff: "2:00 PM"']);
});

test('code block: a long sample folds and unfolds, a bare block copies from its corner, and a frame names its language', async ({ page }) => {
  await gotoDoc(page, 'code-block');
  const deploy = page.locator('[data-code-label="deploy.ps1"]');
  const pre = deploy.locator('pre');
  const more = deploy.locator('.code-block-more');
  await expect(more).toHaveText('Show all 26 lines');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  const folded = (await pre.boundingBox()).height;
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(more).toHaveText('Show fewer lines');
  await expect.poll(async () => (await pre.boundingBox()).height).toBeGreaterThan(folded * 2);
  await more.click();
  await expect.poll(async () => Math.round((await pre.boundingBox()).height)).toBe(Math.round(folded));
  /* a bare block with data-code-copy: the button in its corner copies it */
  await fakeClipboard(page);
  const float = page.locator('#cb-plain .code-block-float');
  await expect(float.locator('.code-block-copy')).toHaveAccessibleName('Copy code');
  await float.locator('.code-block-copy').click();
  await expect.poll(() => page.evaluate(() => window.__copied)).toMatch(/^Invoke-RestMethod -Uri "https:\/\/orders\.example\.com/);
  /* a frame without a label shows, and is named by, its language */
  const csharp = page.locator('#cb-frame .code-block-frame').first();
  await expect(csharp.locator('.code-block-label')).toHaveText('C#');
  await expect(csharp.locator('pre')).toHaveAccessibleName('C# code sample');
});

test('kbd: combinations and sequences join their keys, and the platform key follows the device', async ({ page }) => {
  await gotoDoc(page, 'code-block');
  const combo = page.locator('.doc-cb-keys p').first().locator(':scope > kbd');
  /* the outer kbd draws nothing; a plus sits between its keys */
  expect(await combo.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('0px');
  expect(await combo.locator('kbd').nth(1).evaluate((el) => getComputedStyle(el, '::before').content)).toContain('+');
  expect(await page.locator('.kbd-seq kbd').nth(1).evaluate((el) => getComputedStyle(el, '::before').content)).toContain('then');
  /* this machine is not an Apple device: the modifier reads Ctrl */
  const isApple = await page.evaluate(() => /mac|iphone|ipad|ipod/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform));
  await expect(combo.locator('kbd[data-kbd="mod"]')).toHaveText(isApple ? '⌘Command' : 'Ctrl');
  /* on an Apple device it shows ⌘ and reads "Command" */
  const apple = await page.evaluate(() => {
    const k = document.createElement('kbd');
    k.setAttribute('data-kbd', 'mod');
    k.textContent = 'Ctrl';
    document.body.appendChild(k);
    WebziconUI.kbd.init(k);
    const out = { face: k.querySelector('[aria-hidden="true"]') ? k.querySelector('[aria-hidden="true"]').textContent : k.textContent, said: k.querySelector('.sr-only') ? k.querySelector('.sr-only').textContent : '' };
    k.remove();
    return out;
  });
  expect(apple).toEqual(isApple ? { face: '⌘', said: 'Command' } : { face: 'Ctrl', said: '' });
  /* a key inside a button takes the button's colors and a smaller size */
  const inButton = page.locator('#cb-kbd .btn-primary kbd');
  const colors = await inButton.evaluate((el) => ({ kbd: getComputedStyle(el).color, btn: getComputedStyle(el.closest('.btn')).color, bg: getComputedStyle(el).backgroundColor }));
  expect(colors.kbd).toBe(colors.btn);
  expect(colors.bg).toBe('rgba(0, 0, 0, 0)');
});

test('kbd: on an Apple device the modifier shows the Command symbol', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
    Object.defineProperty(navigator, 'userAgentData', { get: () => ({ platform: 'macOS' }) });
  });
  await gotoDoc(page, 'code-block');
  const mod = page.locator('.doc-cb-keys p').first().locator('kbd[data-kbd="mod"]');
  await expect(mod.locator('[aria-hidden="true"]')).toHaveText('⌘');
  await expect(mod.locator('.sr-only')).toHaveText('Command');
  await context.close();
});

test('the docs header keeps a long page title on one line on a phone, without pushing the page wider', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'code-block');
  const current = page.locator('.doc-breadcrumb .current');
  const box = await current.boundingBox();
  const lh = await current.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || 20);
  expect(box.height).toBeLessThan(lh * 1.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('comment thread: choosing an internal note tints the box and changes its words, and sending adds and announces it', async ({ page }) => {
  await gotoDoc(page, 'comment-thread');
  const form = page.locator('#doc-ct-composer');
  const field = page.locator('#doc-ct-message');
  const send = form.locator('button[type="submit"]');
  await expect(field).toHaveAccessibleName('Reply to Leila Ahmed');
  await expect(send).toHaveAccessibleName('Send reply');
  const replyBg = await field.evaluate((el) => getComputedStyle(el).backgroundColor);
  await form.locator('.segmented-option', { hasText: 'Internal note' }).click();
  await expect(field).toHaveAccessibleName('Internal note');
  await expect(send).toHaveAccessibleName('Add note');
  await expect(form.locator('.thread-composer-hint')).toHaveText('Only staff can see this note.', { useInnerText: true });
  expect(await field.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(replyBg);
  /* an empty box sends nothing */
  const thread = page.locator('#doc-ct-thread > li');
  const before = await thread.count();
  await send.click();
  await expect(thread).toHaveCount(before);
  await field.fill('Reship booked for Monday.');
  await send.click();
  await expect(thread).toHaveCount(before + 1);
  await expect(thread.last().locator('.thread-item')).toHaveClass(/thread-item-internal/);
  await expect(thread.last().locator('.thread-meta')).toContainText('Internal note');
  await expect(page.locator('#doc-ct-status')).toHaveText('Note added to the ticket.');
  await expect(field).toHaveValue('');
  /* back to a reply */
  await form.locator('.segmented-option', { hasText: 'Reply' }).click();
  await field.fill('Your new package ships Monday.');
  await send.click();
  await expect(thread.last().locator('.thread-item')).not.toHaveClass(/thread-item-internal/);
  await expect(page.locator('#doc-ct-status')).toHaveText('Reply sent to Leila Ahmed.');
});

test('comment thread: earlier entries fold behind a summary that says which way it goes', async ({ page }) => {
  await gotoDoc(page, 'comment-thread');
  const details = page.locator('#doc-ct-thread .thread-earlier details');
  const summary = details.locator('summary');
  await expect(summary).toHaveText('Show 4 earlier entries', { useInnerText: true });
  await expect(details.locator('.thread-item').first()).toBeHidden();
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(details).toHaveAttribute('open', '');
  await expect(summary).toHaveText('Hide earlier messages', { useInnerText: true });
  await expect(details.locator('.thread-item').first()).toBeVisible();
  await expect(details.locator('.thread-event')).toContainText('changed the status to Investigating');
  await expect(details.locator('.thread-file-name')).toHaveText('tracking.png');
});

test('comment thread: rows keep a reading width, dividers draw their rules, and actions show on hover', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1400 });
  await gotoDoc(page, 'comment-thread');
  const row = page.locator('#ct-basic .thread > li').first();
  const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect((await row.boundingBox()).width).toBeLessThanOrEqual(48 * rem + 1);
  const rule = await page.locator('#ct-events .thread-divider').first().evaluate((el) => getComputedStyle(el, '::before').borderTopStyle);
  expect(rule).toBe('solid');
  await expect(page.locator('#ct-events .thread-divider-new')).toHaveText('New');
  /* the actions stay in the tab order and show on hover and focus */
  const actions = page.locator('#ct-files .thread-actions');
  await page.mouse.move(5, 5);
  await expect.poll(() => actions.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
  await page.locator('#ct-files .thread-item').hover();
  await expect.poll(() => actions.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  await expect(actions.locator('button').first()).toHaveAccessibleName('Copy a link to this message');
  await expect(page.locator('#ct-files .thread-file')).toHaveCount(2);
});

test('filter bar: the orders narrow as the controls change, a chip names each filter in the controls\' order, and the count follows', async ({ page }) => {
  await gotoDoc(page, 'filter-bar');
  const chips = page.locator('#doc-fb-chips .chip');
  const count = page.locator('#doc-fb-count');
  const rows = page.locator('#doc-fb-table tbody tr:not(.hidden)');
  await expect(count).toHaveText('Showing 2 of 8 orders');
  await expect(count).toHaveAttribute('aria-live', 'polite');
  await expect(rows).toHaveCount(2);
  await expect(chips).toHaveText([/Status\s*Open/, /Region\s*Northeast/]);
  /* a new chip goes where its control sits, not at the end */
  await page.locator('#doc-fb-rush').click();
  await page.locator('#doc-fb-search').fill('daniel');
  await expect(chips).toHaveText([/Search\s*“daniel”/, /Status\s*Open/, /Region\s*Northeast/, 'Rush only']);
  await expect(count).toHaveText('Showing 1 of 8 orders');
  /* nothing left: an empty state takes the table's place */
  await page.locator('#doc-fb-status [value="shipped"]').click();
  await expect(count).toHaveText('Showing 0 of 8 orders');
  await expect(page.locator('#doc-fb-table')).toBeHidden();
  await expect(page.locator('#doc-fb-empty')).toBeVisible();
  /* its Clear all names the row, takes every chip off, puts every control
     back and sends focus to the search */
  await page.locator('#doc-fb-empty [data-wz-clear-chips]').click();
  await expect(chips).toHaveCount(0);
  await expect(page.locator('#doc-fb-search')).toBeFocused();
  await expect(page.locator('#doc-fb-search')).toHaveValue('');
  await expect(page.locator('#doc-fb-status [aria-pressed="true"]')).toHaveAttribute('value', 'all');
  await expect(page.locator('#doc-fb-rush')).toHaveAttribute('aria-pressed', 'false');
  await expect(count).toHaveText('Showing 8 of 8 orders');
  /* the count keeps the row; Clear all goes with the last chip */
  await expect(page.locator('#doc-fb-chips')).toBeVisible();
  await expect(page.locator('#doc-fb-chips [data-wz-clear-chips]')).toBeHidden();
});

test('filter chips: removing one passes focus on, fires chip-remove with its value, and the rest slide into place', async ({ page }) => {
  await gotoDoc(page, 'filter-bar');
  const row = page.locator('#doc-fb-chips');
  await page.evaluate(() => {
    window.removed = [];
    document.getElementById('doc-fb-chips').addEventListener('webzicon:chip-remove', (e) => window.removed.push([e.detail.value, e.detail.remaining, e.cancelable]));
  });
  await row.locator('.chip-remove').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(':focus')).toHaveAccessibleName('Remove the Northeast region filter');
  expect(await page.evaluate(() => window.removed)).toEqual([['status', 1, true]]);
  /* the page put its control back */
  await expect(page.locator('#doc-fb-status [aria-pressed="true"]')).toHaveAttribute('value', 'all');
  await expect(page.locator('#doc-fb-count')).toHaveText('Showing 4 of 8 orders');
  /* the last chip sends focus to the search in the filter bar */
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-fb-search')).toBeFocused();
  await expect(row.locator('.chip')).toHaveCount(0);

  /* a cancelled chip-remove keeps the chip */
  await page.locator('#doc-fb-rush').click();
  await page.evaluate(() => document.getElementById('doc-fb-chips').addEventListener('webzicon:chip-remove', (e) => e.preventDefault(), { once: true }));
  await row.locator('.chip-remove').click();
  await page.waitForTimeout(400);
  await expect(row.locator('.chip')).toHaveCount(1);

  /* the chips after a removed one move with a transform, then let it go */
  await page.locator('#fb-chips').scrollIntoViewIfNeeded();
  const demo = page.locator('#fb-chips .filter-chips');
  const slid = await demo.evaluate(async (r) => {
    const last = r.querySelector('[data-wz-clear-chips]');
    const seen = [];
    /* the style is set and cleared in one task, so read each change's old value */
    const watch = new MutationObserver((records) => records.forEach((m) => seen.push(m.oldValue || '')));
    watch.observe(last, { attributes: true, attributeFilter: ['style'], attributeOldValue: true });
    r.querySelector('.chip-remove').click();
    await new Promise((done) => setTimeout(done, 900));
    watch.disconnect();
    return { seen, now: last.style.transform };
  });
  expect(slid.seen.some((t) => t.includes('translate('))).toBe(true);
  expect(slid.now).toBe('');
});

test('filter chips: the remove button draws its cross and answers to 24px, a pressed chip shows a check, and the bar shares one height', async ({ page }) => {
  await gotoDoc(page, 'filter-bar');
  const remove = page.locator('#fb-chips .chip-remove').first();
  const look = await remove.evaluate((b) => {
    const before = getComputedStyle(b, '::before');
    const after = getComputedStyle(b, '::after');
    const r = b.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return { text: b.textContent, mask: before.maskImage || before.webkitMaskImage, w: r.width / rem, hit: r.width - 2 * parseFloat(after.left) };
  });
  expect(look.text).toBe('');
  expect(look.mask).toContain('svg');
  expect(look.w).toBeCloseTo(1.25, 2);
  expect(look.hit).toBeGreaterThanOrEqual(23.9);
  /* an old glyph left inside gives way to the drawn cross */
  await page.goto('/showcase.html');
  expect(await page.locator('.filter-chips .chip-remove').first().evaluate((b) => getComputedStyle(b).fontSize)).toBe('0px');
  await gotoDoc(page, 'filter-bar');

  /* pressed shows a check as well as the fill */
  const toggles = page.locator('#filter-parts .chip-toggle');
  const check = (i) => toggles.nth(i).evaluate((b) => getComputedStyle(b, '::before').content);
  expect(await check(0)).toBe('""');
  expect(await check(1)).toBe('none');
  await toggles.nth(1).click();
  await expect.poll(() => check(1)).toBe('""');

  /* one height across the bar */
  const h = (sel) => page.locator(sel).first().evaluate((el) => Math.round(el.getBoundingClientRect().height));
  const search = await h('#doc-fb-search');
  for (const sel of ['#doc-fb-status .btn', '#doc-fb-region', '#doc-fb-rush', '#doc-fb-chips [data-wz-clear-chips]']) {
    expect(await h(sel), sel).toBe(search);
  }
  /* a native select whose list the system draws has no place here */
  await expect(page.locator('#filter-bar select.form-select-native, #filter-bar select:not(.form-select)')).toHaveCount(0);
});

test('filter chips: a field reads lighter than its value, and the count sits at the row\'s end, or under the chips on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'filter-bar');
  const chip = page.locator('#fb-chips .chip').first();
  const weights = await chip.evaluate((c) => [getComputedStyle(c.querySelector('.chip-field')).fontWeight, getComputedStyle(c).fontWeight]);
  expect(Number(weights[0])).toBeLessThan(Number(weights[1]));
  const end = async () => page.locator('#fb-chips .filter-chips').evaluate((r) => {
    const s = r.querySelector('.filter-summary').getBoundingClientRect();
    const box = r.getBoundingClientRect();
    const clear = r.querySelector('[data-wz-clear-chips]').getBoundingClientRect();
    return { right: Math.round(box.right - s.right), sameLine: Math.abs(s.top - clear.top) < 8, left: Math.round(s.left - box.left) };
  });
  const wide = await end();
  expect(wide.right).toBeLessThanOrEqual(1);
  expect(wide.sameLine).toBe(true);
  await page.setViewportSize({ width: 375, height: 800 });
  const narrow = await end();
  expect(narrow.sameLine).toBe(false);
  expect(narrow.left).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('filter bar: the Filters button opens a drawer whose carriers become chips, and taking one off updates the count on the button', async ({ page }) => {
  await gotoDoc(page, 'filter-bar');
  const open = page.locator('#doc-fb-more-open');
  await expect(open).toHaveAccessibleName('Filters, 2 applied');
  await open.click();
  const drawer = page.locator('#doc-fb-drawer .drawer');
  await expect(drawer).toBeVisible();
  await drawer.locator('input[value="USPS"]').check();
  await drawer.locator('button[type="submit"]').click();
  await expect(drawer).toBeHidden();
  const chips = page.locator('#doc-fb-more-chips .chip');
  await expect(chips).toHaveText([/Carrier\s*UPS/, /Carrier\s*FedEx/, /Carrier\s*USPS/]);
  await expect(open).toHaveAccessibleName('Filters, 3 applied');
  await expect(page.locator('#doc-fb-more-count')).toHaveText('3');
  await chips.nth(1).locator('.chip-remove').click();
  await expect(open).toHaveAccessibleName('Filters, 2 applied');
  await page.locator('#doc-fb-more-chips [data-wz-clear-chips]').click();
  await expect(open).toHaveAccessibleName('Filters');
  await expect(page.locator('#doc-fb-more-count')).toBeHidden();
  await expect(page.locator('#doc-fb-more-search')).toBeFocused();
});

test('spelling check: a hyphen no longer hides a British form, and a spelling-allow line is skipped', async () => {
  const { britishForms } = await import('../build/spelling.mjs');
  expect(britishForms('filters that are colour-coded').map((h) => h.word)).toEqual(['colour']);
  expect(britishForms('in forced-colours mode').map((h) => h.word)).toEqual(['colours']);
  expect(britishForms('aria-labelledby="x" and a .badge_grey')).toEqual([]);
  expect(britishForms('<span id="brand-colour"></span><!-- spelling-allow -->')).toEqual([]);
});

test('list group: the queue is a list, and choosing an order moves the current mark and refills the panel', async ({ page }) => {
  await gotoDoc(page, 'list-group');
  const queue = page.locator('#doc-lg-queue');
  expect(await queue.evaluate((ul) => ul.tagName)).toBe('UL');
  await expect(queue.locator(':scope > li > a.list-group-item')).toHaveCount(5);
  await expect(queue.locator('[aria-current="page"]')).toHaveText(/WZ-2026-0042/);
  const pick = queue.locator('a[data-order="0044"]');
  await pick.scrollIntoViewIfNeeded();
  const scrollTop = () => page.evaluate(() => Math.max(document.querySelector('main').scrollTop, document.scrollingElement.scrollTop));
  const before = await scrollTop();
  await pick.click();
  await expect(pick).toHaveAttribute('aria-current', 'page');
  /* the demo handled the click, so the docs' own smooth scroll for
     same-page links must leave the page where it is */
  await page.waitForTimeout(500);
  expect(await scrollTop()).toBe(before);
  await expect(queue.locator('[aria-current]')).toHaveCount(1);
  await expect(page.locator('#doc-lg-order-title')).toHaveText('WZ-2026-0044');
  await expect(page.locator('#lg-order [data-field="customer"]')).toHaveText('Rosa Delgado');
  await expect(page.locator('#doc-lg-order-rush')).toBeHidden();
  /* the current item is marked like a selected list row: a tint and a
     rounded bar inset from the ends, not a square edge */
  const bar = await pick.evaluate((a) => {
    const b = getComputedStyle(a, '::before');
    return { content: b.content, w: b.width, radius: b.borderTopLeftRadius, top: parseFloat(b.top), shadow: getComputedStyle(a).boxShadow };
  });
  expect(bar.content).toBe('""');
  expect(bar.w).toBe('3px');
  expect(bar.radius).not.toBe('0px');
  expect(bar.top).toBeGreaterThan(0);
  expect(bar.shadow).toBe('none');
  /* the first and last rows follow the list's corners */
  const first = await queue.locator('li').first().locator('a').evaluate((a) => getComputedStyle(a).borderTopLeftRadius);
  const last = await queue.locator('li').last().locator('a').evaluate((a) => getComputedStyle(a).borderBottomRightRadius);
  expect(parseFloat(first)).toBeGreaterThan(0);
  expect(parseFloat(last)).toBeGreaterThan(0);
  /* the rows are divided whether the rows are the items or their <li>s */
  expect(await queue.locator('li').nth(1).evaluate((li) => getComputedStyle(li).borderTopWidth)).toBe('1px');
});

test('list group: an end never shrinks, the chevron is drawn and turns in a right-to-left page, and only rows you can press highlight', async ({ page }) => {
  await gotoDoc(page, 'list-group');
  const link = page.locator('#lg-hub .list-group-chevron a.list-group-item').first();
  const chev = await link.evaluate((a) => {
    const s = getComputedStyle(a, '::after');
    return { mask: s.maskImage || s.webkitMaskImage, w: s.width };
  });
  expect(chev.mask).toContain('svg');
  expect(chev.w).not.toBe('auto');
  /* an end beside the chevron sits right before it */
  const report = page.locator('#lg-hub .list-group-chevron a.list-group-item:has(.list-group-end)').first();
  const gap = await report.evaluate((a) => {
    const end = a.querySelector('.list-group-end').getBoundingClientRect();
    const r = a.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(a).paddingRight);
    const after = parseFloat(getComputedStyle(a, '::after').width);
    return r.right - pad - after - end.right;
  });
  expect(gap).toBeGreaterThan(4);
  expect(gap).toBeLessThan(20);
  expect(await page.locator('#lg-hub .list-group-end').first().evaluate((e) => getComputedStyle(e).flexShrink)).toBe('0');
  const flipped = await link.evaluate((a) => {
    a.closest('section').setAttribute('dir', 'rtl');
    const v = getComputedStyle(a, '::after').scale;
    a.closest('section').removeAttribute('dir');
    return v;
  });
  expect(flipped).toBe('-1 1');

  /* a plain row in a feed does not highlight; a link does */
  const plain = page.locator('#lg-plain li.list-group-item').first();
  const before = await plain.evaluate((li) => getComputedStyle(li).backgroundColor);
  await plain.hover();
  expect(await plain.evaluate((li) => getComputedStyle(li).backgroundColor)).toBe(before);
  const linkBg = await link.evaluate((a) => getComputedStyle(a).backgroundColor);
  await link.hover();
  await expect.poll(() => link.evaluate((a) => getComputedStyle(a).backgroundColor)).not.toBe(linkBg);

  /* a flush list draws no edge of its own */
  const flush = await page.locator('#lg-plain .list-group-flush').evaluate((l) => {
    const s = getComputedStyle(l);
    return [s.borderTopWidth, s.borderTopLeftRadius];
  });
  expect(flush).toEqual(['0px', '0px']);
});

test('list rows: on a phone the controls move under the text, the title keeps its room, and the status dot lines up with the title', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'list-group');
  const row = page.locator('#lg-rows .list-row').first();
  await row.scrollIntoViewIfNeeded();
  const m = await row.evaluate((li) => {
    const main = li.querySelector('.list-row-main').getBoundingClientRect();
    const end = li.querySelector('.list-row-end').getBoundingClientRect();
    const title = li.querySelector('.list-row-title');
    const t = title.getBoundingClientRect();
    const dot = li.querySelector('.status-dot').getBoundingClientRect();
    const line = parseFloat(getComputedStyle(title).lineHeight);
    return { below: end.top >= main.bottom - 1, mainW: main.width, rem: parseFloat(getComputedStyle(document.documentElement).fontSize), dotMid: dot.top + dot.height / 2, lineMid: t.top + line / 2 };
  });
  expect(m.below).toBe(true);
  expect(m.mainW).toBeGreaterThanOrEqual(12 * m.rem - 1);
  expect(Math.abs(m.dotMid - m.lineMid)).toBeLessThan(2);
  /* the status select is the themed one */
  await expect(row.locator('select')).not.toHaveClass(/form-select-native/);

  /* on a wide screen the controls stay beside the text */
  await page.setViewportSize({ width: 1440, height: 900 });
  const side = await row.evaluate((li) => {
    const main = li.querySelector('.list-row-main').getBoundingClientRect();
    const end = li.querySelector('.list-row-end').getBoundingClientRect();
    return end.left >= main.right - 1 && end.top < main.bottom;
  });
  expect(side).toBe(true);
});

test('session timeout: says what happens, Escape keeps the session, and a failed extend keeps the warning', async ({ page }) => {
  await page.goto('/showcase.html');
  await page.evaluate(() => {
    window.calls = { extend: 0, end: [] };
    window.failNext = true;
    window.session = WebziconUI.sessionTimeout.init({
      /* the warning comes back timeout - warning after an extend: 1.3s leaves
         room to see it close (0.3s did not, on a busy machine) */
      timeout: 9300, warning: 8000, channel: false,
      onExtend: () => { window.calls.extend++; if (window.failNext) { window.failNext = false; return Promise.reject(new Error('x')); } return Promise.resolve(); },
      onTimeout: (d) => window.calls.end.push(d.reason),
    });
  });
  const dialog = page.locator('[role="alertdialog"]:visible');
  await expect(dialog).toBeVisible({ timeout: 3000 });
  await expect(dialog.locator('.session-timeout-message')).toHaveText(/^You will be signed out in 0:0\d, and any changes you have not saved will be lost\.$/);
  /* the countdown is not a live region; the buttons are Sign out now and Stay signed in */
  expect(await dialog.locator('.session-timeout-message').getAttribute('aria-live')).toBeNull();
  await expect(dialog.locator('.modal-footer button')).toHaveText(['Sign out now', 'Stay signed in']);
  /* a failed extend keeps the warning open and says so */
  await dialog.locator('.btn-primary').click();
  await expect(dialog.locator('.confirm-error')).toHaveText(/could not keep you signed in/);
  await expect(dialog).toBeVisible();
  /* Escape is Stay signed in: the dialog goes and the session is extended, not left running */
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="alertdialog"]:visible')).toHaveCount(0);
  expect(await page.evaluate(() => window.calls)).toEqual({ extend: 2, end: [] });
  await page.evaluate(() => window.session.destroy());
});

test('session timeout runs once: after the end, activity never brings the warning back', async ({ page }) => {
  await page.goto('/showcase.html');
  await page.evaluate(() => {
    window.ends = [];
    window.session = WebziconUI.sessionTimeout.init({ timeout: 900, warning: 600, channel: false, onTimeout: (d) => window.ends.push(d.reason) });
  });
  await expect.poll(() => page.evaluate(() => window.ends), { timeout: 5000 }).toEqual(['timeout']);
  await page.mouse.click(10, 10);
  await page.keyboard.press('a');
  await page.waitForTimeout(1500);
  await expect(page.locator('[role="alertdialog"]:visible')).toHaveCount(0);
  expect(await page.evaluate(() => window.ends)).toEqual(['timeout']);
  /* Sign out now ends it too, once */
  await page.evaluate(() => {
    window.ends = [];
    window.session = WebziconUI.sessionTimeout.init({ timeout: 5000, warning: 4800, channel: false, onTimeout: (d) => window.ends.push(d.reason) });
  });
  await page.locator('[role="alertdialog"]:visible .btn-outline').click();
  expect(await page.evaluate(() => window.ends)).toEqual(['signout']);
  await expect(page.locator('[role="alertdialog"]:visible')).toHaveCount(0);
});

test('session timeout: tabs of one app share activity and the end', async ({ page, context }) => {
  const other = await context.newPage();
  for (const p of [page, other]) {
    await p.goto('/showcase.html');
    await p.evaluate(() => {
      window.ends = [];
      window.session = WebziconUI.sessionTimeout.init({ timeout: 2000, warning: 500, channel: 'wz-test', onTimeout: (d) => window.ends.push(d.reason) });
    });
  }
  /* working in one tab keeps the other from warning */
  for (let i = 0; i < 6; i++) {
    await page.mouse.click(10, 10 + i);
    await page.waitForTimeout(400);
  }
  await expect(other.locator('[role="alertdialog"]:visible')).toHaveCount(0);
  /* signing out in one signs out the other */
  await page.evaluate(() => window.session.signOut());
  await expect.poll(() => other.evaluate(() => window.ends)).toEqual(['signout']);
  await other.close();
});

test('the session timeout demo stops when you move to another docs page', async ({ page }) => {
  await gotoDoc(page, 'session-timeout');
  await page.locator('#doc-ss-start').click();
  await page.locator('.doc-nav-link[data-slug="buttons"]').first().click();
  await page.locator('body[data-page="buttons"]').waitFor();
  await page.waitForTimeout(6500);
  await expect(page.locator('[role="alertdialog"]')).toHaveCount(0);
});

test('exit this page: a held Shift counts once, the presses show, and it leaves without a referrer', async ({ page }) => {
  await page.goto('/showcase.html');
  await page.evaluate(() => {
    const a = document.createElement('a');
    a.className = 'exit-page';
    a.id = 'exit';
    a.setAttribute('data-exit-page', '');
    a.setAttribute('data-exit-href', '#exited');
    a.href = '#exited';
    a.textContent = 'Exit this page';
    document.body.prepend(a);
    WebziconUI.init();
  });
  const exit = page.locator('#exit');
  await expect(exit).toHaveAttribute('rel', 'noreferrer nofollow');
  /* the button sits at the end of the line: top right, or top left in right-to-left */
  const ends = await exit.evaluate((a) => {
    const right = window.innerWidth - a.getBoundingClientRect().right;
    document.documentElement.dir = 'rtl';
    const left = a.getBoundingClientRect().left;
    document.documentElement.dir = '';
    return { right: Math.round(right), left: Math.round(left) };
  });
  expect(ends.right).toBe(ends.left);
  /* a held key repeats, and only the first press counts */
  await page.keyboard.down('Shift');
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', repeat: true, bubbles: true }));
  });
  await page.keyboard.up('Shift');
  await expect(exit).toHaveClass(/is-counting/);
  await expect(exit.locator('.exit-page-dots .is-on')).toHaveCount(1);
  await expect(page.locator('#exit + [role="status"]')).toHaveText(/Press it 2 more times/);
  await page.keyboard.press('Shift');
  await expect(exit.locator('.exit-page-dots .is-on')).toHaveCount(2);
  await page.keyboard.press('Shift');
  await expect(page).toHaveURL(/#exited/);
  expect(await page.evaluate(() => ({
    body: document.body.children.length,
    title: document.title,
    referrer: document.querySelector('meta[name="referrer"]')?.content,
  }))).toEqual({ body: 0, title: '', referrer: 'no-referrer' });
});

test('empty states: a filtered table keeps its headers, says what matched nothing, and clears', async ({ page }) => {
  await gotoDoc(page, 'empty-states');
  await page.locator('#doc-es-status [value="Shipped"]').click();
  await page.evaluate(() => { const s = document.getElementById('doc-es-region'); s.value = 'Northeast'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect(page.locator('#doc-es-count')).toHaveText('No orders match these filters.');
  await expect(page.locator('#doc-es-table thead th')).toHaveCount(5);
  const empty = page.locator('#doc-es-rows .empty-state');
  await expect(empty).toHaveClass(/empty-state-sm/);
  await expect(empty.locator('.empty-description')).toHaveText('No orders in the Northeast with the status Shipped. Try another status or region.');
  expect(await empty.evaluate((e) => getComputedStyle(e).animationName)).toBe('empty-state-in');
  await empty.locator('button').click();
  await expect(page.locator('#doc-es-count')).toHaveText('Showing 6 of 6 orders');
  /* a failed load is shown as a failure, with a retry */
  await page.locator('#doc-es-fail').click();
  await expect(page.locator('#doc-es-rows .empty-state-danger .empty-title')).toHaveText('We could not load your orders');
  await page.locator('#doc-es-rows .empty-actions button').click();
  await expect(page.locator('#doc-es-rows tr')).toHaveCount(6);
  /* the full empty state's title is a step larger than its description, the small one's is not */
  const sizes = await page.evaluate(() => {
    const px = (sel) => parseFloat(getComputedStyle(document.querySelector(sel)).fontSize);
    return {
      full: px('#es-first .empty-title') > px('#es-first .empty-description'),
      small: px('#es-sizes .empty-state-sm .empty-title') === px('#es-sizes .empty-state-sm .empty-description'),
    };
  });
  expect(sizes).toEqual({ full: true, small: true });
});
