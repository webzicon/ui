/*  Drag and drop (the drag package): data-drag-list lists whose
 *  items people drag with a mouse, a finger or the keyboard, the events an
 *  app answers, and the board and template that use it. */

import { test, expect } from '@playwright/test';

async function gotoDoc(page, slug) {
  await page.goto(`/docs/index.html?page=${slug}`);
  await page.locator(`body[data-page="${slug}"]`).waitFor();
}

/* the polite region the script announces through */
const announced = (page) => page.evaluate(() => {
  const live = [...document.body.children].find((n) => n.getAttribute('role') === 'status' && n.className === 'sr-only' && !n.id);
  return live ? live.textContent : null;
});

/* press on an element, move past the threshold, then to a point, and let go */
async function dragTo(page, from, x, y, { hold = false } = {}) {
  const box = await from.boundingBox();
  const sx = box.x + 24;
  const sy = box.y + box.height - 10;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 12, sy + 4, { steps: 3 });
  await page.mouse.move(x, y, { steps: 10 });
  await page.waitForTimeout(350);
  if (!hold) await page.mouse.up();
}

const titles = (lane) => lane.locator('.board-card-title').allTextContents();

test('a card dragged with a mouse lands in the other column, is announced, and does not open', async ({ page }) => {
  await gotoDoc(page, 'board');
  const board = page.locator('#bm-board');
  await board.scrollIntoViewIfNeeded();
  const detail = page.evaluate(() => new Promise((resolve) => {
    document.getElementById('bm-board').addEventListener('webzicon:drag-drop', (e) => resolve({
      to: e.detail.to.closest('.board-lane').dataset.lane,
      from: e.detail.from.closest('.board-lane').dataset.lane,
      index: e.detail.index,
      fromIndex: e.detail.fromIndex,
    }), { once: true });
  }));
  const card = board.locator('.board-card', { hasText: 'Chase missing' });
  const doing = board.locator('.board-lane[data-lane="doing"]');
  const target = await doing.boundingBox();
  await dragTo(page, card, target.x + target.width / 2, target.y + target.height - 6);

  expect(await detail).toEqual({ from: 'todo', to: 'doing', fromIndex: 1, index: 1 });
  expect(await titles(doing)).toEqual(['Pack and label WZ-2026-0039', 'Chase missing proof of address']);
  await expect(doing.locator('[data-count]')).toHaveText('2 tasks');
  await expect(board.locator('.board-lane[data-lane="todo"] [data-count]')).toHaveText('1 task');
  await expect.poll(() => announced(page)).toBe('Moved Chase missing proof of address to position 2 of 2 in In progress.');
  /* the press ended on the card's link, which a drag must not follow */
  expect(new URL(page.url()).hash).toBe('');
  expect(await page.locator('.drag-ghost').count()).toBe(0);
  expect(await page.evaluate(() => document.documentElement.classList.contains('drag-active'))).toBe(false);
});

test('while a card is dragged, a copy follows the pointer and the column under it is outlined', async ({ page }) => {
  await gotoDoc(page, 'board');
  const board = page.locator('#bm-board');
  await board.scrollIntoViewIfNeeded();
  const doing = board.locator('.board-lane[data-lane="doing"]');
  const target = await doing.boundingBox();
  const px = target.x + target.width / 2;
  const py = target.y + target.height - 6;
  await dragTo(page, board.locator('.board-card').first(), px, py, { hold: true });
  const mid = await page.evaluate(([x, y]) => {
    const ghost = document.querySelector('body > .drag-ghost');
    const r = ghost.getBoundingClientRect();
    return {
      fixed: getComputedStyle(ghost).position,
      underPointer: x >= r.left && x <= r.right && y >= r.top && y <= r.bottom,
      hidden: ghost.getAttribute('aria-hidden'),
      over: document.querySelector('.drag-over').closest('.board-lane').dataset.lane,
      source: document.querySelectorAll('.drag-source').length,
    };
  }, [px, py]);
  await page.mouse.up();
  expect(mid).toEqual({ fixed: 'fixed', underPointer: true, hidden: 'true', over: 'doing', source: 1 });
});

test('a plain click on a draggable card still opens it', async ({ page }) => {
  await page.goto('/templates/task-board.html');
  await page.locator('.board-card-title').first().click();
  await expect(page).toHaveURL(/record-detail\.html/);
});

test('cancelling webzicon:drag-drop sends the item back', async ({ page }) => {
  await gotoDoc(page, 'drag-and-drop');
  await page.evaluate(() => {
    document.getElementById('dd-columns').addEventListener('webzicon:drag-drop', (e) => e.preventDefault());
  });
  const shown = page.locator('[data-drag-list="columns"][data-side="shown"]');
  const hidden = page.locator('[data-drag-list="columns"][data-side="hidden"]');
  await page.locator('#dd-columns').scrollIntoViewIfNeeded();
  const before = await shown.locator('.doc-dd-text').allTextContents();
  const end = page.evaluate(() => new Promise((resolve) => {
    document.getElementById('dd-columns').addEventListener('webzicon:drag-end', (e) => resolve(e.detail.dropped), { once: true });
  }));
  const box = await hidden.boundingBox();
  /* Customer, since the page keeps Order out of Hidden before any drop */
  await dragTo(page, shown.locator('li').nth(1), box.x + box.width / 2, box.y + box.height - 8);
  expect(await end).toBe(false);
  expect(await shown.locator('.doc-dd-text').allTextContents()).toEqual(before);
  await expect.poll(() => announced(page)).toBe('Customer went back to position 2 of 4 in Shown.');
});

test('a handle drags from the keyboard: Space lifts, arrows move, Space drops, Escape puts back', async ({ page }) => {
  await gotoDoc(page, 'drag-and-drop');
  const list = page.locator('#dd-priorities');
  /* the first row is pinned (data-drag-ignore), so positions count the five after it */
  const order = async () => (await list.locator('.list-group-title').allTextContents()).slice(1);
  const handle = list.getByRole('button', { name: 'Drag Business customers' });
  await handle.focus();
  await expect(handle).toHaveAttribute('aria-describedby', /wz-drag-help/);
  await expect(page.locator('#wz-drag-help')).toHaveText(/Space to pick up/);

  await page.keyboard.press('Space');
  await expect(list.locator('li').nth(3)).toHaveClass(/drag-lifted/);
  await expect.poll(() => announced(page)).toMatch(/^Picked up Business customers, position 3 of 5 in Shipping priorities\./);
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => announced(page)).toBe('position 2 of 5 in Shipping priorities.');
  await expect(handle).toBeFocused();
  await page.keyboard.press('Space');
  expect((await order()).slice(0, 3)).toEqual(['Same-day orders', 'Business customers', 'Orders over $1,000']);
  expect(await list.locator('.drag-lifted').count()).toBe(0);

  /* Escape after a move puts the row back where it was lifted */
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  expect((await order())[4]).toBe('Business customers');
  await page.keyboard.press('Escape');
  expect((await order()).slice(0, 3)).toEqual(['Same-day orders', 'Business customers', 'Orders over $1,000']);
  await expect(handle).toBeFocused();
});

test('Left and Right move a lifted item to the neighboring list', async ({ page }) => {
  await gotoDoc(page, 'drag-and-drop');
  /* give the columns lists handles for this test */
  await page.evaluate(() => {
    document.querySelectorAll('[data-drag-list="columns"] li').forEach((li) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-drag-handle', '');
      b.textContent = 'Drag ' + li.querySelector('.doc-dd-text').textContent;
      li.prepend(b);
    });
  });
  /* the second row: the page refuses to hide Order */
  const handle = page.locator('[data-side="shown"] [data-drag-handle]').nth(1);
  await handle.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  expect(await page.locator('[data-side="hidden"] .doc-dd-text').nth(1).textContent()).toBe('Customer');
});

test('under reduced motion nothing slides', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoDoc(page, 'drag-and-drop');
  const handle = page.locator('#dd-priorities [data-drag-handle]').nth(1);
  await handle.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => document.getAnimations()
    .filter((a) => a.playState === 'running' && a.effect.target.closest('#dd-priorities')).length)).toBe(0);
  await page.keyboard.press('Space');
});

test('a finger lifts a card by pressing and holding, and a quick swipe does not', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'touch input is sent through the Chrome DevTools Protocol');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/templates/task-board.html');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y) }],
  });
  const card = page.locator('.board-card').first();
  const box = await card.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height - 12;

  /* a swipe: moves at once, so no drag starts */
  await touch('touchStart', x, y);
  await touch('touchMove', x - 40, y);
  await touch('touchMove', x - 80, y);
  await touch('touchEnd');
  expect(await page.locator('.drag-ghost').count()).toBe(0);

  /* press and hold, then move: the card lifts and follows the finger */
  await touch('touchStart', x, y);
  await page.waitForTimeout(550);
  expect(await page.locator('.drag-ghost').count()).toBe(1);
  await touch('touchMove', x, y + 30);
  await touch('touchMove', x, y + 60);
  await touch('touchEnd');
  await expect(page.locator('.drag-ghost')).toHaveCount(0);
});

test('Board: the width picker resizes the board and a person filter shows the empty notes', async ({ page }) => {
  await gotoDoc(page, 'board');
  const readout = page.locator('#bs-readout');
  await page.locator('#bs-width button', { hasText: 'Phone' }).click();
  await expect(readout).toHaveText(/^\d+ px wide: the columns are a strip you swipe through, and the people show as avatars\.$/);
  await page.locator('#bs-people button[value="thomas"]').click();
  const empty = page.locator('#bs-board .board-lane[data-lane="todo"] .board-empty');
  await expect(empty).toBeVisible();
  await expect(empty).toHaveText('Nothing here for Thomas.');
  await expect(page.locator('#bs-board .board-lane[data-lane="doing"] [data-count]')).toHaveText('1 task');
});

/* ---------- Drag and Drop docs ---------- */

test('docs: the columns demo keeps Order out of Hidden during the drag, saves each new order, and the table follows', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await gotoDoc(page, 'drag-and-drop');
  const shown = page.locator('[data-drag-list="columns"][data-side="shown"]');
  const hidden = page.locator('[data-drag-list="columns"][data-side="hidden"]');
  const saved = page.locator('#dd-columns-saved');
  /* centered, so the drop is far from the edge where the page scrolls itself */
  await page.locator('#dd-columns').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  let box = await hidden.boundingBox();
  const drops = page.evaluate(() => {
    window.dropped = 0;
    document.getElementById('dd-columns').addEventListener('webzicon:drag-drop', () => { window.dropped += 1; });
  });
  await drops;
  /* held over Hidden's first row, straight across from Order: not outlined, the
     pointer says no, and Order has not moved into it */
  await dragTo(page, shown.locator('[data-column="order"]'), box.x + box.width / 2, box.y + 20, { hold: true });
  await expect(hidden).not.toHaveClass(/drag-over/);
  await expect(page.locator('html')).toHaveClass(/drag-refused/);
  await expect(hidden.locator('[data-column="order"]')).toHaveCount(0);
  await expect.poll(() => announced(page)).toBe("Order can't go to Hidden.");
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-side="hidden"] li')).cursor)).toBe('not-allowed');
  await page.mouse.up();
  await expect(page.locator('html')).not.toHaveClass(/drag-refused/);
  expect(await page.evaluate(() => window.dropped)).toBe(0);
  await expect(shown.locator('[data-column="order"]')).toHaveCount(1);
  await expect(saved).toHaveText('Saved: Order, Customer, Placed, Total');
  /* the single-click way refuses too, and says why */
  const hide = shown.locator('[data-column="order"] [data-send]');
  await expect(hide).toHaveAttribute('aria-disabled', 'true');
  await hide.click({ force: true });
  await expect(shown.locator('[data-column="order"]')).toHaveCount(1);

  box = await shown.boundingBox();
  await dragTo(page, hidden.locator('[data-column="region"]'), box.x + box.width / 2, box.y + box.height - 8);
  /* wherever it landed in Shown, the saved order and the table's columns are the list's order */
  await expect(shown.locator('[data-column="region"]')).toHaveCount(1);
  const listed = await shown.locator('.doc-dd-text').allTextContents();
  expect(listed).toHaveLength(5);
  await expect(saved).toHaveText('Saved: ' + listed.join(', '));
  await expect(page.locator('#dd-table thead th')).toHaveText(listed);
  await expect(page.locator('#dd-table tbody tr').first().locator('td[data-label="Region"]')).toHaveText('Northeast');
  await shown.locator('[data-column="placed"] [data-send]').click();
  await expect(saved).toHaveText('Saved: ' + listed.filter((n) => n !== 'Placed').join(', '));
  await expect(page.locator('#dd-table thead th')).toHaveCount(4);
});

test('docs: a pinned row stays first, and the packing queue follows the priorities', async ({ page }) => {
  await gotoDoc(page, 'drag-and-drop');
  const list = page.locator('#dd-priorities');
  const kinds = (l) => l.locator(':scope > li').evaluateAll((ls) => ls.map((x) => x.dataset.kind));
  await expect(list.locator('li').first()).toHaveAttribute('data-drag-ignore', '');
  /* Home from the keyboard stops below the pinned row */
  const handle = list.getByRole('button', { name: 'Drag Replacements' });
  await handle.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Home');
  await page.keyboard.press('Space');
  expect(await kinds(list)).toEqual(['held', 'replacement', 'sameday', 'large', 'business', 'standard']);
  await expect.poll(() => kinds(page.locator('#dd-queue'))).toEqual(['held', 'replacement', 'sameday', 'large', 'business', 'standard']);
  /* the move buttons re-sort it too, and the first movable row cannot go up */
  await expect(list.getByRole('button', { name: 'Move Replacements up' })).toBeDisabled();
  await list.getByRole('button', { name: 'Move Replacements down' }).click();
  await expect.poll(() => kinds(page.locator('#dd-queue'))).toEqual(['held', 'sameday', 'replacement', 'large', 'business', 'standard']);
});

test('docs: a grid of cards reorders by dragging, by arrow keys and by its buttons', async ({ page }) => {
  await gotoDoc(page, 'drag-and-drop');
  const grid = page.locator('#dd-featured');
  const names = () => grid.locator('.card-title').allTextContents();
  /* centered, so the drop is far from the edge where the page scrolls itself */
  await grid.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  /* side by side: a drop on the right half of the second card puts the first after it */
  const second = await grid.locator('li').nth(1).boundingBox();
  await dragTo(page, grid.locator('[data-drag-handle]').first(), second.x + second.width * 0.8, second.y + second.height / 2);
  expect((await names()).slice(0, 2)).toEqual(['Wall clock', 'Desk lamp']);
  const handle = grid.getByRole('button', { name: 'Drag Plant pot' });
  await handle.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Space');
  expect((await names()).slice(3, 5)).toEqual(['Plant pot', 'Linen notebook']);
  await grid.getByRole('button', { name: 'Move Throw blanket earlier' }).click();
  expect((await names()).slice(4)).toEqual(['Throw blanket', 'Linen notebook']);
});

test('docs: the drag states are shown held still and listed as states', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await gotoDoc(page, 'drag-and-drop');
  const look = page.locator('#dd-look');
  expect(await look.locator('.drag-over').evaluate((l) => getComputedStyle(l).outlineStyle)).toBe('dashed');
  expect(Number(await look.locator('.drag-source').evaluate((l) => getComputedStyle(l).opacity))).toBeCloseTo(0.4, 2);
  expect(await look.locator('.drag-lifted').evaluate((l) => getComputedStyle(l).boxShadow)).not.toBe('none');
  for (const c of ['.drag-over', '.drag-source', '.drag-lifted']) {
    const row = page.locator(`tr:has(td code:text-is("${c}"))`).first();
    await expect(row).toContainText('State, set by the script');
    await expect(row.locator('td').last()).not.toBeEmpty();
  }
  /* no fixed widths: a phone stacks the lists and what they drive, and a wide screen sets them side by side */
  const titles = page.locator('#drag-and-drop .doc-example-title');
  const lines = await titles.evaluateAll((ts) => ts.map((t) => Math.round(t.getBoundingClientRect().height / (parseFloat(getComputedStyle(t).lineHeight) || 16))));
  expect(Math.max(...lines)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.setViewportSize({ width: 1920, height: 900 });
  const side = await page.locator('#dd-shipping').evaluate((w) => {
    const [a, b] = w.children;
    return Math.abs(a.getBoundingClientRect().top - b.getBoundingClientRect().top) < 1;
  });
  expect(side).toBe(true);
});

test('docs: a full Shown list refuses another column, by drag and by button, and says why', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await gotoDoc(page, 'drag-and-drop');
  const shown = page.locator('[data-drag-list="columns"][data-side="shown"]');
  const hidden = page.locator('[data-drag-list="columns"][data-side="hidden"]');
  await page.locator('#dd-columns').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await hidden.locator('[data-column="region"] [data-send]').click();
  await hidden.locator('[data-column="rep"] [data-send]').click();
  await expect(shown.locator('li')).toHaveCount(6);
  const weight = hidden.locator('[data-column="weight"] [data-send]');
  await expect(weight).toHaveAttribute('aria-disabled', 'true');
  await expect(weight).toHaveAttribute('data-tooltip-title', 'No room');
  await weight.click({ force: true });
  await expect(shown.locator('li')).toHaveCount(6);
  const box = await shown.boundingBox();
  await dragTo(page, hidden.locator('[data-column="weight"]'), box.x + box.width / 2, box.y + box.height / 2, { hold: true });
  await expect.poll(() => announced(page)).toBe("Weight can't go to Shown.");
  await expect(shown).not.toHaveClass(/drag-over/);
  await page.mouse.up();
  await expect(shown.locator('li')).toHaveCount(6);
  /* hiding one makes room again */
  await shown.locator('[data-column="placed"] [data-send]').click();
  await expect(weight).not.toHaveAttribute('aria-disabled', /.*/);
});

test('from the keyboard, a refused list is announced on every try and the item stays', async ({ page }) => {
  await gotoDoc(page, 'drag-and-drop');
  await page.evaluate(() => {
    document.querySelectorAll('[data-drag-list="columns"] li').forEach((li) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-drag-handle', '');
      b.textContent = 'Drag ' + li.querySelector('.doc-dd-text').textContent;
      li.prepend(b);
    });
  });
  const handle = page.locator('[data-side="shown"] [data-drag-handle]').first();
  await handle.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => announced(page)).toBe("Order can't go to Hidden.");
  await page.evaluate(() => { [...document.body.children].find((n) => n.getAttribute('role') === 'status' && n.className === 'sr-only' && !n.id).textContent = ''; });
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => announced(page)).toBe("Order can't go to Hidden.");
  await page.keyboard.press('Space');
  expect(await page.locator('[data-side="shown"] .doc-dd-text').first().textContent()).toBe('Order');
});
