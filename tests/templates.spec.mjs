import { test, expect } from '@playwright/test';
import { TEMPLATES } from '../build/templates.mjs';

/* The page templates are checked by axe in every theme (a11y.spec.mjs) and
   for runtime errors (runtime.spec.mjs). These tests cover what axe cannot
   see: that the interactive parts work, that each screen fits a phone and a
   4K monitor without sideways scrolling, and that the layouts actually
   change shape between the two. */

const slugs = [...TEMPLATES.map((t) => t.slug), 'starter'];

for (const width of [375, 768, 1280, 3840]) {
  test(`every template fits ${width} px without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const slug of slugs) {
      await page.goto(`/templates/${slug}.html`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `${slug} at ${width}`).toBeLessThanOrEqual(0);
    }
  });
}

/* The templates share one cast of invented people. Those with a photo in
   images/people show it in every avatar, so the same person looks the same
   on every screen; Alex Morgan and Thomas Brennan keep their initials, which
   keeps a mix of both on the pages. */
test('people with a photo show it in every template avatar, and every photo loads', async ({ page }) => {
  const photographed = ['DM', 'KL', 'MA', 'PS'];
  for (const slug of slugs) {
    await page.goto(`/templates/${slug}.html`);
    const initials = await page.locator('.avatar:not(:has(img))').allTextContents();
    const stale = initials.map((t) => t.trim()).filter((t) => photographed.includes(t));
    expect(stale, `${slug} shows initials for someone with a photo`).toEqual([]);
    for (const img of await page.locator('.avatar img').all()) {
      await expect.poll(() => img.evaluate((el) => el.complete && el.naturalWidth > 0),
        `${slug}: ${await img.getAttribute('src')} loads`).toBe(true);
    }
  }
});

test('on a phone the template links move from the drawer into an off-canvas menu', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/templates/record-detail.html');
  await expect(page.locator('.shell-left')).toBeHidden();
  /* the workspace gets the whole width rather than a sliver beside the drawer */
  const main = await page.locator('#main').boundingBox();
  expect(main.width).toBeGreaterThan(360);
  const menu = page.getByRole('button', { name: 'Templates menu' });
  await menu.click();
  const link = page.locator('#tpl-menu').getByRole('link', { name: 'Task board' });
  await expect(link).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(link).toBeHidden();
  await expect(menu).toBeFocused();

  /* from a tablet up the drawer is back and the menu button is gone */
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(page.locator('.shell-left')).toBeVisible();
  await expect(menu).toBeHidden();
});

test('every template has exactly one h1', async ({ page }) => {
  for (const slug of slugs) {
    await page.goto(`/templates/${slug}.html`);
    await expect(page.locator('h1'), slug).toHaveCount(1);
  }
});

test('the sign-in page keeps the templates drawer, so it reads as a template', async ({ page }) => {
  await page.goto('/templates/sign-in.html');
  await expect(page.locator('.shell-left')).toBeVisible();
  await expect(page.locator('.shell-left [aria-current="page"]')).toHaveText('Sign in');
  await expect(page.locator('header [data-theme-switch]')).toBeVisible();
  await expect(page.locator('header a[href="index.html"]')).toBeVisible();
  /* the password toggle is the library's, not a copy */
  const field = page.locator('#si-password');
  await expect(field).toHaveAttribute('type', 'password');
  await page.locator('.password-toggle').click();
  await expect(field).toHaveAttribute('type', 'text');
  await expect(page.locator('#si-email')).toHaveAttribute('autocomplete', 'username');
  await expect(page.locator('#si-email')).toHaveAttribute('autocapitalize', 'none');
  await expect(field).toHaveAttribute('autocomplete', 'current-password');
  /* it starts clean: no error, no signed-out notice */
  await expect(page.locator('[data-error]')).toBeHidden();
  await expect(page.locator('[data-expired]')).toBeHidden();
});

test('sign-in: empty fields get their own errors, the first try fails, and the next opens the dashboard', async ({ page }) => {
  await page.goto('/templates/sign-in.html');
  const email = page.locator('#si-email');
  const password = page.locator('#si-password');
  const submit = page.getByRole('button', { name: 'Sign in' });
  await submit.click();
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#si-email-error')).toHaveText('Enter your email address.');
  await expect(page.locator('#si-password-error')).toHaveText('Enter your password.');
  await expect(email).toHaveAttribute('aria-describedby', /si-email-error/);
  /* a malformed address is explained, and typing clears the error */
  await email.fill('maria.alvarez');
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  await submit.click();
  await expect(page.locator('#si-email-error')).toHaveText(/like name@example\.com/);
  await email.fill('maria.alvarez@example.com');
  await password.fill('not-quite-right');
  await submit.click();
  await expect(page.getByRole('button', { name: 'Signing in…' })).toHaveAttribute('aria-busy', 'true');
  /* the failure names no field, clears the password, and describes it */
  await expect(page.locator('[data-error]')).toBeVisible();
  await expect(password).toHaveValue('');
  await expect(password).toBeFocused();
  await expect(password).toHaveAttribute('aria-describedby', /si-error/);
  await expect(password).not.toHaveAttribute('aria-invalid', 'true');
  await password.fill('the-right-one');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(/dashboard/);
});

test('sign-in: a forgotten password gets a reset link with a message that reveals no account', async ({ page }) => {
  await page.goto('/templates/sign-in.html');
  await page.locator('#si-email').fill('maria.alvarez@example.com');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page.locator('h1')).toHaveText('Reset your password');
  const reset = page.locator('#si-reset-email');
  await expect(reset).toBeFocused();
  await expect(reset).toHaveValue('maria.alvarez@example.com');
  await expect(page.locator('#si-email')).toBeHidden();
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.locator('[data-view="sent"]')).toBeVisible();
  await expect(page.locator('[data-view="sent"]')).toContainText('If maria.alvarez@example.com has an account');
  await expect(page.locator('h1')).toBeFocused();
  await page.locator('[data-view="sent"]').getByRole('button', { name: 'Back to sign in' }).click();
  await expect(page.locator('h1')).toHaveText('Sign in');
  await expect(page.locator('#si-password')).toBeFocused();
});

test('sign-in: the address the session timeout sends people to shows the signed-out notice', async ({ page }) => {
  await page.goto('/templates/sign-in.html?expired=1');
  await expect(page.locator('[data-expired]')).toBeVisible();
  await expect(page.locator('[data-expired]')).toContainText('You were signed out');
});

test('sign-in: Caps Lock is reported under the password field while it has focus', async ({ page }) => {
  await page.goto('/templates/sign-in.html');
  const field = page.locator('#si-password');
  const caps = page.locator('.password-caps');
  await expect(caps).toHaveCount(1);
  await expect(caps).toHaveAttribute('aria-live', 'polite');
  const id = await caps.getAttribute('id');
  await expect(field).toHaveAttribute('aria-describedby', new RegExp(id));
  /* empty, it takes no room */
  expect((await caps.boundingBox()).height).toBe(0);
  await field.focus();
  const key = (capsOn) => field.evaluate((el, on) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'A', bubbles: true, modifierCapsLock: on })), capsOn);
  await key(true);
  await expect(caps).toHaveText('Caps Lock is on.');
  await key(false);
  await expect(caps).toHaveText('');
  await key(true);
  await page.locator('#si-email').focus();
  await expect(caps).toHaveText('');
});

test('sign-in: beside the drawer, the panel takes two fifths next to the form; a phone keeps only the name and notice', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/templates/sign-in.html');
  const intro = await page.locator('.si-intro').boundingBox();
  const card = await page.locator('.si-main').boundingBox();
  const room = await page.locator('.si-layout').boundingBox();
  expect(intro.x + intro.width).toBeLessThan(card.x);
  expect(intro.width / room.width).toBeLessThan(0.42);
  expect(intro.y + intro.height).toBeGreaterThan(600);
  await expect(page.locator('.si-tagline')).toBeVisible();
  /* it fills the workspace without making it scroll */
  expect(await page.locator('main').evaluate((m) => m.scrollHeight - m.clientHeight)).toBeLessThanOrEqual(0);
  /* a tablet leaves too little room beside the drawer, so the form stands alone */
  await page.setViewportSize({ width: 900, height: 1024 });
  await expect(page.locator('.si-tagline')).toBeHidden();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('.si-tagline')).toBeHidden();
  await expect(page.locator('.si-brand')).toBeVisible();
  /* the header keeps one row on a phone */
  const bottoms = await page.locator('body > header > :visible').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().bottom));
  expect(Math.max(...bottoms)).toBeLessThan(60);
});

test('sign-in: a quiet footer rests at the bottom of a short page and follows a long one', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/templates/sign-in.html');
  const footer = page.locator('footer.footer-quiet');
  await expect(footer).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const gap = await page.locator('main').evaluate((m) => m.getBoundingClientRect().bottom - m.querySelector('footer').getBoundingClientRect().bottom);
  /* only the page padding sits below it */
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThan(40);
  /* a short window: the footer comes after the form instead of covering it */
  await page.setViewportSize({ width: 375, height: 600 });
  const order = await page.locator('main').evaluate((m) => m.querySelector('footer').getBoundingClientRect().top - m.querySelector('.si-main').getBoundingClientRect().bottom);
  expect(order).toBeGreaterThan(0);
  /* the privacy dialog opens from the footer */
  await footer.getByRole('button', { name: 'Privacy' }).click();
  await expect(page.getByRole('dialog', { name: 'What signing in stores' })).toBeVisible();
});

test('sign-in: the privacy note says what signing in stores', async ({ page }) => {
  await page.goto('/templates/sign-in.html');
  await page.getByRole('button', { name: 'Privacy' }).click();
  const dialog = page.getByRole('dialog', { name: 'What signing in stores' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('30 days');
});

for (const [slug, second, panel] of [
  ['settings', 'Notifications', '#st-notifications'],
  ['record-detail', 'Items', '#rd-items'],
]) {
  test(`${slug}: the tabs switch panels by click and by arrow key`, async ({ page }) => {
    await page.goto(`/templates/${slug}.html`);
    const tabs = page.getByRole('tab');
    await expect(page.locator(panel)).toBeHidden();
    await tabs.filter({ hasText: second }).click();
    await expect(page.locator(panel)).toBeVisible();
    await expect(tabs.filter({ hasText: second })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(tabs.first()).toBeFocused();
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator(panel)).toBeHidden();
  });
}

test('settings: each tab keeps its parts together on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1000 });
  await page.goto('/templates/settings.html');
  const box = (sel) => page.locator(sel).boundingBox();
  /* a tab's content slides in (the tab transition), so measure once it lands */
  const settled = (sel) => page.locator(sel).evaluate((el) =>
    Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))));
  const form = await box('#st-profile form');
  const note = await box('#st-profile .callout');
  expect(form.width).toBeLessThanOrEqual(768);
  expect(note.x, 'the note beside the form').toBeGreaterThan(form.x + form.width);
  expect(note.height, 'the note keeps its own height').toBeLessThan(form.height);

  await page.getByRole('tab', { name: 'Notifications' }).click();
  await settled('#st-notifications');
  const save = await box('#st-notifications .btn-primary');
  expect(save.x + save.width).toBeLessThanOrEqual((await box('#st-notifications form')).x + 768 + 1);

  await page.getByRole('tab', { name: 'Security' }).click();
  await settled('#st-security');
  const [a, b] = [await box('#st-signin'), await box('#st-sessions')];
  expect(b.y, 'signing in and sessions side by side').toBe(a.y);
});

test('settings: appearance applies straight away and agrees with the header switch', async ({ page }) => {
  await page.goto('/templates/settings.html');
  await page.getByRole('tab', { name: 'Appearance' }).click();
  await page.locator('#st-appearance').getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#st-appearance').getByRole('radio', { name: 'Reduced' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  /* the header's switch back to light moves the Appearance choice too */
  await page.locator('header [data-theme-switch] input[value="light"]').check({ force: true });
  await expect(page.locator('#st-appearance input[value="light"]')).toBeChecked();
});

test('the page header puts a dot between plain facts, never after a badge', async ({ page }) => {
  await page.goto('/templates/record-detail.html');
  const dots = await page.locator('.page-header-meta > *').evaluateAll((els) =>
    els.map((el) => getComputedStyle(el, '::before').content));
  /* Invoiced badge (its ::before is its own status dot), Placed (just
     after the badge), Northeast region */
  expect(dots[1]).toBe('none');
  expect(dots[2]).toContain('·');
});

test('settings: closing the account asks first', async ({ page }) => {
  await page.goto('/templates/settings.html');
  await page.getByRole('tab', { name: 'Security' }).click();
  await page.getByRole('button', { name: 'Close account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Close your account?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep my account' }).click();
  await expect(dialog).toBeHidden();
});

test('record-detail: the extra actions open from a menu', async ({ page }) => {
  await page.goto('/templates/record-detail.html');
  const item = page.getByRole('menuitem', { name: 'Cancel order' });
  await expect(item).toBeHidden();
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(item).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(item).toBeHidden();
});

test('record-detail: the order gets the room on a wide screen, the items add up, and Change sits beside its key on a phone', async ({ page }) => {
  const widths = () => page.evaluate(() => ({
    main: document.querySelector('main .with-aside > .stack').getBoundingClientRect().width,
    aside: document.querySelector('main aside').getBoundingClientRect().width,
    sections: [...document.querySelectorAll('#rd-details section')].map((el) => Math.round(el.getBoundingClientRect().top)),
  }));
  await page.setViewportSize({ width: 2560, height: 900 });
  await page.goto('/templates/record-detail.html');
  let w = await widths();
  expect(w.main, 'the order is the wider column').toBeGreaterThan(w.aside * 1.5);
  expect(new Set(w.sections).size, 'customer and order side by side').toBe(1);

  await page.getByRole('tab', { name: /Items/ }).click();
  await expect(page.locator('#rd-details')).toBeHidden();
  const total = page.locator('#rd-items tfoot td');
  await expect(total).toHaveText('$1,284.00');
  await expect(page.locator('#rd-items tfoot th')).toHaveCSS('text-transform', 'none');

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/templates/record-detail.html');
  const row = page.locator('#rd-details .summary-row').first();
  const top = async (sel) => Math.round((await row.locator(sel).boundingBox()).y);
  expect(Math.abs(await top('dt') - await top('.summary-action'))).toBeLessThanOrEqual(4);
});

test('task-board: columns share a row on a desktop, swipe on a phone, and cards pair up in a wide column', async ({ page }) => {
  const lanes = page.locator('.board-lane');
  const tops = () => lanes.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  const strip = () => page.locator('.board-lanes').evaluate((el) => el.scrollWidth - el.clientWidth);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/templates/task-board.html');
  expect(new Set(await tops()).size, 'one row on a desktop').toBe(1);
  expect(await strip(), 'all four columns fit without scrolling').toBeLessThanOrEqual(0);

  /* a phone: one row of columns you swipe through, each most of the width
     so the next peeks in; only the strip scrolls, never the page */
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/templates/task-board.html');
  expect(new Set(await tops()).size, 'still one row on a phone').toBe(1);
  expect(await strip(), 'the strip scrolls sideways').toBeGreaterThan(0);
  const board = await page.locator('.board-lanes').boundingBox();
  const first = await lanes.first().boundingBox();
  expect(first.width / board.width).toBeGreaterThan(0.75);
  expect(first.width / board.width).toBeLessThan(0.95);
  await expect(lanes.first()).toHaveCSS('scroll-snap-align', 'start');
  /* the people filter keeps the photos and drops the visible names */
  await expect(page.locator('.board-person-text').first()).toHaveCSS('position', 'absolute');

  /* a 4K screen: a wide column sets its cards side by side */
  await page.setViewportSize({ width: 2560, height: 1300 });
  await page.goto('/templates/task-board.html');
  const cardTops = await page.locator('[data-lane="todo"] .board-card').evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(cardTops).size, 'four cards in two rows').toBe(2);
});

test('task-board: every card says whose it is, with photos or initials, and opens from anywhere on it', async ({ page }) => {
  await page.goto('/templates/task-board.html');
  for (const name of ['To do', 'In progress', 'Waiting', 'Done this week']) {
    await expect(page.getByRole('region', { name })).toHaveCount(1);
  }
  const cards = page.locator('.board-card');
  await expect(cards).toHaveCount(11);
  await expect(page.locator('.board-card-owner .sr-only', { hasText: 'Assigned to' })).toHaveCount(11);
  /* a mix: three people have photos, one has initials */
  const photos = page.locator('.board-card .avatar img');
  expect(await photos.count()).toBeGreaterThan(0);
  expect(await page.locator('.board-card .avatar:not(:has(img))').count()).toBeGreaterThan(0);
  for (const img of await photos.all()) {
    await expect(img).toHaveAttribute('alt', '');
    expect(await img.evaluate((el) => el.complete && el.naturalWidth > 0), 'the photo loads').toBe(true);
  }
  /* the column counts are read as "4 tasks", not a bare number */
  await expect(page.locator('[data-lane="todo"] [data-count]')).toHaveText('4 tasks');
  /* the title's link covers the card, so a click anywhere on it opens the task */
  const card = cards.first();
  const box = await card.boundingBox();
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).closest('a')?.className,
    [box.x + box.width / 2, box.y + box.height - 8]);
  expect(hit).toContain('stretched-link');
});

test('task-board: a card moves to another column from its menu, with the counts and focus following', async ({ page }) => {
  await page.goto('/templates/task-board.html');
  const title = 'Confirm delivery window for WZ-2026-0041';
  await page.getByRole('button', { name: `Move ${title}` }).click();
  /* the menu offers only the other columns */
  await expect(page.getByRole('menuitem', { name: 'To do' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'In progress' }).click();

  const doing = page.locator('[data-lane="doing"]');
  await expect(doing.locator('.board-card-title').first()).toHaveText(title);
  await expect(page.locator('[data-lane="todo"] [data-count]')).toHaveText('3 tasks');
  await expect(doing.locator('[data-count]')).toHaveText('4 tasks');
  await expect(page.locator('#tb-status')).toHaveText(`Moved ${title} to In progress.`);
  await expect(page.getByRole('button', { name: `Move ${title}` })).toBeFocused();

  /* and its menu now offers To do again, but not In progress */
  await page.getByRole('button', { name: `Move ${title}` }).click();
  await expect(page.getByRole('menuitem', { name: 'To do' })).toHaveCount(1);
  await expect(page.getByRole('menuitem', { name: 'In progress' })).toHaveCount(0);
});

test('task-board: picking a person shows only their tasks and says how many', async ({ page }) => {
  await page.goto('/templates/task-board.html');
  await page.getByRole('button', { name: /Kim Lee/ }).click();
  await expect(page.locator('.board-card:not(.hidden)')).toHaveCount(3);
  await expect(page.locator('.board-card:not(.hidden)[data-owner="kim"]')).toHaveCount(3);
  await expect(page.locator('#tb-total')).toHaveText('3 of 11 tasks');
  await expect(page.locator('#tb-status')).toHaveText('Showing 3 tasks for Kim Lee.');
  /* a column with nothing for Kim says so rather than standing empty */
  await expect(page.locator('[data-lane="waiting"] .board-empty')).toBeVisible();
  await expect(page.locator('[data-lane="waiting"] [data-count]')).toHaveText('0 tasks');

  await page.getByRole('button', { name: 'Everyone' }).click();
  await expect(page.locator('.board-card:not(.hidden)')).toHaveCount(11);
  await expect(page.locator('#tb-total')).toHaveText('11 tasks');
  await expect(page.locator('[data-lane="waiting"] .board-empty')).toBeHidden();
});

test('task-board: cards slide to their new places, and reduced motion makes the change instant', async ({ page }) => {
  /* the slide starts inside the click handler, so the animations are counted
     in the same task as the click, before a loaded machine lets them finish */
  const clickAndCount = () => page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => /Maria Alvarez/.test(b.textContent + (b.getAttribute('aria-label') || '')));
    btn.click();
    return [...document.querySelectorAll('.board-card')].flatMap((el) => el.getAnimations()).length;
  });
  await page.goto('/templates/task-board.html');
  expect(await clickAndCount(), 'cards animate').toBeGreaterThan(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/templates/task-board.html');
  expect(await clickAndCount(), 'nothing animates').toBe(0);
  await expect(page.locator('.board-card:not(.hidden)')).toHaveCount(3);
});

test('dashboard: panels share a row on a wide screen and every panel is full width on a phone', async ({ page }) => {
  const box = (id) => page.locator(`#${id}`).evaluate((el) => {
    const r = el.closest('section').getBoundingClientRect();
    return { left: Math.round(r.left), top: Math.round(r.top), width: r.width };
  });

  await page.setViewportSize({ width: 2560, height: 1200 });
  await page.goto('/templates/dashboard.html');
  const [trend, activity] = [await box('dash-trend'), await box('dash-activity')];
  expect(activity.top, 'activity beside the chart').toBe(trend.top);
  expect(activity.left).toBeGreaterThan(trend.left);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/templates/dashboard.html');
  const main = await page.locator('#main > div').evaluate((el) => el.clientWidth - 32);
  for (const id of ['dash-trend', 'dash-recent', 'dash-activity', 'dash-attention']) {
    expect((await box(id)).width, id).toBeGreaterThanOrEqual(main);
  }
  /* two figures to a row, so the four do not fill the first screen alone */
  const tops = await page.locator('.stat-card').evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(2);
});

test('application-form: progress sits beside a capped form on a wide screen and above it on a phone', async ({ page }) => {
  const sizes = () => page.evaluate(() => {
    const f = document.querySelector('main form').getBoundingClientRect();
    const a = document.querySelector('main aside').getBoundingClientRect();
    const g = document.querySelectorAll('main form .form-group');
    return {
      form: f.width, aside: a.width,
      beside: a.top < f.bottom && a.left > f.right,
      above: a.bottom <= f.top,
      /* room between the date of birth error and the email label under it */
      fieldGap: g[2].getBoundingClientRect().top - g[1].getBoundingClientRect().bottom,
    };
  });
  await page.setViewportSize({ width: 2560, height: 900 });
  await page.goto('/templates/application-form.html');
  let s = await sizes();
  expect(s.beside).toBe(true);
  expect(s.form, 'the fields stop at a comfortable length').toBeLessThanOrEqual(768);
  expect(s.aside).toBeGreaterThan(500);
  expect(s.fieldGap).toBeGreaterThanOrEqual(12);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/templates/application-form.html');
  s = await sizes();
  expect(s.above, 'progress comes before the form').toBe(true);
  expect(s.aside).toBeGreaterThan(330);
});

test('records: the orders sort, the chips remove themselves, and each order is a card on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/templates/records.html');
  const first = () => page.locator('tbody tr').first().locator('td').first().textContent();
  expect(await first()).toBe('WZ-2026-0047');
  /* totals sort by value, not by their text */
  await page.getByRole('button', { name: 'Total', exact: true }).click();
  await expect(page.locator('th', { hasText: 'Total' })).toHaveAttribute('aria-sort', 'ascending');
  await expect(page.locator('tbody tr').first().locator('td').nth(4)).toHaveText('$59.00');

  /* removing a chip moves focus to the one left; clearing focuses the search */
  await page.getByRole('button', { name: 'Remove filter: placed this month' }).click();
  await expect(page.getByRole('button', { name: 'Remove filter: total over $50' })).toBeFocused();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.locator('#rec-search')).toBeFocused();
  await expect(page.locator('#rec-chips')).toBeHidden();

  /* the quick filters are a segmented group, not tabs */
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Order status' })).toBeVisible();

  /* a large monitor: the search stops growing at its cap */
  await page.setViewportSize({ width: 2560, height: 900 });
  expect((await page.locator('.filter-bar .form-search').boundingBox()).width).toBeLessThanOrEqual(512);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/templates/records.html');
  const box = page.locator('.table-container');
  expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await expect(page.locator('thead')).toHaveCSS('position', 'absolute');
});

test('the template header stays on one row on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/templates/dashboard.html');
  const tops = await page.locator('header.navbar > :visible').evaluateAll((els) =>
    els.map((el) => { const r = el.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }));
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(4);
});

test('states: the five ways of showing no data are each present and worded differently', async ({ page }) => {
  await page.goto('/templates/states.html');
  /* still loading first: busy, and saying so in words */
  const activity = page.getByRole('region', { name: 'Team activity' });
  await expect(activity.locator('[aria-busy="true"]')).toBeVisible();
  await expect(activity.getByRole('status')).toHaveText('Loading team activity');

  const titles = await page.locator('.empty-title').allTextContents();
  expect(titles).toHaveLength(4);
  expect(new Set(titles).size).toBe(4);
  /* the failure is colored apart, shows a short reference, and carries the
     full detail in a copy button */
  const failed = page.getByRole('region', { name: 'Recent payments' });
  await expect(failed.locator('.empty-state-danger')).toBeVisible();
  await expect(failed.locator('.empty-detail')).toContainText('PAY-7F3A21');
  await expect(failed.getByRole('button', { name: 'Copy the error details' })).toHaveAttribute('data-copy', /TimeoutError/);
  const tint = (sel) => page.locator(sel).evaluate((el) => getComputedStyle(el).color);
  expect(await tint('#ws-payments .empty-state > svg')).not.toBe(await tint('#ws-orders .empty-state > svg'));
  /* an icon inside the detail line keeps a button's size, not the 3rem illustration */
  expect((await failed.locator('.empty-detail svg').first().boundingBox()).width).toBeLessThan(24);
  /* the filtered state never offers to create something; no access names who can grant it */
  const filtered = page.getByRole('region', { name: 'Orders to approve' });
  await expect(filtered.getByRole('button', { name: /new|create/i })).toHaveCount(0);
  const access = page.getByRole('region', { name: 'Payroll reports' });
  await expect(access).toContainText('Alex Morgan');
  await expect(access.getByRole('button', { name: 'Request access' })).toBeVisible();
});

test('states: clearing the filters shows the hidden orders, and restoring them brings the empty state back', async ({ page }) => {
  await page.goto('/templates/states.html');
  const panel = page.getByRole('region', { name: 'Orders to approve' });
  await panel.getByRole('button', { name: 'Clear filters' }).click();
  await expect(panel.locator('.list-group-item')).toHaveCount(2);
  await expect(panel.locator('.list-group-item').first()).toBeFocused();
  await expect(panel.locator('[data-filters]')).toHaveText('All regions · This month');
  await expect(panel.getByRole('status')).toHaveText(/2 orders/);
  await panel.getByRole('button', { name: 'Restore filters' }).click();
  await expect(panel.locator('.empty-title')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Clear filters' })).toBeFocused();
  await expect(panel.locator('[data-filters]')).toHaveText('Southwest · This week');
});

test('states: the first retry fails again with a new reference, and the second loads the payments', async ({ page }) => {
  await page.goto('/templates/states.html');
  const panel = page.getByRole('region', { name: 'Recent payments' });
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect(panel.locator('[data-state="loading"]')).toBeVisible();
  await expect(panel.locator('[data-state="loading"]')).toHaveAttribute('aria-busy', 'true');
  await expect(panel.locator('.empty-detail')).toContainText('PAY-8B2E04');
  await expect(panel.locator('[data-why]')).toContainText('Still no answer');
  await expect(panel.getByRole('button', { name: 'Copy the error details' })).toHaveAttribute('data-copy', /PAY-8B2E04/);
  await expect(panel.getByRole('button', { name: 'Try again' })).toBeFocused();
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect(panel.locator('tbody tr')).toHaveCount(3);
  await expect(panel.locator('[data-state="list"]')).toBeFocused();
  await expect(panel.getByRole('status')).toHaveText(/loaded/);
});

test('states: the activity arrives with photos and initials, and Reload plays the loading again', async ({ page }) => {
  await page.goto('/templates/states.html');
  const panel = page.getByRole('region', { name: 'Team activity' });
  await expect(panel.locator('.list-group-item')).toHaveCount(3);
  await expect(panel.locator('.list-group')).toBeVisible();
  await expect(panel.locator('[aria-busy="true"]')).toBeHidden();
  await expect(panel.locator('.avatar img')).toHaveCount(2);
  await expect(panel.locator('.avatar').last()).toHaveText('TB');
  await panel.getByRole('button', { name: 'Reload' }).click();
  await expect(panel.locator('[aria-busy="true"]')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Reload' })).toHaveAttribute('aria-disabled', 'true');
  await expect(panel.locator('.list-group')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Reload' })).not.toHaveAttribute('aria-disabled', 'true');
});

test('states: asking for access keeps the button focused and says the request went', async ({ page }) => {
  await page.goto('/templates/states.html');
  const panel = page.getByRole('region', { name: 'Payroll reports' });
  /* from the keyboard: Safari does not focus a button on a mouse click */
  const ask = panel.getByRole('button', { name: 'Request access' });
  await ask.focus();
  await ask.press('Enter');
  await expect(panel.getByRole('button', { name: 'Request sent' })).toBeFocused();
  await expect(panel.getByRole('button', { name: 'Request sent' })).toHaveAttribute('aria-disabled', 'true');
  await expect(panel.getByRole('status')).toHaveText('Request sent to Alex Morgan.');
});

test('states: all five panels fit a 1440 by 900 laptop screen, three across', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/templates/states.html');
  await expect(page.locator('#ws-activity .list-group')).toBeVisible();
  const boxes = await page.locator('#ws-grid > section').evaluateAll((els) =>
    els.map((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: r.bottom }; }));
  expect(new Set(boxes.map((b) => b.top)).size).toBe(2);
  expect(boxes.filter((b) => b.top === boxes[0].top)).toHaveLength(3);
  for (const b of boxes) expect(b.bottom).toBeLessThanOrEqual(900);
});

test('the guided application refuses to submit until its checks pass, then confirms', async ({ page }) => {
  await page.goto('/templates/grant-application.html');
  const next = page.locator('#ga-next');
  const blocked = page.locator('#ga-blocked');
  await expect(next).toHaveText('Submit application');
  await next.click();
  await expect(blocked).toBeVisible();
  await expect(blocked).toBeFocused();
  await expect(blocked).toContainText('upload the missing budget breakdown');

  /* a Change link goes back to that step, and the stepper follows */
  await page.locator('[data-go="4"]').first().click();
  await expect(page.locator('[data-step="4"]')).toBeVisible();
  await expect(page.locator('#ga-s4')).toBeFocused();
  await expect(page.locator('#ga-stepper .stepper-step').nth(3)).toHaveAttribute('aria-current', 'step');

  /* uploading the budget clears its check */
  await page.locator('#ga-file').setInputFiles({ name: 'budget.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await next.click();
  await expect(page.locator('#ga-check-budget .checklist-state')).toHaveText('Passed');

  await page.locator('#ga-declare').check();
  await next.click();
  await expect(page.locator('[data-step="6"]')).toBeVisible();
  await expect(page.locator('#ga-s6')).toBeFocused();
  await expect(page.locator('#ga-nav')).toBeHidden();
});

test('the document library switches between a list and a grid of the same files', async ({ page }) => {
  await page.goto('/templates/documents.html');
  await expect(page.locator('#doc-list')).toBeVisible();
  await expect(page.locator('#doc-grid')).toBeHidden();
  await page.locator('#doc-view .segmented-option', { hasText: 'Grid' }).click();
  await expect(page.locator('#doc-grid')).toBeVisible();
  await expect(page.locator('#doc-list')).toBeHidden();
  /* the bulk action bar follows the file table's selection */
  await page.locator('#doc-view .segmented-option', { hasText: 'List' }).click();
  await page.locator('#doc-table .table-select-row').nth(1).check();
  await expect(page.locator('.bulk-bar .bulk-count')).toHaveText('1 file selected');
});
