/*  Accessibility regression tests: axe-core runs against the component
 *  showcase (all themes) and every generated docs page (light and dark,
 *  plus high contrast for a representative subset). Any WCAG 2.0/2.1 A
 *  or AA violation fails the build. */

import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { TEMPLATES } from '../build/templates.mjs';

const manifest = JSON.parse(readFileSync(new URL('../docs/src/manifest.json', import.meta.url), 'utf8'));
const docSlugs = manifest.groups.flatMap((g) => g.pages.map((p) => p.slug));
const allThemeSlugs = ['index', 'buttons', 'design-tokens', 'validation', 'code-block', 'splitter'];

/* The docs are a SPA: index.html is the shell; ?page=<slug> loads the
   fragment into the workspace and stamps body[data-page] when done. */
async function gotoDoc(page, slug) {
  await page.goto(`/docs/index.html?page=${slug}`);
  await page.locator(`body[data-page="${slug}"]`).waitFor();
}

const pages = [
  { name: 'landing', path: '/index.html', themes: ['light', 'dark', 'high-contrast'] },
  /* The templates are meant to be copied, so they are held to the same standard
     as everything else rather than treated as throwaway demos. */
  ...[...TEMPLATES.map((t) => t.slug), 'starter'].map((slug) => ({
    name: `template/${slug}`,
    path: `/templates/${slug}.html`,
    themes: ['light', 'dark', 'high-contrast'],
  })),
  { name: 'showcase', path: '/showcase.html', themes: ['light', 'dark', 'high-contrast'] },
  ...docSlugs.map((slug) => ({
    name: `docs/${slug}`,
    path: `/docs/index.html?page=${slug}`,
    slug,
    /* every docs page in both everyday themes; high contrast for the subset */
    themes: allThemeSlugs.includes(slug) ? ['light', 'dark', 'high-contrast'] : ['light', 'dark'],
  })),
];

for (const page of pages) {
  for (const theme of page.themes) {
    test(`${page.name} — ${theme} — axe`, async ({ page: pw }) => {
      /* Reduced motion collapses the library's transitions, so axe never
         samples a color mid-transition after the theme switch below. */
      await pw.emulateMedia({ reducedMotion: 'reduce' });
      await pw.goto(page.path);
      if (page.slug) await pw.locator(`body[data-page="${page.slug}"]`).waitFor();
      /* switch through the public API so the shipped code path (including
         the Chromium style-recalc workaround) is what gets tested */
      await pw.evaluate((t) => window.WebziconTheme.set(t), theme);
      await pw.waitForTimeout(100);

      const results = await new AxeBuilder({ page: pw })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();

      const summary = results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
      }));
      expect(summary, JSON.stringify(summary, null, 2)).toEqual([]);
    });
  }
}

test('showcase — modal keyboard contract', async ({ page }) => {
  await page.goto('/showcase.html');
  await page.evaluate(() => window.WebziconUI.modal.open('demo-modal-md'));
  await expect(page.locator('#demo-modal-md .modal')).toHaveAttribute('aria-modal', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#demo-modal-md')).toHaveClass(/hidden/);
});

test('showcase — dropdown keyboard contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const trigger = page.locator('[data-dropdown] .dropdown-trigger').first();
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
});

test('showcase — tabs keyboard contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const active = page.locator('.tab-nav .tab-btn[aria-selected="true"]').first();
  await active.focus();
  await page.keyboard.press('ArrowRight');
  const focused = page.locator('.tab-btn:focus');
  await expect(focused).toHaveAttribute('aria-selected', 'true');
});

test('showcase — toast live region contract', async ({ page }) => {
  await page.goto('/showcase.html');
  await page.evaluate(() => window.WebziconUI.toast.show('Saved.', { variant: 'success' }));
  const toast = page.locator('.toast');
  await expect(toast).toHaveAttribute('role', 'status');
  await expect(toast.locator('.toast-dismiss')).toHaveAttribute('aria-label', 'Dismiss notification');
  await page.evaluate(() => window.WebziconUI.toast.show('Failed.', { variant: 'danger' }));
  await expect(page.locator('.toast-danger')).toHaveAttribute('role', 'alert');
});

test('showcase — confirm dialog contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const escaped = page.evaluate(() =>
    window.WebziconUI.confirm({ title: 'Delete?', message: 'Gone forever.', danger: true })
  );
  const dialog = page.locator('[role="alertdialog"]');
  await expect(dialog).toBeVisible();
  /* danger confirm focuses the safe choice */
  await expect(dialog.locator('.btn-secondary')).toBeFocused();
  await page.keyboard.press('Escape');
  expect(await escaped).toBe(false);
  await expect(dialog).toHaveCount(0);

  const confirmed = page.evaluate(() =>
    window.WebziconUI.confirm({ title: 'Publish?', message: 'Ready to go.' })
  );
  await page.locator('[role="alertdialog"] .btn-primary').click();
  expect(await confirmed).toBe(true);
});

test('showcase — tooltip contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const owner = page.locator('[data-tooltip]').first();
  /* in view first: focusing a control far down the page scrolls it, and the
     tooltip then follows on the next frame, which a slow engine (WebKit on
     Linux in CI) had not painted when the gap was read */
  await owner.scrollIntoViewIfNeeded();
  await owner.focus();
  const tip = page.locator('[role="tooltip"]');
  await expect(tip).toBeVisible();
  await expect(owner).toHaveAttribute('aria-describedby', /wz-tooltip/);
  await expect.poll(() => page.evaluate(() => {
    const tr = document.querySelector('[role="tooltip"]').getBoundingClientRect();
    const or = document.querySelector('[aria-describedby^="wz-tooltip"]').getBoundingClientRect();
    return Math.min(Math.abs(or.top - tr.bottom), Math.abs(tr.top - or.bottom));
  })).toBeLessThanOrEqual(12);
  /* The ARIA alone passed for eleven releases while the tooltip had no
     visual CSS at all (v0.19.0 to v0.40.0). Assert that it is painted as a
     layer: fixed, above the page, a real box, and next to its owner. */
  const look = await page.evaluate(() => {
    const t = document.querySelector('[role="tooltip"]');
    const o = document.querySelector('[aria-describedby^="wz-tooltip"]');
    const c = getComputedStyle(t);
    const tr = t.getBoundingClientRect();
    const or = o.getBoundingClientRect();
    return {
      position: c.position, z: parseInt(c.zIndex, 10), bg: c.backgroundColor,
      color: c.color, padding: parseFloat(c.paddingLeft), width: tr.width,
      gap: Math.min(Math.abs(or.top - tr.bottom), Math.abs(tr.top - or.bottom)),
    };
  });
  expect(look.position).toBe('fixed');
  expect(look.z).toBeGreaterThan(0);
  expect(look.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(look.bg).not.toBe(look.color);
  expect(look.padding).toBeGreaterThan(0);
  expect(look.width).toBeLessThanOrEqual(330);
  expect(look.gap).toBeLessThanOrEqual(12);
  /* WCAG 1.4.13: the pointer can move onto the tooltip without losing it */
  await page.mouse.move(0, 0);
  await owner.hover();
  await expect(tip).toBeVisible();
  const box = await tip.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await expect(tip).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
});

test('showcase — switch keyboard contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const sw = page.locator('.switch-input[role="switch"]').nth(1);
  await sw.focus();
  await expect(sw).not.toBeChecked();
  await page.keyboard.press(' ');
  await expect(sw).toBeChecked();
});

test('showcase — autocomplete keyboard contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const input = page.locator('#demo-combo');
  await expect(input).toHaveAttribute('role', 'combobox');
  await input.focus();
  await input.pressSequentially('pa');
  await expect(input).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', /wz-autocomplete-opt/);
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue('Pacific');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
});

test('showcase — error summary contract', async ({ page }) => {
  await page.goto('/showcase.html');
  await page.locator('#demo-validate-form button[type="submit"]').click();
  const summary = page.locator('.error-summary');
  await expect(summary).toBeVisible();
  await expect(summary).toBeFocused();
  await summary.locator('a').first().click();
  await expect(page.locator('#demo-val-name')).toBeFocused();
  await expect(page.locator('#demo-val-name')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#demo-val-name-error')).toBeVisible();
  /* filling the fields and resubmitting clears everything */
  await page.locator('#demo-val-name').fill('Alex Morgan');
  await page.locator('#demo-val-email').fill('g@example.com');
  await page.locator('#demo-validate-form button[type="submit"]').click();
  await expect(summary).toHaveCount(0);
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
});

test('showcase — action menu keyboard contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const trigger = page.locator('[data-menu] .menu-trigger').first();
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const focused = page.locator('.menu-item:focus');
  await expect(focused).toHaveAttribute('role', 'menuitem');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
});

test('showcase — drawer contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const opener = page.locator('button[onclick*="demo-drawer"]').first();
  await opener.click();
  const drawer = page.locator('#demo-drawer .drawer');
  await expect(drawer).toHaveAttribute('aria-modal', 'true');
  await expect(drawer).toHaveAttribute('role', 'dialog');
  await page.keyboard.press('Escape');
  await expect(page.locator('#demo-drawer')).toHaveClass(/hidden/);
  await expect(opener).toBeFocused();
});

test('showcase — sortable table contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const table = page.locator('table[data-sortable]').first();
  const firstTh = table.locator('th[data-sort]').first();
  await expect(firstTh).toHaveAttribute('aria-sort', 'none');
  await firstTh.locator('.table-sort-btn').click();
  await expect(firstTh).toHaveAttribute('aria-sort', 'ascending');
  await expect(table.locator('tbody tr td').first()).toHaveText('Central');
  await firstTh.locator('.table-sort-btn').click();
  await expect(firstTh).toHaveAttribute('aria-sort', 'descending');
  await expect(table.locator('tbody tr td').first()).toHaveText('Southwest');
  /* numeric column sorts numerically, not lexically */
  const claimsTh = table.locator('th[data-sort]').nth(1);
  await claimsTh.locator('.table-sort-btn').click();
  await expect(table.locator('tbody tr').first().locator('td').nth(1)).toHaveText('105');
});

test('showcase — character counter contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const field = page.locator('#demo-charcount');
  const counter = page.locator('#demo-charcount-counter');
  await expect(counter).toHaveText('You have 80 characters remaining');
  await field.fill('Hello');
  await expect(counter).toHaveText('You have 75 characters remaining');
  await expect(field).toHaveAttribute('aria-describedby', /demo-charcount-counter/);
});

test('showcase — password toggle contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const input = page.locator('#demo-password');
  const toggle = page.locator('.password-toggle').first();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(input).toHaveAttribute('type', 'text');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(input).toHaveAttribute('type', 'password');
});

test('showcase — dismissible alert and copy button contract', async ({ page }) => {
  await page.goto('/showcase.html');
  /* dismiss removes the alert */
  const alert = page.locator('.alert:has(.alert-dismiss)').first();
  await alert.locator('[data-wz-dismiss]').click();
  await expect(alert).toHaveCount(0);
  /* copy announces + flashes (clipboard stubbed for headless) */
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.resolve() }, configurable: true,
    });
  });
  const copyBtn = page.locator('[data-copy-target]').first();
  await copyBtn.click();
  await expect(copyBtn).toHaveClass(/is-copied/);
});

test('showcase — date picker keyboard contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const toggle = page.locator('[data-date-picker] .date-picker-toggle').first();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const grid = page.locator('.date-picker-dialog [role="grid"]');
  await expect(grid).toBeVisible();
  const focused = page.locator('.date-picker-day:focus');
  await expect(focused).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('#demo-datepick')).toHaveValue(/^\d{2}\/\d{2}\/\d{4}$/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  /* Escape closes without selecting */
  await toggle.click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.date-picker-dialog')).toHaveClass(/hidden/);
});

test('showcase — popover contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const trigger = page.locator('[data-popover] .popover-trigger').first();
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  /* focus moved into the panel (its first focusable is a link) */
  await expect(page.locator('.popover-panel a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
});

test('showcase — number input contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const input = page.locator('#demo-number');
  const inc = page.locator('[data-number-input] [data-step="1"]');
  const dec = page.locator('[data-number-input] [data-step="-1"]');
  await inc.click();
  await expect(input).toHaveValue('2');
  await dec.click();
  await dec.click();
  await expect(input).toHaveValue('0');
  await expect(dec).toBeDisabled(); /* at min */
});

test('showcase — tag input contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const field = page.locator('#demo-tags');
  await field.fill('Enterprise');
  await page.keyboard.press('Enter');
  await field.fill('Renewal');
  await page.keyboard.press('Enter');
  await expect(page.locator('#demo-tag-input .tag-chip')).toHaveCount(2);
  await expect(page.locator('#demo-tag-input input[type="hidden"]')).toHaveValue('Enterprise,Renewal');
  /* Backspace on empty field removes the last chip */
  await page.keyboard.press('Backspace');
  await expect(page.locator('#demo-tag-input .tag-chip')).toHaveCount(1);
  /* remove button is labeled */
  await expect(page.locator('.tag-remove').first()).toHaveAttribute('aria-label', 'Remove Enterprise');
});

test('showcase — table selection and expansion contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const table = page.locator('table[data-selectable]');
  const all = table.locator('.table-select-all');
  const rows = table.locator('.table-select-row');
  await rows.first().check();
  await expect(all).toHaveJSProperty('indeterminate', true);
  await all.check();
  await expect(rows.nth(1)).toBeChecked();
  /* expandable */
  const expand = table.locator('.table-expand-btn').first();
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expand.click();
  await expect(expand).toHaveAttribute('aria-expanded', 'true');
  await expect(table.locator('.table-detail-row').first()).toBeVisible();
});

test('showcase — multi-select contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const trigger = page.locator('#demo-multi .multi-select-trigger');
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#demo-multi input[type="checkbox"]').first()).toBeFocused();
  await page.locator('#demo-multi input[value="Sales"]').check();
  await page.locator('#demo-multi input[value="Support"]').check();
  await expect(trigger.locator('.placeholder')).toHaveText('Sales, Support');
  await page.locator('#demo-multi input[value="Billing"]').check();
  await expect(trigger.locator('.placeholder')).toHaveText('3 selected');
  await expect(page.locator('#demo-multi input[type="hidden"]')).toHaveValue('Sales,Support,Billing');
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
});

test('showcase — input mask contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const ssn = page.locator('#demo-ssn');
  await ssn.pressSequentially('123456789');
  await expect(ssn).toHaveValue('123-45-6789');
  const phone = page.locator('#demo-phone');
  await phone.pressSequentially('7175551234');
  await expect(phone).toHaveValue('(717) 555-1234');
});

test('showcase — range output and navbar toggle contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const range = page.locator('#demo-range');
  await range.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-range-output] output')).toHaveText('61');
  /* navbar toggle appears below 768px and controls the nav */
  await page.setViewportSize({ width: 500, height: 800 });
  /* the demo navbar in the page, not the site header above it */
  const demo = page.locator('#main .navbar').first();
  const toggle = demo.locator('[data-navbar-toggle]');
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(demo.locator('.navbar-nav')).toHaveClass(/is-open/);
});

test('showcase — split button and chip dismiss contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const trigger = page.locator('.split-btn .menu-trigger');
  await trigger.click();
  await expect(page.locator('.split-btn .menu-item:focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  /* chip dismiss */
  const chips = page.locator('.filter-chips .chip');
  const before = await chips.count();
  await chips.first().locator('[data-wz-dismiss]').click();
  await expect(chips).toHaveCount(before - 1);
});

test('showcase — loading overlay and back-to-top contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const host = page.locator('#demo-loading-host');
  await page.evaluate(() => window.WebziconUI.loading.show(document.getElementById('demo-loading-host'), 'Refreshing'));
  await expect(host).toHaveAttribute('aria-busy', 'true');
  await expect(host.locator('.loading-overlay [role="status"]')).toHaveText('Refreshing');
  await page.evaluate(() => window.WebziconUI.loading.hide(document.getElementById('demo-loading-host')));
  await expect(host.locator('.loading-overlay')).toHaveCount(0);
  /* back-to-top reveals after scrolling and returns focus to #main */
  const btt = page.locator('[data-back-to-top]');
  await expect(btt).toHaveClass(/hidden/);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(btt).not.toHaveClass(/hidden/);
  await btt.click();
  await expect(page.locator('#main')).toBeFocused();
});

test('docs — in-page nav (progress scrollspy) contract', async ({ page }) => {
  await gotoDoc(page, 'in-page-nav');
  await page.setViewportSize({ width: 1440, height: 900 });
  const nav = page.locator('#doc-ip-nav');
  /* builds from headings, assigns ids, nests h3 under h2 */
  const links = nav.locator('.toc-link');
  await expect(links).toHaveCount(18);
  await expect(links.nth(2)).toHaveText('Find the order number');
  await expect(nav.locator('.toc-list-nested .toc-link')).toHaveCount(10);
  /* SVG indicator present with a live dash segment */
  await expect(nav.locator('.toc-indicator')).toHaveAttribute('d', /M 8/);
  /* first section active initially, with aria-current */
  await expect(links.first()).toHaveAttribute('aria-current', 'location');
  /* progress indicator renders */
  await expect(nav.locator('.toc-progress')).toHaveText(/%$/);
  /* scrolling the NESTED container (not the window) moves the active set —
     the regression that broke the old initToc inside the App Shell */
  await page.locator('#doc-ip-article').evaluate((el) => {
    el.parentElement.scrollTop = el.parentElement.scrollHeight;
  });
  await expect(links.last()).toHaveAttribute('aria-current', 'location', { timeout: 3000 });
  await expect(nav.locator('.toc-progress')).toHaveText('100%');
  /* clicking a link scrolls the container and focuses the heading */
  await links.first().click();
  await expect.poll(() => page.locator('#doc-ip-article').evaluate(
    (el) => el.parentElement.scrollTop)).toBeLessThan(60);
  const focusedText = await page.evaluate(() => document.activeElement.textContent);
  expect(focusedText).toBe('Who can return');
  /* change event fires with the active ids */
  const eventIds = await page.evaluate(() => new Promise((resolve) => {
    document.querySelector('#doc-ip-nav')
      .addEventListener('webzicon:toc-change', (e) => resolve(e.detail.activeIds), { once: true });
    const scroller = document.querySelector('#doc-ip-article').parentElement;
    scroller.scrollTop = scroller.scrollHeight / 2;
  }));
  expect(Array.isArray(eventIds)).toBe(true);
  expect(eventIds.length).toBeGreaterThan(0);
});

test('showcase — command palette contract', async ({ page }) => {
  await page.goto('/showcase.html');
  await page.keyboard.press('Control+k');
  const input = page.locator('.command-palette-input');
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('role', 'combobox');
  await input.pressSequentially('theme');
  await expect(page.locator('.command-palette-item')).toHaveCount(1);
  await expect(input).toHaveAttribute('aria-activedescendant', /wz-cmd/);
  await page.keyboard.press('Enter'); /* runs "Toggle theme" */
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.command-palette-input')).not.toBeVisible();
});

test('showcase — charts render with labels', async ({ page }) => {
  await page.goto('/showcase.html');
  const donut = page.locator('#demo-chart-donut');
  await expect(donut).toHaveAttribute('role', 'figure');
  await expect(donut).toHaveAttribute('aria-label', 'Orders by status');
  await expect(donut.locator('.chart-slice').first()).toHaveAccessibleName('Shipped: 62 (62%)');
  await expect(donut.locator('.chart-legend li')).toHaveCount(3);
  await expect(page.locator('#demo-chart-bar .chart-row')).toHaveCount(3);
  await expect(page.locator('#demo-chart-area .chart-line')).toHaveCount(1);
});

test('showcase — tree view keyboard contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const tree = page.locator('[data-tree]');
  await expect(tree).toHaveAttribute('role', 'tree');
  const first = tree.locator('.tree-item').first();
  await first.focus();
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight'); /* expand */
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowRight'); /* enter group */
  await expect(tree.locator('.tree-item').nth(1)).toBeFocused();
  await page.keyboard.press('ArrowLeft'); /* back to parent */
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowLeft'); /* collapse */
  await expect(first).toHaveAttribute('aria-expanded', 'false');
});

test('showcase — table row navigation contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const table = page.locator('#demo-rownav');
  const rows = table.locator('tbody tr');
  await rows.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  /* install the listener first, then press — avoids racing the evaluate */
  await page.evaluate(() => {
    window.__rowActivated = new Promise((resolve) => {
      document.getElementById('demo-rownav').addEventListener('webzicon:row-activate',
        (e) => resolve(e.detail.row.cells[0].textContent), { once: true });
    });
  });
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.__rowActivated)).toBe('M. Rivera');
});

test('showcase — session timeout warning contract', async ({ page }) => {
  await page.goto('/showcase.html');
  /* the warning shows after 300ms and stays for several seconds: with a
     400ms warning the session ended before a slow engine clicked the button */
  await page.evaluate(() => {
    window.session = window.WebziconUI.sessionTimeout.init({ timeout: 6000, warning: 5700, onExtend: () => { window.extended = true; } });
  });
  const dialog = page.locator('[role="alertdialog"]:visible');
  await expect(dialog).toBeVisible({ timeout: 3000 });
  await expect(dialog.locator('.modal-title')).toHaveText('Are you still there?');
  const stay = dialog.locator('.btn-primary');
  await expect(stay).toBeFocused();
  await stay.click();
  /* staying restarts the clock, so the warning comes back 300ms later: check
     that the click extended the session, then stop the timer before checking
     that the dialog has gone (this raced, and failed once in CI on WebKit) */
  await expect.poll(() => page.evaluate(() => window.extended)).toBe(true);
  await page.evaluate(() => window.session.destroy());
  await expect(page.locator('[role="alertdialog"]:visible')).toHaveCount(0);
});

test('exit this page blanks and navigates', async ({ page }) => {
  await page.goto('/showcase.html');
  await page.evaluate(() => {
    const a = document.createElement('a');
    a.className = 'exit-page';
    a.setAttribute('data-exit-page', '');
    a.setAttribute('data-exit-href', '#exited');
    a.href = '#exited';
    a.textContent = 'Exit this page';
    document.body.appendChild(a);
    window.WebziconUI.init();
  });
  /* triple-Shift triggers the exit */
  await page.keyboard.press('Shift');
  await page.keyboard.press('Shift');
  await page.keyboard.press('Shift');
  await expect(page).toHaveURL(/#exited/);
  const bodyChildren = await page.evaluate(() => document.body.children.length);
  expect(bodyChildren).toBe(0);
});

test('docs — theme picker and font-size control contract', async ({ page }) => {
  await gotoDoc(page, 'themes');
  const picker = page.locator('[data-theme-picker]');
  await picker.selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  /* outside changes reflect back into the select */
  await page.evaluate(() => window.WebziconTheme.set('high-contrast'));
  await expect(picker).toHaveValue('high-contrast');
  await picker.selectOption('light');
  /* font size control scales the root */
  await gotoDoc(page, 'font-size');
  await page.locator('select[data-font-size-control]').selectOption('large');
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
  const rootPx = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(rootPx).toBeCloseTo(18, 0); /* 112.5% of 16 */
  await page.locator('select[data-font-size-control]').selectOption('normal');
});

test('docs — time picker contract', async ({ page }) => {
  await gotoDoc(page, 'time-picker');
  const picker = page.locator('#tp-basic [data-time-picker]');
  const input = picker.locator('input');
  await input.focus();
  await input.pressSequentially('9:3');
  /* scoped to this picker: the page now shows several */
  await expect(picker.locator('.dropdown-item')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue('9:30 AM');
});

test('docs — calendar contract', async ({ page }) => {
  await gotoDoc(page, 'calendar');
  const cal = page.locator('#doc-calendar');
  await expect(cal.locator('.calendar-label')).toHaveText('September 2026');
  /* events render as chips; >3 shows a more note */
  const busy = cal.locator('[data-date="09/14/2026"]');
  await expect(busy.locator('.calendar-event')).toHaveCount(3);
  await expect(busy.locator('.calendar-more')).toHaveText('+1 more');
  /* named from its own content, so the name holds the visible text (WCAG 2.5.3)
     and still speaks the event the cell does not draw */
  await expect(busy).not.toHaveAttribute('aria-label', /.*/);
  await expect(busy).toHaveAccessibleName(/^September 14\s*, 2026, 4 events: .+\+1 more\s*: .+/);
  /* month navigation */
  await cal.locator('[aria-label="Next month"]').click();
  await expect(cal.locator('.calendar-label')).toHaveText('October 2026');
  /* day activation fires webzicon:calendar-select */
  await cal.locator('[aria-label="Previous month"]').click();
  await page.evaluate(() => {
    window.__day = new Promise((resolve) => {
      document.getElementById('doc-calendar').addEventListener('webzicon:calendar-select',
        (e) => resolve(e.detail.events.length), { once: true });
    });
  });
  await busy.click();
  expect(await page.evaluate(() => window.__day)).toBe(4);
});

test('docs — shortcuts overlay contract', async ({ page }) => {
  await gotoDoc(page, 'shortcuts');
  await page.keyboard.press('?');
  const dialog = page.locator('.modal:visible');
  await expect(dialog.locator('.modal-title')).toHaveText('Keyboard shortcuts');
  await expect(dialog.locator('.shortcuts-row')).toHaveCount(9);
  await expect(dialog.locator('.shortcuts-group-title')).toHaveText(['Navigation', 'Orders', 'Help']);
  await expect(dialog.locator('.kbd-seq').first()).toHaveText(/G\s*O/);
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const results = await new AxeBuilder({ page }).include('.modal:has(.shortcuts-list)').analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal:visible')).toHaveCount(0);
});

test('offline banner reacts to connectivity', async ({ page, context }) => {
  await page.goto('/showcase.html');
  await page.evaluate(() => window.WebziconUI.offlineBanner.init({ message: 'You are offline.' }));
  const banner = page.locator('[data-offline-banner]');
  await expect(banner).toHaveClass(/hidden/);
  await context.setOffline(true);
  await expect(banner).not.toHaveClass(/hidden/);
  await expect(banner).toHaveAttribute('role', 'status');
  await context.setOffline(false);
  await expect(banner).toHaveClass(/hidden/);
});

test('density compact tightens table padding', async ({ page }) => {
  await gotoDoc(page, 'density');
  const comfy = page.locator('.table-container:not([data-density]) td').first();
  const compact = page.locator('[data-density="compact"] td').first();
  const pads = await Promise.all([
    comfy.evaluate((el) => parseFloat(getComputedStyle(el).paddingTop)),
    compact.evaluate((el) => parseFloat(getComputedStyle(el).paddingTop)),
  ]);
  expect(pads[1]).toBeLessThan(pads[0]);
});

test('docs — app shell grid contract', async ({ page }) => {
  await gotoDoc(page, 'app-shell');
  const header = page.locator('#demo-shell .shell-header');
  const left = page.locator('#demo-shell .shell-left');
  /* default: header full width, drawer captive */
  await expect(header).toHaveCSS('grid-column-start', '1');
  await expect(left).toHaveCSS('grid-row-start', '2');
  /* left past header: drawer claims the corner, header insets */
  await page.locator('#demo-sh-ltop').check();
  await expect(header).toHaveCSS('grid-column-start', '2');
  await expect(left).toHaveCSS('grid-row-start', '1');
  /* left past footer (layout 14 family): footer insets */
  await page.locator('#demo-sh-ltop').uncheck();
  await page.locator('#demo-sh-lbottom').check();
  await expect(page.locator('#demo-shell .shell-footer')).toHaveCSS('grid-column-start', '2');
  await expect(left).toHaveCSS('grid-row-end', '4');
  /* the right drawer's flags work the same way */
  await page.locator('#demo-sh-rtop').check();
  await expect(page.locator('#demo-shell')).toHaveAttribute('data-expand-right', 'top');
  await expect(page.locator('#demo-shell .shell-right')).toHaveCSS('grid-row-start', '1');
  /* removing a region collapses its track */
  await page.locator('#demo-sh-right').uncheck();
  await expect(page.locator('#demo-shell .shell-right')).toBeHidden();
});

test('docs — the fourteen layouts are drawn by real shells, and .app-shell-collapse trades the drawer for a menu on a phone', async ({ page }) => {
  await gotoDoc(page, 'app-shell');
  const figures = page.locator('.doc-shell-figure');
  await expect(figures).toHaveCount(14);
  /* layout 9: the left drawer takes the top corner, so it starts on row 1 */
  await expect(figures.nth(8).locator('.shell-left')).toHaveCSS('grid-row-start', '1');
  /* the diagrams are drawings: hidden from screen readers, described by their captions */
  await expect(figures.first().locator('.doc-shell-mini')).toHaveAttribute('aria-hidden', 'true');
  const admin = page.locator('#shell-admin .app-shell-collapse');
  const menu = admin.locator('.shell-menu-button');
  await expect(admin.locator('.shell-left')).toBeVisible();
  await expect(menu).toBeHidden();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(admin.locator('.shell-left')).toBeHidden();
  await expect(admin.locator('.shell-splitter')).toBeHidden();
  await expect(menu).toBeVisible();
  await menu.click();
  await expect(page.locator('#doc-shell-menu').getByRole('link', { name: 'Customers' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
});

test('docs — app shell splitter contract', async ({ page }) => {
  await gotoDoc(page, 'app-shell');
  /* scoped to the demo: the docs' own sidebar is a resizable drawer too */
  const splitter = page.locator('#demo-shell .shell-splitter');
  await expect(splitter).toHaveAttribute('role', 'separator');
  await expect(splitter).toHaveAttribute('aria-orientation', 'vertical');
  await expect(splitter).toHaveAttribute('aria-valuemin', '120');
  await expect(splitter).toHaveAttribute('aria-valuemax', '360');
  const start = parseInt(await splitter.getAttribute('aria-valuenow'), 10);
  /* keyboard: arrows resize, Home hits min, Enter resets */
  await splitter.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  expect(parseInt(await splitter.getAttribute('aria-valuenow'), 10)).toBe(start + 32);
  await page.keyboard.press('Home');
  expect(parseInt(await splitter.getAttribute('aria-valuenow'), 10)).toBe(120);
  await page.keyboard.press('Enter');
  expect(parseInt(await splitter.getAttribute('aria-valuenow'), 10)).toBe(start);
  /* drag path (dispatched pointer events — same handlers as real drags) */
  const dragged = await page.evaluate(() => {
    const sp = document.querySelector('#demo-shell .shell-splitter');
    const r = sp.getBoundingClientRect();
    const opts = { bubbles: true, pointerId: 1, clientX: r.x + 4, clientY: r.y + 50 };
    sp.dispatchEvent(new PointerEvent('pointerdown', opts));
    sp.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: r.x + 64 }));
    sp.dispatchEvent(new PointerEvent('pointerup', opts));
    return {
      valuenow: parseInt(sp.getAttribute('aria-valuenow'), 10),
      width: Math.round(document.querySelector('#demo-shell .shell-left').getBoundingClientRect().width),
    };
  });
  expect(dragged.valuenow).toBe(start + 60);
  expect(dragged.width).toBe(dragged.valuenow);
});

test('docs — property grid structure and editing contract', async ({ page }) => {
  await gotoDoc(page, 'property-grid');
  const pg = page.locator('#doc-pg');
  /* structure: grid roles, rowheaders labeling controls */
  /* a table, not an ARIA grid: every editor is in the Tab order */
  await expect(pg.locator('[role="table"]')).toHaveCount(1);
  await expect(pg.locator('[role="grid"], [role="gridcell"]')).toHaveCount(0);
  const captionRow = pg.locator('.pg-row[data-pg-key="store"]');
  await expect(captionRow.locator('[role="rowheader"]')).toHaveText('Store name');
  const captionInput = captionRow.locator('input');
  await expect(captionInput).toHaveValue('Order Desk Supply');
  /* editing fires webzicon:property-change and bolds the name */
  await page.evaluate(() => {
    window.__pgChange = new Promise((resolve) => {
      document.getElementById('doc-pg').addEventListener('webzicon:property-change',
        (e) => resolve(e.detail), { once: true });
    });
  });
  await captionInput.fill('Renamed');
  await captionInput.press('Tab');
  const change = await page.evaluate(() => window.__pgChange);
  expect(change.key).toBe('store');
  expect(change.value).toBe('Renamed');
  expect(change.object).toBe('store');
  await expect(captionRow.locator('.pg-name')).toHaveClass(/pg-modified/);
  /* description bar follows focus */
  await captionInput.focus();
  await expect(pg.locator('.pg-description strong')).toHaveText('Store name');
  await expect(captionRow).toHaveClass(/is-selected/);
  /* clicking the name column selects that row (and only it) */
  const colorRow = pg.locator('.pg-row[data-pg-key="accent"]');
  await colorRow.locator('.pg-name').click();
  await expect(colorRow).toHaveClass(/is-selected/);
  await expect(captionRow).not.toHaveClass(/is-selected/);
  await expect(pg.locator('.pg-description strong')).toHaveText('Accent color');
  /* boolean + set editors present */
  await pg.locator('.pg-row[data-pg-key="autoAssign"] input[type="checkbox"]').uncheck();
  await expect(pg.locator('.pg-row[data-pg-key="regions"] .multi-select-trigger .placeholder'))
    .toHaveText('3 selected');
});

test('docs — property grid search, tabs, groups, divider contract', async ({ page }) => {
  await gotoDoc(page, 'property-grid');
  const pg = page.locator('#doc-pg');
  /* search filters rows and hides empty groups */
  await pg.locator('input[aria-label="Search properties"]').fill('cutoff');
  await expect(pg.locator('.pg-row:visible')).toHaveCount(1);
  await expect(pg.locator('.pg-group:visible')).toHaveCount(1);
  /* the clear (x) resets the search and restores the rows */
  const clear = pg.locator('.pg-search-clear');
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(pg.locator('input[aria-label="Search properties"]')).toHaveValue('');
  await expect(clear).toBeHidden();
  await expect(pg.locator('.pg-row:visible')).toHaveCount(9);
  await expect(pg.locator('input[aria-label="Search properties"]')).toBeFocused();
  /* group collapse */
  const group = pg.locator('.pg-group[data-pg-group="Orders"]');
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(pg.locator('.pg-row[data-pg-key="rushFee"]')).toBeHidden();
  await group.click();
  /* reopening plays the rows' entry */
  await expect(pg.locator('.pg-row[data-pg-key="rushFee"]')).toHaveClass(/pg-entering/);
  await expect(pg.locator('.pg-row[data-pg-key="rushFee"]')).toBeVisible();
  /* tabs switch property sets */
  await pg.locator('[data-pg-tab="notify"]').click();
  await expect(pg.locator('.pg-row[data-pg-key="newOrder"]')).toBeVisible();
  await expect(pg.locator('.pg-row[data-pg-key="store"]')).toHaveCount(0);
  await pg.locator('[data-pg-tab="props"]').click();
  /* keyboard: Ctrl+ArrowDown moves rows */
  const first = pg.locator('.pg-row').first().locator('input');
  await first.focus();
  await page.keyboard.press('Control+ArrowDown');
  const focusedKey = await page.evaluate(() =>
    document.activeElement.closest('.pg-row').getAttribute('data-pg-key'));
  expect(focusedKey).toBe('accent');
  /* divider: separator semantics + keyboard resize */
  const divider = pg.locator('.pg-divider');
  await expect(divider).toHaveAttribute('role', 'separator');
  const w0 = parseInt(await divider.getAttribute('aria-valuenow'), 10);
  await divider.focus();
  await page.keyboard.press('ArrowRight');
  expect(parseInt(await divider.getAttribute('aria-valuenow'), 10)).toBe(w0 + 16);
  await page.keyboard.press('Enter');
  /* Enter goes back to the start: 11rem, or under half a narrow grid */
  const start = await page.evaluate(() => Math.round(Math.min(176, document.querySelector('#doc-pg .pg-rows').clientWidth * 0.45)));
  expect(parseInt(await divider.getAttribute('aria-valuenow'), 10)).toBe(start);
  /* the divider max is live: End stops where the value column keeps its
     reserve, and shrinking the grid re-clamps — never a horizontal
     scrollbar */
  await page.keyboard.press('End');
  const fits = () => page.evaluate(() => {
    const rows = document.querySelector('#doc-pg .pg-rows');
    const now = parseInt(document.querySelector('.pg-divider').getAttribute('aria-valuenow'), 10);
    return { now, limit: rows.clientWidth - 128, hScroll: rows.scrollWidth > rows.clientWidth };
  });
  let s = await fits();
  expect(s.now).toBe(s.limit);
  expect(s.hScroll).toBe(false);
  await page.locator('#doc-pg').evaluate((el) => { el.style.width = '20rem'; });
  await expect.poll(async () => (await fits()).now, { timeout: 3000 })
    .toBeLessThanOrEqual((await fits()).limit);
  s = await fits();
  expect(s.hScroll).toBe(false);
});

test('docs — property grid numbers keep to their range, and a changed value can be reset', async ({ page }) => {
  await gotoDoc(page, 'property-grid');
  const pg = page.locator('#doc-pg');
  const fee = page.getByRole('spinbutton', { name: 'Rush fee' });
  /* min, max and step reach the field, and the unit describes it */
  expect(await fee.evaluate((i) => [i.min, i.max, i.step])).toEqual(['0', '50', '0.5']);
  await expect(fee).toHaveAccessibleDescription('USD');
  /* out of range: refused, marked, explained, and the slip keeps its fee */
  await fee.fill('80');
  await fee.press('Enter');
  await expect(fee).toHaveAttribute('aria-invalid', 'true');
  await expect(pg.locator('.pg-description')).toHaveText('Rush fee must be from 0 USD to 50 USD.');
  await expect(page.locator('[data-slip="rush"]')).toHaveText('$12.50');
  await fee.fill('');
  await fee.press('Enter');
  await expect(pg.locator('.pg-description')).toHaveText('Rush fee needs a number.');
  await fee.fill('15');
  await fee.press('Enter');
  await expect(fee).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('[data-slip="rush"]')).toHaveText('$15.00');
  /* changed: semibold name with a dot, and a Reset named for the property */
  const row = pg.locator('.pg-row[data-pg-key="rushFee"]');
  await expect(row).toHaveClass(/is-changed/);
  const dot = await row.locator('.pg-name').evaluate((n) => getComputedStyle(n, '::after').content);
  expect(dot).not.toBe('none');
  /* Tab from the editor reaches Reset, which puts the default back */
  await fee.focus();
  await page.keyboard.press('Tab');
  const reset = page.getByRole('button', { name: 'Reset Rush fee' });
  await expect(reset).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(fee).toHaveValue('12.5');
  await expect(fee).toBeFocused();
  await expect(row).not.toHaveClass(/is-changed/);
  await expect(page.locator('[data-slip="rush"]')).toHaveText('$12.50');
  const name = page.getByRole('textbox', { name: 'Store name' });
  await name.fill('Bishop Supply');
  await name.press('Tab');
  /* an edit survives a trip to another tab and back */
  await pg.locator('[data-pg-tab="notify"]').click();
  await pg.locator('[data-pg-tab="props"]').click();
  await expect(page.getByRole('textbox', { name: 'Store name' })).toHaveValue('Bishop Supply');
});

test('docs — property grid selects are themed, objects bring their own tabs, and the description bar is never blank', async ({ page }) => {
  await gotoDoc(page, 'property-grid');
  const pg = page.locator('#doc-pg');
  await expect(pg.locator('.pg-description')).toHaveText('Select a property to see what it does.');
  const selects = pg.locator('select');
  for (const sel of await selects.all()) {
    await expect(sel).toHaveClass(/form-select/);
    await expect(sel).not.toHaveClass(/form-select-native/);
  }
  await expect(pg.locator('.pg-tabs .pill-btn')).toHaveText(['Properties', 'Notifications']);
  await pg.locator('.pg-toolbar select').selectOption('slip');
  await expect(pg.locator('.pg-tabs')).toHaveCount(0);
  await expect(pg.locator('.pg-row .pg-name').first()).toHaveText('Paper size');
  await page.getByRole('checkbox', { name: 'Show prices' }).uncheck();
  await expect(page.locator('#doc-pg-slip th[data-slip-price]')).toBeHidden();
  await pg.locator('.pg-toolbar select').selectOption('store');
  await expect(pg.locator('.pg-tabs .pill-btn')).toHaveText(['Properties', 'Notifications']);
  /* the search's clear button is a drawn icon, not a character */
  await pg.locator('input[aria-label="Search properties"]').fill('fee');
  const clear = pg.locator('.pg-search-clear');
  await expect(clear).toHaveText('');
  expect(await clear.evaluate((b) => getComputedStyle(b, '::before').maskImage)).toContain('data:image/svg+xml');
});

test('docs — every property grid value is reachable from the keyboard', async ({ page }) => {
  await gotoDoc(page, 'property-grid');
  const pg = page.locator('#doc-pg');
  /* Tab walks the values in order, like a form */
  const keys = await pg.locator('.pg-row').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-pg-key')));
  await page.getByRole('textbox', { name: 'Store name' }).focus();
  const visited = [];
  for (let i = 0; i < keys.length + 3; i++) {
    const key = await page.evaluate(() => document.activeElement.closest('.pg-row')?.getAttribute('data-pg-key') || null);
    if (key && visited[visited.length - 1] !== key) visited.push(key);
    await page.keyboard.press('Tab');
  }
  expect(visited).toEqual(keys);
  /* Ctrl+Down moves on from a time list and a set, which keep plain arrows */
  await page.getByRole('combobox', { name: 'Daily cutoff' }).focus();
  await page.keyboard.press('Control+ArrowDown');
  expect(await page.evaluate(() => document.activeElement.closest('.pg-row').getAttribute('data-pg-key'))).toBe('regions');
  await page.keyboard.press('Control+ArrowDown');
  expect(await page.evaluate(() => document.activeElement.closest('.pg-row').getAttribute('data-pg-key'))).toBe('autoAssign');
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => document.activeElement.closest('.pg-row').getAttribute('data-pg-key'))).toBe('fiscal');
  /* a number keeps its arrows for stepping */
  const fee = page.getByRole('spinbutton', { name: 'Rush fee' });
  await fee.focus();
  await page.keyboard.press('ArrowUp');
  await expect(fee).toBeFocused();
  await expect(fee).toHaveValue('13');
  /* searching never leaves the values without a way in */
  await pg.locator('input[aria-label="Search properties"]').fill('fiscal');
  let reached = null;
  /* past the clear button, the tabs and the group header */
  for (let i = 0; i < 6 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => document.activeElement.closest('.pg-row')?.getAttribute('data-pg-key') || null);
  }
  expect(reached).toBe('fiscal');
});

test('disabled checkboxes do not offer a click, and matrix cells do only with data-matrix', async ({ page }) => {
  await gotoDoc(page, 'permission-matrix');
  const cursors = await page.evaluate(() => ({
    disabled: getComputedStyle(document.querySelector('#doc-pm-matrix input:disabled')).cursor,
    plainCell: getComputedStyle(document.querySelector('#pm-basic td')).cursor,
    scriptCell: getComputedStyle(document.querySelector('#doc-pm-matrix tbody td')).cursor,
  }));
  expect(cursors).toEqual({ disabled: 'not-allowed', plainCell: 'auto', scriptCell: 'pointer' });
});

test('docs — property grid lines, direction and phone width', async ({ page }) => {
  await gotoDoc(page, 'property-grid');
  const pg = page.locator('#doc-pg');
  /* the column line is drawn by each row's name, never across a group header */
  const lines = await pg.evaluate((host) => ({
    name: getComputedStyle(host.querySelector('.pg-name')).borderInlineEndWidth,
    divider: getComputedStyle(host.querySelector('.pg-divider'), '::before').content,
  }));
  expect(lines).toEqual({ name: '1px', divider: 'none' });
  /* right to left: the divider sits on the right of the name column, and
     the arrow that points into the name column widens it */
  await pg.evaluate((host) => { host.dir = 'rtl'; });
  const divider = pg.locator('.pg-divider');
  const placed = await pg.evaluate((host) => {
    const name = host.querySelector('.pg-name').getBoundingClientRect();
    const d = host.querySelector('.pg-divider').getBoundingClientRect();
    return Math.abs(d.left + d.width / 2 - name.left) <= 4;
  });
  expect(placed).toBe(true);
  const w0 = parseInt(await divider.getAttribute('aria-valuenow'), 10);
  await divider.focus();
  await page.keyboard.press('ArrowLeft');
  expect(parseInt(await divider.getAttribute('aria-valuenow'), 10)).toBe(w0 + 16);
  /* a phone: the name column takes under half the grid, and long names wrap */
  await page.setViewportSize({ width: 375, height: 800 });
  await page.evaluate(() => localStorage.removeItem('webzicon-ui-resize-docs-store-settings'));
  await gotoDoc(page, 'property-grid');
  const share = await page.locator('#doc-pg').evaluate((host) => {
    const rows = host.querySelector('.pg-rows').clientWidth;
    const now = parseInt(host.querySelector('.pg-divider').getAttribute('aria-valuenow'), 10);
    const name = host.querySelector('.pg-row[data-pg-key="prefix"] .pg-name');
    return { share: now / rows, wraps: name.scrollWidth <= name.clientWidth + 1 };
  });
  expect(share.share).toBeLessThanOrEqual(0.46);
  expect(share.wraps).toBe(true);
});

test('showcase — file drop contract', async ({ page }) => {
  await page.goto('/showcase.html');
  const zone = page.locator('#demo-file-drop');
  const input = zone.locator('input[type="file"]');
  /* the native input is the focusable, labeled control */
  await expect(input).toHaveAttribute('aria-labelledby', /wz-filedrop/);
  await input.focus();
  await expect(input).toBeFocused();
  /* dropping files fires webzicon:files-change */
  const fileName = await zone.evaluate((z) => new Promise((resolve) => {
    z.addEventListener('webzicon:files-change', (e) => resolve(e.detail.files[0].name));
    const dt = new DataTransfer();
    dt.items.add(new File(['hello'], 'contract.pdf', { type: 'application/pdf' }));
    z.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }));
    setTimeout(() => resolve(null), 500);
  }));
  expect(fileName).toBe('contract.pdf');
  /* the demo renders a row for the dropped file */
  await expect(page.locator('#demo-file-list .file-item-name')).toHaveText('contract.pdf');
});

test('docs — code block syntax highlighting contract', async ({ page }) => {
  await gotoDoc(page, 'code-block');
  /* built-in languages tokenize */
  expect(await page.locator('[data-code-block="json"] pre span.hl-attr').count()).toBeGreaterThan(0);
  expect(await page.locator('[data-code-block="csharp"] pre span.hl-keyword').count()).toBeGreaterThan(0);
  await expect(page.locator('[data-code-block="powershell"] .hl-variable').first()).toBeVisible();
  /* auto-init applies the scroll-region accessibility attributes */
  const json = page.locator('[data-code-block="json"] pre');
  await expect(json).toHaveAttribute('role', 'region');
  await expect(json).toHaveAttribute('tabindex', '0');
  /* framed variant builds a header with label + copy button */
  await expect(page.locator('[data-code-block="json"] .code-block-label')).toHaveText('GET /api/orders/1284');
  await expect(page.locator('[data-code-block="json"] [data-copy-target]')).toBeVisible();
  /* SQL keywords color case-insensitively */
  expect(await page.locator('[data-code-label="late_orders.sql"] .hl-keyword').count()).toBeGreaterThan(3);
  /* the page's custom "ini" language registered and highlighted */
  await expect(page.locator('#demo-ini .hl-tag').first()).toHaveText('[packing]');
  /* highlighting preserves the raw text exactly (copy stays clean) */
  expect(await json.textContent()).toContain('"customer": "Rosa Delgado"');
  /* API surface */
  const langs = await page.evaluate(() => window.WebziconUI.codeBlock.languages());
  expect(langs).toEqual(expect.arrayContaining(['html', 'js', 'css', 'json', 'csharp', 'python', 'powershell', 'bash', 'sql', 'diff', 'ini']));
});

test('docs — example copy buttons use the library copy component', async ({ page }) => {
  await gotoDoc(page, 'buttons');
  /* every docs Copy button is wired to its <pre> via data-copy-target */
  const buttons = page.locator('.copy-btn');
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const target = await buttons.nth(i).getAttribute('data-copy-target');
    expect(target).toMatch(/^#doc-code-/);
    expect(await page.locator(target).count()).toBe(1);
  }
  /* clicking swaps the clipboard icon for a green check and announces via
     the shared live region. The clipboard is stubbed so the write resolves
     in every engine: Firefox and WebKit have no clipboard permission to
     grant. The button lives in the code view, so open that first. */
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
  });
  const example = page.locator('.doc-example').filter({ has: page.locator('.doc-example-view') }).first();
  await example.locator('.doc-example-view .tab-btn', { hasText: 'HTML' }).click();
  const copy = example.locator('.doc-copy');
  await expect(copy).toHaveAccessibleName('Copy code');
  await copy.click();
  await expect(copy).toHaveClass(/is-copied/);
  await expect.poll(() => copy.locator('.copy-check').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  /* the shared live region, not the search palette's own status */
  await expect(page.locator('[role="status"].sr-only').filter({ hasText: 'Copied to clipboard' })).toHaveCount(1);
  /* the check gives way to the clipboard when focus moves on */
  await page.locator('.doc-section-title').first().click();
  await expect(copy).not.toHaveClass(/is-copied/);
  /* and on its own after two seconds */
  await copy.click();
  await expect(copy).toHaveClass(/is-copied/);
  await expect(copy).not.toHaveClass(/is-copied/, { timeout: 3500 });
});

test('docs — sidebar nav views, persistence, and scroll memory', async ({ page }) => {
  await gotoDoc(page, 'buttons');
  const nav = page.locator('.doc-sidebar-nav');
  /* grouped is the default: sections visible, flat view hidden */
  await expect(nav.locator('.doc-nav-view[data-view="grouped"]')).toBeVisible();
  await expect(nav.locator('.doc-nav-view[data-view="flat"]')).toBeHidden();
  /* grouped view lists each group alphabetically (Actions: Action Menu,
     Bulk Action Bar, Button Group, …) */
  const titlesOf = (loc) => loc.evaluateAll((links) => links.map((a) => a.getAttribute('data-title')));
  const groupedTitles = await titlesOf(nav.locator('.doc-nav-view[data-view="grouped"] .doc-nav-section')
    .filter({ hasText: 'Actions' }).first().locator('.doc-nav-link'));
  expect(groupedTitles.slice(0, 3)).toEqual(['Action Menu', 'Bulk Action Bar', 'Button Group']);
  expect(groupedTitles).toEqual([...groupedTitles].sort((a, b) => a.localeCompare(b)));
  /* switch to A–Z: one merged, sorted list */
  await page.locator('.doc-sidebar [data-nav-view="flat"]').click();
  await expect(nav.locator('.doc-nav-view[data-view="flat"]')).toBeVisible();
  await expect(nav.locator('.doc-nav-view[data-view="grouped"]')).toBeHidden();
  const flatTitles = await titlesOf(nav.locator('.doc-nav-view[data-view="flat"] .doc-nav-section')
    .filter({ hasText: 'All Components' }).locator('.doc-nav-link'));
  expect(flatTitles).toEqual([...flatTitles].sort((a, b) => a.localeCompare(b)));
  expect(flatTitles.length).toBeGreaterThan(60);
  /* the choice and the list position survive navigating to another page */
  await nav.locator('.doc-nav-view[data-view="flat"] .doc-nav-link', { hasText: 'Badges' }).click();
  await expect(page).toHaveURL(/\?page=badges/);
  await expect(page.locator('.doc-nav-view[data-view="flat"]')).toBeVisible();
  await expect(page.locator('[data-nav-view="flat"]')).toHaveAttribute('aria-pressed', 'true');
  const scrolled = await page.locator('.doc-sidebar-nav').evaluate((n) => {
    n.scrollTop = 400;
    return new Promise((resolve) => requestAnimationFrame(() => resolve(n.scrollTop)));
  });
  expect(scrolled).toBeGreaterThan(0);
  await page.locator('.doc-nav-view[data-view="flat"] .doc-nav-link', { hasText: 'Cards' }).click();
  await expect(page).toHaveURL(/\?page=cards/);
  const restored = await page.locator('.doc-sidebar-nav').evaluate((n) => n.scrollTop);
  expect(restored).toBeGreaterThan(0);
});

test('docs — SPA navigation swaps workspace content without reloading', async ({ page }) => {
  await gotoDoc(page, 'buttons');
  /* this flag survives only if no full navigation happens */
  await page.evaluate(() => { window.__spaAlive = true; });
  await page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link', { hasText: 'Badges' }).first().click();
  await expect(page).toHaveURL(/\?page=badges/);
  await expect(page.locator('.doc-content .doc-section-title').first()).toContainText('Badge');
  await expect(page.locator('.doc-breadcrumb .current')).toHaveText('Badges');
  expect(await page.evaluate(() => window.__spaAlive)).toBe(true);
  /* fragment demo scripts re-run after a swap: the property grid builds */
  await page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link', { hasText: 'Property Grid' }).first().click();
  await expect(page.locator('#doc-pg .pg-row').first()).toBeVisible();
  expect(await page.evaluate(() => window.__spaAlive)).toBe(true);
  /* nav active state follows the swap */
  await expect(page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link[aria-current="page"]')).toHaveAttribute('data-title', 'Property Grid');
  /* back button restores the previous page through popstate */
  await page.goBack();
  await expect(page.locator('.doc-breadcrumb .current')).toHaveText('Badges');
  expect(await page.evaluate(() => window.__spaAlive)).toBe(true);
  /* the workspace (not the window) is the scroll container */
  const scrolls = await page.evaluate(() => {
    const ws = document.querySelector('.shell-workspace');
    ws.scrollTop = 200;
    return ws.scrollTop;
  });
  expect(scrolls).toBeGreaterThan(0);
});

test('docs — bare index.html restores the last-read page, defaulting to Introduction', async ({ page }) => {
  /* fresh context, no stored page: Introduction loads */
  await page.goto('/docs/index.html');
  await page.locator('body[data-page="index"]').waitFor();
  await expect(page.locator('.doc-breadcrumb .current')).toHaveText('Introduction');
  await expect(page).toHaveURL(/\?page=index/);
  /* read another page, then reopen the bare URL: it comes back */
  await gotoDoc(page, 'badges');
  await page.goto('/docs/index.html');
  await page.locator('body[data-page="badges"]').waitFor();
  await expect(page.locator('.doc-breadcrumb .current')).toHaveText('Badges');
});

test('docs — segmented button group contract', async ({ page }) => {
  await gotoDoc(page, 'button-group');
  /* the page shows more than one segmented group; this is the first */
  const seg = page.locator('#bg-segmented .btn-group[data-segmented]');
  const comfortable = seg.locator('.btn', { hasText: 'Comfortable' });
  const compact = seg.locator('.btn', { hasText: 'Compact' });
  /* initial state from markup */
  await expect(comfortable).toHaveAttribute('aria-pressed', 'true');
  await expect(compact).toHaveAttribute('aria-pressed', 'false');
  /* clicking moves the single active state and fires the change event */
  const eventValue = page.evaluate(() => new Promise((resolve) => {
    document.addEventListener('webzicon:segment-change', (e) => resolve(e.detail.value), { once: true });
  }));
  await compact.click();
  /* a value attribute wins over the button text, which is what lets the
     label be prose and the reported value be stable */
  expect(await eventValue).toBe('compact');
  await expect(compact).toHaveAttribute('aria-pressed', 'true');
  await expect(comfortable).toHaveAttribute('aria-pressed', 'false');
  /* the script writes ARIA only, never a bare .active class */
  await expect(compact).not.toHaveClass(/\bactive\b/);
  /* the plain (non-segmented) group is not hijacked */
  const csv = page.locator('#bg-actions .btn-group:not([data-segmented]) .btn').first();
  await csv.click();
  await expect(csv).not.toHaveAttribute('aria-pressed');
});

test('docs — right-hand TOC runs on the library In-Page Nav component', async ({ page }) => {
  await gotoDoc(page, 'accordion');
  const toc = page.locator('.doc-toc .toc-nav');
  /* built by WebziconUI.toc from the page's section headings */
  await expect(toc.locator('.toc-title')).toHaveText('On this page');
  await expect(toc.locator('.toc-link').first()).toHaveText('Accordion');
  expect(await toc.locator('.toc-link').count()).toBeGreaterThan(4);
  await expect(toc.locator('.toc-indicator')).toHaveAttribute('d', /M 8/);
  await expect(toc.locator('.toc-progress')).toHaveText(/%$/);
  /* tracking runs on the workspace scroll container */
  await page.locator('.shell-workspace').evaluate((ws) => { ws.scrollTop = ws.scrollHeight; });
  await expect(toc.locator('.toc-link').last()).toHaveAttribute('aria-current', 'location', { timeout: 3000 });
  /* the page-title heading must not stay active at the bottom: its
     generated id must not collide with the section wrapper's id */
  await expect(toc.locator('.toc-link').first()).not.toHaveAttribute('aria-current', 'location');
  expect(await page.evaluate(() => document.querySelectorAll('[id="accordion"]').length)).toBe(1);
  expect(await page.evaluate(() => document.getElementById('accordion').tagName)).toBe('SECTION');
  /* SPA swap rebuilds the TOC for the new page (old instance destroyed) */
  await page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link', { hasText: 'Action Menu' }).first().click();
  await expect(page.locator('body[data-page="menu"]')).toBeAttached();
  await expect(page.locator('.doc-toc .toc-nav .toc-link').first()).toHaveText('Action Menu');
  expect(await page.locator('.doc-toc').count()).toBe(1);
});

test('standalone — In-Page Nav dist build works without the library', async ({ page }) => {
  /* reduced motion collapses the link color transition so computed colors
     are final, not mid-fade */
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/tests/fixtures/standalone-toc.html');
  /* no library on the page; the dist build exposes its own global */
  expect(await page.evaluate(() => typeof window.WebziconUI)).toBe('undefined');
  expect(await page.evaluate(() => typeof window.WebziconToc.init)).toBe('function');
  const nav = page.locator('nav[data-toc]');
  await expect(nav.locator('.toc-link')).toHaveCount(5);
  await expect(nav.locator('.toc-list-nested .toc-link')).toHaveText('Requirements');
  await expect(nav.locator('.toc-indicator')).toHaveAttribute('d', /M 8/);
  await expect(nav.locator('.toc-link').first()).toHaveAttribute('aria-current', 'location');
  /* inlined token defaults resolve to real values with no library stylesheet
     (measured on the indicator's stroke — no transition, so no mid-fade
     reads; headless Chromium leaves transitions pending on static pages) */
  const stroke = (el) => getComputedStyle(el).stroke;
  expect(await nav.locator('.toc-indicator').evaluate(stroke)).toBe('rgb(37, 99, 235)');
  /* window scrolling — the fallback path (the docs cover nested containers) */
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(nav.locator('.toc-link').last()).toHaveAttribute('aria-current', 'location', { timeout: 3000 });
  await expect(nav.locator('.toc-progress')).toHaveText('100%');
  /* the dark block engages via data-theme */
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  expect(await nav.locator('.toc-indicator').evaluate(stroke)).toBe('rgb(96, 165, 250)');
  /* the ESM build exports the same core for bundler consumers (React wrapper) */
  const esm = await page.evaluate(() => import('/dist/webzicon-toc.esm.js')
    .then((m) => ({ init: typeof m.init, extract: typeof m.extract, version: m.version })));
  expect(esm.init).toBe('function');
  expect(esm.extract).toBe('function');
  expect(esm.version).toMatch(/^\d+\.\d+\.\d+$/);
  /* navigate + progress events fire */
  const events = await page.evaluate(() => new Promise((resolve) => {
    const nav = document.querySelector('nav[data-toc]');
    const got = {};
    nav.addEventListener('webzicon:toc-navigate', (e) => { got.navigate = e.detail.id; check(); });
    nav.addEventListener('webzicon:toc-progress', (e) => { got.progress = e.detail.percent; check(); });
    function check() { if (got.navigate !== undefined && got.progress !== undefined) resolve(got); }
    nav.querySelector('.toc-link').click();
    setTimeout(() => resolve(got), 1500);
  }));
  expect(events.navigate).toBe('overview');
  expect(typeof events.progress).toBe('number');
});

test('docs — sidebar name filter and resizable drawer', async ({ page }) => {
  await gotoDoc(page, 'buttons');
  const filter = page.locator('#doc-nav-filter');
  const grouped = page.locator('.doc-nav-view[data-view="grouped"]');
  /* typing narrows the list to matching names and hides empty sections */
  await filter.fill('badge');
  await expect(grouped.locator('.doc-nav-link:not(.hidden)')).toHaveCount(1);
  await expect(grouped.locator('.doc-nav-link:not(.hidden)')).toHaveText('Badges');
  await expect(grouped.locator('.doc-nav-section:not(.hidden)')).toHaveCount(1);
  /* the filter survives a view switch (both views are filtered) */
  await page.locator('.doc-sidebar [data-nav-view="flat"]').click();
  await expect(page.locator('.doc-nav-view[data-view="flat"] .doc-nav-link:not(.hidden)')).toHaveText(['Badges']);
  /* no matches shows the status line; Escape clears */
  await filter.fill('zzzz');
  await expect(page.locator('.doc-sidebar-nav .doc-nav-empty')).toBeVisible();
  await filter.press('Escape');
  await expect(filter).toHaveValue('');
  await expect(page.locator('.doc-sidebar-nav .doc-nav-empty')).toBeHidden();
  expect(await page.locator('.doc-nav-view[data-view="flat"] .doc-nav-link:not(.hidden)').count()).toBeGreaterThan(60);
  /* the drawer is a resizable App Shell drawer (window splitter) */
  const splitter = page.locator('body.app-shell > .shell-splitter-left[role="separator"]');
  await expect(splitter).toHaveCount(1);
  /* it sits beside the drawer (in the workspace gutter), never over it */
  const geometry = await page.evaluate(() => {
    const d = document.querySelector('.doc-sidebar').getBoundingClientRect();
    const sp = document.querySelector('body.app-shell > .shell-splitter-left').getBoundingClientRect();
    return { drawerRight: Math.round(d.right), splitterLeft: Math.round(sp.left), splitterWidth: Math.round(sp.width) };
  });
  expect(geometry.splitterLeft).toBeGreaterThanOrEqual(geometry.drawerRight);
  expect(geometry.splitterWidth).toBe(8);
  await splitter.focus();
  const w0 = parseInt(await splitter.getAttribute('aria-valuenow'), 10);
  await page.keyboard.press('ArrowRight');
  expect(parseInt(await splitter.getAttribute('aria-valuenow'), 10)).toBeGreaterThan(w0);
  /* no sidebar footer theme control; the header carries the theme switch
     (tests/docs-shell.spec.mjs covers it) */
  await expect(page.locator('.doc-sidebar-footer')).toHaveCount(0);
  await expect(page.locator('.doc-header [data-theme-switch]')).toHaveCount(1);
});

test('docs — splitter contract (handle, keyboard, drag, collapse, nesting, disabled, persistence)', async ({ page, browserName }) => {
  await gotoDoc(page, 'splitter');
  const h = page.locator('#doc-split-h');
  const handle = h.locator('> .splitter-gutter > .splitter-handle');
  const paneA = h.locator('.splitter-pane').first();
  /* APG window splitter semantics; a horizontal split has a vertical separator */
  await expect(handle).toHaveAttribute('role', 'separator');
  await expect(handle).toHaveAttribute('aria-orientation', 'vertical');
  await expect(handle).toHaveAttribute('aria-label', 'Resize the order list');
  await expect(handle).toHaveAttribute('aria-valuemin', '120');
  await expect(handle).toHaveAttribute('aria-valuenow', '200');
  expect(Math.round(await paneA.evaluate((el) => el.getBoundingClientRect().width))).toBe(200);
  /* keyboard: arrows, Home, End, Enter */
  await handle.focus();
  await page.keyboard.press('ArrowRight');
  await expect(handle).toHaveAttribute('aria-valuenow', '216');
  await page.keyboard.press('Home');
  await expect(handle).toHaveAttribute('aria-valuenow', '120');
  await page.keyboard.press('End');
  const max = parseInt(await handle.getAttribute('aria-valuemax'), 10);
  await expect(handle).toHaveAttribute('aria-valuenow', String(max));
  expect(max).toBeLessThanOrEqual(420);
  await page.keyboard.press('Enter');
  await expect(handle).toHaveAttribute('aria-valuenow', '200');
  /* drag (dispatched pointer events run the real handlers) */
  const dragged = await h.evaluate((root) => {
    const sp = root.querySelector(':scope > .splitter-gutter > .splitter-handle');
    const r = sp.getBoundingClientRect();
    const o = { bubbles: true, pointerId: 1, clientX: r.x + 4, clientY: r.y + 40 };
    sp.dispatchEvent(new PointerEvent('pointerdown', o));
    sp.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: r.x + 44 }));
    sp.dispatchEvent(new PointerEvent('pointerup', o));
    return { now: sp.getAttribute('aria-valuenow'), width: Math.round(root.querySelector('.splitter-pane').getBoundingClientRect().width) };
  });
  expect(dragged.now).toBe('240');
  expect(dragged.width).toBe(240);
  /* the limit respects the second pane's own padding/border: at End the
     row still fits its container (no spill onto neighbors) */
  const gallery = page.locator('#splitter-looks [data-splitter]').first();
  const gh = gallery.locator('> .splitter-gutter > .splitter-handle');
  await gh.focus();
  await page.keyboard.press('End');
  const fit = await gallery.evaluate((root) => {
    const panes = root.querySelectorAll(':scope > .splitter-pane');
    const c = root.getBoundingClientRect();
    return { overflow: root.scrollWidth > root.clientWidth,
      paneBInside: panes[1].getBoundingClientRect().right <= c.right + 0.5,
      paneBWidth: Math.round(panes[1].getBoundingClientRect().width) };
  });
  expect(fit.overflow).toBe(false);
  expect(fit.paneBInside).toBe(true);
  expect(fit.paneBWidth).toBeGreaterThanOrEqual(24);
  /* change event */
  const ev = await h.evaluate((root) => new Promise((resolve) => {
    root.addEventListener('webzicon:splitter-change', (e) => resolve(e.detail.size), { once: true });
    root.wzSplitter.setSize(300);
  }));
  expect(ev).toBe(300);
  /* vertical: separator drawn horizontally, arrows are up/down, percent start */
  const v = page.locator('#doc-split-v');
  const vh = v.locator('> .splitter-gutter > .splitter-handle');
  await expect(vh).toHaveAttribute('aria-orientation', 'horizontal');
  const vStart = parseInt(await vh.getAttribute('aria-valuenow'), 10);
  expect(vStart).toBeGreaterThan(80);
  await vh.focus();
  await page.keyboard.press('ArrowDown');
  await expect(vh).toHaveAttribute('aria-valuenow', String(vStart + 16));
  /* collapsible: one button per pane, offset from the grip, each toggling
     its own pane; at most one collapsed; sizes remembered */
  const c = page.locator('#doc-splitter-collapse');
  const btnA = c.locator('> .splitter-gutter > .splitter-collapse-a');
  const btnB = c.locator('> .splitter-gutter > .splitter-collapse-b');
  const cHandle = c.locator('> .splitter-gutter > .splitter-handle');
  await expect(btnA).toHaveAttribute('aria-label', 'Collapse left pane');
  await expect(btnB).toHaveAttribute('aria-label', 'Collapse right pane');
  const offsets = await c.evaluate((root) => {
    const g = root.querySelector(':scope > .splitter-gutter').getBoundingClientRect();
    const mid = g.top + g.height / 2;
    const ra = root.querySelector('.splitter-collapse-a').getBoundingClientRect();
    const rb = root.querySelector('.splitter-collapse-b').getBoundingClientRect();
    return { aAboveMid: ra.bottom <= mid, bBelowMid: rb.top >= mid };
  });
  expect(offsets).toEqual({ aAboveMid: true, bBelowMid: true });
  await btnA.click();
  await expect(btnA).toHaveAttribute('aria-expanded', 'false');
  await expect(btnA).toHaveAttribute('aria-label', 'Expand left pane');
  await expect(c.locator('.splitter-pane').first()).toHaveClass(/is-collapsed/);
  await expect(cHandle).toHaveAttribute('aria-valuenow', '0');
  /* while collapsed: divider + other button hidden, the restore button
     stays as a half-visible tab, sliding fully in on hover */
  await page.mouse.move(0, 0);
  await expect(btnB).toHaveCSS('opacity', '0');
  await expect(btnA).toHaveCSS('opacity', '1');
  await expect(c.locator('> .splitter-gutter .splitter-grip')).toHaveCSS('opacity', '0');
  const tabOffset = () => c.evaluate((root) => {
    const r = root.querySelector('.splitter-collapse-a').getBoundingClientRect();
    return Math.round(r.left - root.getBoundingClientRect().left);
  });
  await expect.poll(tabOffset).toBeLessThan(0); /* half peeks past the edge (clipped) */
  /* move the pointer onto the handle's centre directly: the restore tab
     overlaps it, so Playwright's own hover refuses the covered point, but
     the tab is part of the gutter, whose :hover is what reveals it */
  const hb = await c.locator('> .splitter-gutter > .splitter-handle').boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  /* Known Firefox issue (todo.md): with a pane collapsed, Firefox delivers
     the pointer's events to the splitter behind the handle, so the gutter
     never matches :hover and the tab stays half out; it is still visible and
     clickable, and keyboard focus reveals it fully. */
  if (browserName !== 'firefox') await expect.poll(tabOffset).toBeGreaterThanOrEqual(0); /* fully inside on hover */
  /* the other pane's button is hidden while a pane is collapsed, so
     switching sides goes through the API: collapsing B expands A first */
  await c.evaluate((root) => root.wzSplitter.collapse('b'));
  await expect(btnA).toHaveAttribute('aria-expanded', 'true');
  await expect(btnB).toHaveAttribute('aria-expanded', 'false');
  await expect(c.locator('.splitter-pane').nth(1)).toHaveClass(/is-collapsed/);
  await expect(btnA).toHaveCSS('opacity', '0');
  await c.locator('> .splitter-gutter > .splitter-handle').hover();
  await btnB.click(); /* the peeking restore tab */
  await expect(cHandle).toHaveAttribute('aria-valuenow', '220');
  /* nested: inner vertical split works inside the outer horizontal one */
  const inner = page.locator('#doc-split-inner > .splitter-gutter > .splitter-handle');
  await expect(inner).toHaveAttribute('aria-orientation', 'horizontal');
  const innerStart = parseInt(await inner.getAttribute('aria-valuenow'), 10);
  await inner.focus();
  await page.keyboard.press('ArrowUp');
  await expect(inner).toHaveAttribute('aria-valuenow', String(innerStart - 16));
  /* disabled: out of the tab order, no collapse button, keys ignored */
  const d = page.locator('#doc-split-disabled > .splitter-gutter > .splitter-handle');
  await expect(d).toHaveAttribute('aria-disabled', 'true');
  await expect(d).toHaveAttribute('tabindex', '-1');
  await expect(page.locator('#doc-split-disabled')).toHaveClass(/is-disabled/);
  /* persistence: the outer IDE split remembers its size across loads */
  const outer = page.locator('#doc-split-outer > .splitter-gutter > .splitter-handle');
  await outer.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const persisted = await outer.getAttribute('aria-valuenow');
  await gotoDoc(page, 'splitter');
  await expect(page.locator('#doc-split-outer > .splitter-gutter > .splitter-handle')).toHaveAttribute('aria-valuenow', persisted);
});

test('splitter: cards with a transparent solid bar keep a gap, so their borders never double', async ({ page }) => {
  await gotoDoc(page, 'splitter');
  const r = await page.locator('#splitter-looks [data-splitter]').first().evaluate((root) => {
    const [a, b] = root.querySelectorAll(':scope > .splitter-pane');
    const handle = root.querySelector(':scope > .splitter-gutter > .splitter-handle');
    return {
      gap: b.getBoundingClientRect().left - a.getBoundingClientRect().right,
      bar: getComputedStyle(handle).backgroundColor,
      grip: getComputedStyle(root.querySelector('.splitter-grip')).display,
    };
  });
  expect(r.gap).toBeGreaterThanOrEqual(6);
  expect(r.bar).toBe('rgba(0, 0, 0, 0)');
  expect(r.grip).toBe('block');
});

test('splitter: the panes are laid out before the script runs, and a stacking splitter waits for it', async ({ page }) => {
  await gotoDoc(page, 'splitter');
  /* read in the same task as the insert, before the auto-init observer runs */
  const r = await page.evaluate(() => {
    const make = (attrs) => {
      const el = document.createElement('div');
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      el.innerHTML = '<div class="splitter-pane">A</div><div class="splitter-pane">B</div>';
      document.querySelector('.doc-content').appendChild(el);
      const cs = getComputedStyle(el);
      return { display: cs.display, direction: cs.flexDirection, init: !!el.wzSplitter };
    };
    return {
      h: make({ 'data-splitter': 'horizontal' }),
      v: make({ 'data-splitter': 'vertical' }),
      stack: make({ class: 'splitter', 'data-splitter': 'horizontal', 'data-splitter-stack': '40rem' }),
    };
  });
  expect(r.h).toEqual({ display: 'flex', direction: 'row', init: false });
  expect(r.v).toEqual({ display: 'flex', direction: 'column', init: false });
  expect(r.stack.display).toBe('block');
});

test('splitter: the phone-width copy is stacked while the full-width copy sits side by side', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'splitter');
  await expect(page.locator('#doc-split-stack-phone')).toHaveClass(/is-stacked/);
  await expect(page.locator('#doc-split-stack')).not.toHaveClass(/is-stacked/);
  await expect(page.locator('#doc-split-stack-phone .splitter-handle')).toHaveAttribute('tabindex', '-1');
});

test('splitter: a collapse button names itself in a tooltip, even while its pane is open', async ({ page }) => {
  await gotoDoc(page, 'splitter');
  const btn = page.locator('#doc-splitter-collapse > .splitter-gutter > .splitter-collapse-a');
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await expect(btn).toHaveAttribute('data-tooltip-title', 'Collapse left pane');
  await btn.focus();
  const tip = page.locator('.tooltip');
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText('Collapse left pane');
  await page.keyboard.press('Enter');
  await expect(btn).toHaveAttribute('data-tooltip-title', 'Expand left pane');
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
});

test('splitter: one reference, scoped to the splitter, and an anatomy of one splitter', async ({ page }) => {
  await gotoDoc(page, 'splitter');
  await expect(page.locator('#splitter-api')).toHaveCount(0);
  const ref = page.locator('.doc-content table:has(td code:text-is("data-splitter"))');
  await expect(ref.locator('tr:has(code:text-is("data-min")) td.desc')).toHaveText('Goes on either pane: its smallest size in pixels.');
  await expect(ref).not.toContainText('time picker');
  await expect(page.locator('.anatomy-count')).toHaveCount(0);
  /* the classes read as one component with its part and modifiers */
  const row = (c) => page.locator(`tr:has(td code:text-is(".${c}"))`).first();
  await expect(row('splitter-pane')).toContainText('Part, inside');
  await expect(row('splitter-bar-hidden')).toContainText('Modifier, with');
});

test('docs — CSS-only vs JS classification: badges, nav pills, tier filter', async ({ page }) => {
  /* derived from webzicon-ui.js init() hooks + WebziconUI.* usage */
  await gotoDoc(page, 'badges');
  await expect(page.locator('.doc-requires .badge')).toHaveText('CSS only');
  await expect(page.locator('.doc-nav-link[href="?page=badges"] .nav-badge')).toHaveCount(0);
  /* buttons are CSS apart from the toggle variant, so they read as optional */
  await gotoDoc(page, 'buttons');
  await expect(page.locator('.doc-requires .badge')).toHaveText('JS optional');
  /* the sidebar marks it with the outlined pill, a required script with the
     filled one, and says which in words */
  await expect(page.locator('.doc-nav-link[href="?page=buttons"] .nav-badge-optional').first()).toHaveText('JS');
  await expect(page.locator('.doc-nav-link[href="?page=buttons"]').first()).toHaveAccessibleName(/JavaScript optional/);
  await expect(page.locator('.doc-nav-link[href="?page=menu"] .nav-badge').first()).toHaveText('JS');
  await expect(page.locator('.doc-nav-link[href="?page=menu"] .nav-badge-optional')).toHaveCount(0);
  await expect(page.locator('.doc-nav-link[href="?page=menu"]').first()).toHaveAccessibleName(/needs JavaScript/);
  /* the page title heading survives the badge injection (feeds the TOC) */
  await expect(page.locator('.doc-content h2.doc-section-title').first()).toHaveText('Buttons');
  await gotoDoc(page, 'menu');
  await expect(page.locator('.doc-requires .badge')).toHaveText('Requires webzicon-ui.js');
  await expect(page.locator('.doc-requires')).toContainText('data-menu');
  await gotoDoc(page, 'alerts');
  await expect(page.locator('.doc-requires .badge')).toHaveText('JS optional');
  /* the reading groups (Getting Started, Theming, Guides) carry no line and
     no pill: they say in their own text when a script is needed */
  for (const slug of ['install', 'themes', 'typography', 'react']) {
    await gotoDoc(page, slug);
    await expect(page.locator('.doc-requires'), slug).toHaveCount(0);
    await expect(page.locator(`.doc-nav-link[href="?page=${slug}"] .nav-badge`), slug).toHaveCount(0);
  }
  /* the line is about the page's component, not its demos: a toast, a copy
     button or a menu inside an example belongs to its own page */
  for (const slug of ['task-list', 'switch', 'media-frame', 'empty-states', 'top-bar', 'wizard']) {
    await gotoDoc(page, slug);
    await expect(page.locator('.doc-requires .badge'), slug).toHaveText('CSS only');
    await expect(page.locator('.doc-requires'), slug).not.toContainText('webzicon-ui.js');
    await expect(page.locator(`[id^="${slug}-js-"]`), slug).toHaveCount(0);
  }
  await gotoDoc(page, 'bulk-action-bar');
  await expect(page.locator('.doc-requires')).toContainText('data-bulk-for');
  await expect(page.locator('.doc-requires')).not.toContainText('data-menu');
  /* data-value is a read-only rating's hook, not any element's attribute */
  await gotoDoc(page, 'dropdowns');
  await expect(page.locator('.doc-requires')).not.toContainText('data-value');
  /* the tree reads data-tooltip, but the attribute is the tooltip's */
  await gotoDoc(page, 'tooltip');
  await expect(page.locator('#tooltip-js-tree')).toHaveCount(0);
  await gotoDoc(page, 'toasts');
  await expect(page.locator('.doc-requires')).toContainText('WebziconUI.toast');
  /* tier filter chips narrow the list; combined with the name filter */
  await page.locator('.doc-nav-tier [data-tier-filter="js"]').click();
  await expect(page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link[href="?page=buttons"]')).toHaveClass(/hidden/);
  await expect(page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link[href="?page=menu"]')).not.toHaveClass(/hidden/);
  /* the requirement filters list components only */
  await expect(page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link[href="?page=themes"]')).toHaveClass(/hidden/);
  await page.locator('.doc-nav-tier [data-tier-filter="css"]').click();
  await expect(page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link[href="?page=install"]')).toHaveClass(/hidden/);
  await expect(page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link[href="?page=buttons"]')).not.toHaveClass(/hidden/);
  await expect(page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link[href="?page=menu"]')).toHaveClass(/hidden/);
  await page.locator('#doc-nav-filter').fill('bad');
  await expect(page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link:not(.hidden)')).toHaveCount(1);
  await page.locator('.doc-nav-tier [data-tier-filter="all"]').click();
  await page.locator('#doc-nav-filter').fill('');
  expect(await page.locator('.doc-nav-view[data-view="grouped"] .doc-nav-link:not(.hidden)').count()).toBeGreaterThan(80);
});

/* A menu opens below its trigger only when there is room, and flips above
   otherwise. Where the first example lands depends on the platform's fonts
   (on Linux in CI it sat low enough to flip), so these tests give the
   trigger a tall viewport and put it near the top before opening. */
async function roomBelow(page, trigger) {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await trigger.evaluate((el) => el.scrollIntoView({ block: 'center' }));
}

test('docs — popups escape the example container (not clipped)', async ({ page }) => {
  await gotoDoc(page, 'menu');
  const example = page.locator('.doc-example').first();
  /* the still picture of the open menu makes the card tall enough to hold
     the live one; without it the menu runs past the card's bottom edge */
  await example.locator('.doc-menu-still').evaluate((el) => el.remove());
  await roomBelow(page, example.locator('.menu-trigger').first());
  await example.locator('.menu-trigger').first().click();
  const list = example.locator('.menu-list').first();
  await expect(list).toBeVisible();
  /* the open menu extends past the example card and must not be clipped */
  const fits = await example.evaluate((card) => {
    const menu = card.querySelector('.menu-list');
    const c = card.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    return { overflowsCard: m.bottom > c.bottom, clipped: getComputedStyle(card).overflow !== 'visible' };
  });
  expect(fits.overflowsCard).toBe(true);
  expect(fits.clipped).toBe(false);
  /* the last item is still hit-testable where it renders */
  const reachable = await example.evaluate((card) => {
    const item = [...card.querySelectorAll('[data-menu] .menu-item')].pop();
    const r = item.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return item.contains(hit) || hit === item;
  });
  expect(reachable).toBe(true);
});

test('docs — accordion variants, nesting, and always-one-open', async ({ page }) => {
  await gotoDoc(page, 'accordion');
  /* indicator variants are custom-property driven; triangle turns 90deg when open */
  const triangleOpen = page.locator('.accordion-triangle details[open] > .accordion-trigger').first();
  const tf = await triangleOpen.evaluate((el) => getComputedStyle(el, '::after').transform);
  expect(tf).not.toBe('none');
  await expect(page.locator('.accordion-borderless')).toBeVisible();
  await expect(page.locator('.accordion-underline.accordion-trim-last')).toBeVisible();
  await expect(page.locator('.accordion-trigger .accordion-icon').first()).toBeVisible();
  /* nested: the inner accordion toggles independently of the outer item */
  const inner = page.locator('.accordion-body > .accordion details').first();
  await inner.locator('summary').click();
  await expect(inner).toHaveAttribute('open', '');
  await expect(page.locator('#accordion-nested details').first()).toHaveAttribute('open', '');
  /* always one open: the open item cannot be closed; opening another swaps */
  const always = page.locator('#doc-accordion-always');
  const items = always.locator('details');
  await expect(items.nth(0)).toHaveAttribute('open', '');
  await items.nth(0).locator('summary').click();
  await expect(items.nth(0)).toHaveAttribute('open', '');
  await items.nth(1).locator('summary').click();
  await expect(items.nth(1)).toHaveAttribute('open', '');
  await expect(items.nth(0)).not.toHaveAttribute('open', '');
  expect(await always.evaluate((el) => el.querySelectorAll('details[open]').length)).toBe(1);
  /* the page is JS-optional: the badge says so */
  await expect(page.locator('.doc-requires .badge')).toHaveText('JS optional');
});

test('docs — open text sits under its title, a code box is never empty, and tables stack on a phone', async ({ page }) => {
  await gotoDoc(page, 'accordion');
  /* the trigger's padding is the only gap; below a divider rule the text gets its own */
  const top = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).paddingTop);
  expect(await top('#accordion-default .accordion-body')).toBe('0px');
  expect(await top('.accordion-divided .accordion-body')).not.toBe('0px');
  /* data-expander has no code to show, so its reference has no From script box */
  const expander = page.locator('#accordion-js-data-expander');
  await expect(expander.locator('table')).toBeVisible();
  await expect(expander.locator('.doc-example')).toHaveCount(0);
  await expect(page.locator('#accordion-js-data-select-all .doc-example')).toHaveCount(1);
  /* every modifier in the Classes table says what it does */
  const blank = await page.locator('#accordion-classes tbody td.desc').evaluateAll((tds) => tds.filter((td) => !td.textContent.trim()).length);
  expect(blank).toBe(0);
  /* on a phone a table row stacks into one block, and nothing scrolls sideways */
  await page.setViewportSize({ width: 375, height: 812 });
  const row = page.locator('#accordion-classes tbody tr').first();
  const [cls, note] = await row.locator('td').evaluateAll((tds) => [tds[0], tds[2]].map((td) => td.getBoundingClientRect().top));
  expect(note).toBeGreaterThan(cls);
  await expect(page.locator('#accordion-classes thead')).toBeHidden();
  const scroller = page.locator('#accordion-classes .doc-table-scroll');
  expect(await scroller.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test('library — popups render in the top layer and escape clipping ancestors', async ({ page }) => {
  await gotoDoc(page, 'menu');
  expect(await page.evaluate(() => Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover'))).toBe(true);
  const example = page.locator('.doc-example').first();
  const list = example.locator('.menu-list').first();
  await expect(list).toHaveAttribute('popover', 'manual');
  await roomBelow(page, example.locator('.menu-trigger').first());
  await example.locator('.menu-trigger').first().click();
  expect(await list.evaluate((el) => el.matches(':popover-open'))).toBe(true);
  /* anchored to the trigger in viewport coordinates */
  const geo = await example.evaluate((card) => {
    const t = card.querySelector('.menu-trigger').getBoundingClientRect();
    const m = card.querySelector('.menu-list');
    const r = m.getBoundingClientRect();
    return { below: r.top >= t.bottom - 1, aligned: Math.abs(r.left - t.left) <= 2, position: getComputedStyle(m).position };
  });
  expect(geo).toEqual({ below: true, aligned: true, position: 'fixed' });
  await page.keyboard.press('Escape');
  /* an overflow:hidden ancestor can no longer trap it */
  const escaped = await page.evaluate(() => {
    const menu = document.querySelector('.doc-example [data-menu]');
    const box = document.createElement('div');
    box.style.cssText = 'overflow:hidden;width:180px;height:44px';
    menu.parentNode.insertBefore(box, menu);
    box.appendChild(menu);
    menu.querySelector('.menu-trigger').click();
    const item = [...menu.querySelectorAll('.menu-item')].pop();
    const r = item.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { rendered: r.height > 0, reachable: item === hit || item.contains(hit) };
  });
  expect(escaped).toEqual({ rendered: true, reachable: true });
  await page.keyboard.press('Escape');
  /* dropdowns, popovers and the date picker use the same layer */
  await gotoDoc(page, 'dropdowns');
  await expect(page.locator('.doc-example .dropdown-menu').first()).toHaveAttribute('popover', 'manual');
  await gotoDoc(page, 'popover');
  await expect(page.locator('.doc-example .popover-panel').first()).toHaveAttribute('popover', 'manual');
  await gotoDoc(page, 'date-picker');
  await expect(page.locator('.doc-example .date-picker-dialog').first()).toHaveAttribute('popover', 'manual');
});

test('docs — action menu: icons, checkables, groups, disabled, submenus, context', async ({ page }) => {
  await gotoDoc(page, 'menu');
  /* checkbox and radio semantics; the menu stays open while toggling */
  const check = page.locator('#doc-menu-check');
  await check.locator('.menu-trigger').click();
  const grid = check.locator('.menu-item', { hasText: 'Customer' });
  await expect(grid).toHaveAttribute('role', 'menuitemcheckbox');
  await expect(grid).toHaveAttribute('aria-checked', 'true');
  const changed = page.evaluate(() => new Promise((r) => document.addEventListener(
    'webzicon:menu-change', (e) => r({ checked: e.detail.checked }), { once: true })));
  await grid.click();
  expect(await changed).toEqual({ checked: false });
  await expect(check.locator('.menu-list')).not.toHaveClass(/hidden/);
  /* radios: one per group */
  const compact = check.locator('.menu-item', { hasText: 'Compact' });
  await compact.click();
  await expect(compact).toHaveAttribute('aria-checked', 'true');
  await expect(check.locator('.menu-item', { hasText: 'Comfortable' })).toHaveAttribute('aria-checked', 'false');
  /* the group is labelled by its header */
  const group = check.locator('.menu-group').first();
  await expect(group).toHaveAttribute('role', 'group');
  const labelId = await group.getAttribute('aria-labelledby');
  expect(await page.locator(`#${labelId}`).textContent()).toBe('Density');
  await page.keyboard.press('Escape');

  /* disabled items are skipped by the arrow keys */
  const struct = page.locator('#doc-menu-structure');
  await struct.locator('.menu-trigger').click();
  await expect(struct.locator('.menu-item', { hasText: 'Merge orders' })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('ArrowDown'); /* Approve -> CSV, skipping Merge orders */
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('CSV');
  await page.keyboard.press('Escape');

  /* submenus: ArrowRight opens beside the parent, ArrowLeft returns */
  const sub = page.locator('#doc-menu-sub');
  await sub.locator('.menu-trigger').click();
  await page.keyboard.press('ArrowDown'); /* Assign to me -> Assign to */
  const parentItem = sub.locator('.menu-sub > .menu-item').first();
  await expect(parentItem).toHaveAttribute('aria-haspopup', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(parentItem).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('Alex Morgan');
  const beside = await sub.evaluate((root) => {
    const p = root.querySelector('.menu-sub > .menu-item').getBoundingClientRect();
    const panel = root.querySelector('.menu-sub > .menu-list').getBoundingClientRect();
    return panel.left >= p.right - 1 || panel.right <= p.left + 1;
  });
  expect(beside).toBe(true);
  await page.keyboard.press('ArrowLeft');
  await expect(parentItem).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('Assign to');
  await page.keyboard.press('Escape');

  /* context menu: right-click opens at the pointer and reports the target */
  const row = page.locator('.doc-ctx-row').nth(1);
  const ctxTarget = page.evaluate(() => new Promise((r) => document.addEventListener(
    'webzicon:menu-context', (e) => r(e.detail.target.dataset.order), { once: true })));
  await row.click({ button: 'right' });
  expect(await ctxTarget).toBe('WZ-2026-0045');
  const ctxList = page.locator('#doc-menu-context .menu-list');
  await expect(ctxList).not.toHaveClass(/hidden/);
  expect(await ctxList.evaluate((el) => el.matches(':popover-open'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(ctxList).toHaveClass(/hidden/);
});

test('action menu: data-menu-close reports the change, then closes', async ({ page }) => {
  await gotoDoc(page, 'menu');
  const sort = page.locator('#doc-menu-sort');
  await sort.locator('.menu-trigger').click();
  await page.evaluate(() => { window.wzChanged = new Promise((r) => document.addEventListener(
    'webzicon:menu-change', (e) => r({ item: e.detail.item.textContent.trim(), checked: e.detail.checked }), { once: true })); });
  await sort.locator('.menu-item', { hasText: 'Highest total' }).click();
  expect(await page.evaluate(() => window.wzChanged)).toEqual({ item: 'Highest total', checked: true });
  await expect(sort.locator(':scope > .menu-list')).toHaveClass(/hidden/);
  await expect(sort.locator('.menu-trigger')).toBeFocused();
  /* a checkbox without it keeps the menu open */
  await sort.locator('.menu-trigger').click();
  await sort.locator('.menu-item', { hasText: 'Group by status' }).click();
  await expect(sort.locator(':scope > .menu-list')).not.toHaveClass(/hidden/);
});

test('action menu: a context menu opened from the keyboard reports its row', async ({ page }) => {
  await gotoDoc(page, 'menu');
  const row = page.locator('.doc-ctx-row').nth(2);
  await row.focus();
  /* the listener is in place before the key goes down */
  await page.evaluate(() => { window.wzTarget = new Promise((r) => document.addEventListener(
    'webzicon:menu-context', (e) => r(e.detail.target.dataset.order), { once: true })); });
  await page.keyboard.press('Shift+F10');
  expect(await page.evaluate(() => window.wzTarget)).toBe('WZ-2026-0044');
  /* the page acts on that order */
  await page.keyboard.press('ArrowDown'); /* Open -> Duplicate */
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast').last()).toContainText('Duplicate: WZ-2026-0044');
  await expect(row).toBeFocused();
});

test('action menu: a long press opens a context menu on touch, and the lift chooses nothing', async ({ page }) => {
  await gotoDoc(page, 'menu');
  const row = page.locator('.doc-ctx-row').nth(1);
  await row.scrollIntoViewIfNeeded();
  const r = await row.boundingBox();
  const result = await page.evaluate(async ({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    const list = document.querySelector('#doc-menu-context > .menu-list');
    const fire = (type, dx = 0) => el.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', clientX: x + dx, clientY: y, bubbles: true }));
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    /* a finger that moves is a scroll, not a press */
    fire('pointerdown'); fire('pointermove', 30); await wait(650);
    const afterMove = !list.classList.contains('hidden');
    fire('pointerup', 30);
    /* lifting early cancels */
    fire('pointerdown'); await wait(200); fire('pointerup'); await wait(500);
    const afterShort = !list.classList.contains('hidden');
    /* half a second opens it at the finger, for that row */
    let got = null;
    document.addEventListener('webzicon:menu-context', (e) => { got = e.detail.target.dataset.order; }, { once: true });
    fire('pointerdown'); await wait(650);
    const opened = !list.classList.contains('hidden');
    fire('pointerup');
    document.elementFromPoint(x, y).click();
    const toasts = document.querySelectorAll('.toast').length;
    return { afterMove, afterShort, opened, got, stillOpen: !list.classList.contains('hidden'), toasts };
  }, { x: r.x + 40, y: r.y + r.height / 2 });
  expect(result).toEqual({ afterMove: false, afterShort: false, opened: true, got: 'WZ-2026-0045', stillOpen: true, toasts: 0 });
});

test('action menu: typing a letter moves to the next item that starts with it', async ({ page }) => {
  await gotoDoc(page, 'menu');
  const focused = () => page.evaluate(() => document.activeElement.textContent.trim());
  const sub = page.locator('#doc-menu-sub');
  await sub.locator('.menu-trigger').click();
  await page.keyboard.press('u');
  expect(await focused()).toBe('Unassign');
  await page.keyboard.press('a'); /* "ua" matches nothing, so focus stays */
  expect(await focused()).toBe('Unassign');
  await page.waitForTimeout(600);
  await page.keyboard.press('a');
  expect(await focused()).toBe('Assign to me');
  await page.keyboard.press('a'); /* the same letter again cycles */
  expect(await focused()).toBe('Assign to');
  await page.keyboard.press('Escape');
  /* a hint or description is not part of the name typed against */
  const send = page.locator('.doc-example').nth(1).locator('[data-menu]');
  await send.locator('.menu-trigger').click();
  await page.keyboard.press('e');
  expect(await page.evaluate(() => document.activeElement.querySelector('.menu-label').firstChild.nodeValue)).toBe('Email to customer');
});

test('action menu: on a phone a submenu drops below its parent item instead of covering it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await gotoDoc(page, 'menu');
  const sub = page.locator('#doc-menu-sub');
  await sub.locator('.menu-trigger').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await sub.locator('.menu-trigger').click();
  await page.waitForTimeout(300); /* the menu has risen into place, as it has before anyone opens a submenu */
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300); /* let the panel finish rising into place */
  const geo = await sub.evaluate((root) => {
    const parent = root.querySelector('.menu-sub > .menu-item').getBoundingClientRect();
    const panel = root.querySelector('.menu-sub > .menu-list').getBoundingClientRect();
    return { below: panel.top >= parent.bottom, indented: panel.left > parent.left, inView: panel.right <= window.innerWidth };
  });
  expect(geo).toEqual({ below: true, indented: true, inView: true });
});

test('split button: the menu lines up under the whole button, and the corners and seam follow the button', async ({ page }) => {
  await gotoDoc(page, 'menu');
  const split = page.locator('#doc-split-approve');
  await roomBelow(page, split);
  await split.locator('.menu-trigger').click();
  await page.waitForTimeout(300); /* let the menu finish rising into place */
  const geo = await split.evaluate((s) => {
    const r = s.getBoundingClientRect();
    const l = s.querySelector(':scope > .menu-list').getBoundingClientRect();
    return { left: Math.abs(l.left - r.left) <= 1, wide: l.width >= r.width - 1, below: l.top >= r.bottom };
  });
  expect(geo).toEqual({ left: true, wide: true, below: true });
  /* the trigger's chevron turns while the menu is open */
  await expect.poll(() => split.locator('.chevron').evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
  await page.keyboard.press('Escape');
  /* outlined halves share one border; filled halves part with a 1px gap */
  const seam = (id) => page.locator(id).evaluate((s) => {
    const [a, b] = s.querySelectorAll('.btn');
    return Math.round(b.getBoundingClientRect().left - a.getBoundingClientRect().right);
  });
  expect(await seam('#doc-split-outline')).toBe(-1);
  expect(await seam('#doc-split-approve')).toBe(1);
  /* pill buttons make a pill split button */
  const radii = await split.evaluate((s) => {
    s.style.setProperty('--btn-radius', '999px');
    const [a, b] = s.querySelectorAll('.btn');
    return [getComputedStyle(a).borderStartStartRadius, getComputedStyle(b).borderEndEndRadius, getComputedStyle(a).borderStartEndRadius];
  });
  expect(radii).toEqual(['999px', '999px', '0px']);
});

test('action menu docs: each example shows its menus open as an inert still that follows the live one', async ({ page }) => {
  await gotoDoc(page, 'menu');
  const previews = page.locator('.doc-menu-preview');
  expect(await previews.count()).toBe(7);
  for (const preview of await previews.all()) {
    const still = preview.locator(':scope > .doc-menu-still');
    await expect(still).toHaveAttribute('aria-hidden', 'true');
    expect(await still.evaluate((el) => el.inert && !el.querySelector('[id], [popover]'))).toBe(true);
    expect(await still.locator('.menu-list').count()).toBeGreaterThanOrEqual(1);
  }
  /* the submenu is shown open beside its parent item */
  const preview = (id) => page.locator(`.doc-menu-preview:has(#${id})`);
  await expect(preview('doc-menu-sub').locator('.doc-menu-still-sub')).toContainText('Alex Morgan');
  /* the still follows a change made in the live menu */
  const check = page.locator('#doc-menu-check');
  const stillCustomer = preview('doc-menu-check').locator('.doc-menu-still .menu-item', { hasText: 'Customer' });
  await expect(stillCustomer).toHaveAttribute('aria-checked', 'true');
  await check.locator('.menu-trigger').click();
  await check.locator('.menu-item', { hasText: 'Customer' }).click();
  await expect(stillCustomer).toHaveAttribute('aria-checked', 'false');
  /* the code sample shows only the menu, never the still */
  await expect(page.locator('.doc-example-code pre').first()).not.toContainText('doc-menu-still');
});

test('action menu docs: one generated reference with the right notes, and the chevron reads as a utility', async ({ page }) => {
  await gotoDoc(page, 'menu');
  await expect(page.locator('#menu-api')).toHaveCount(0);
  const ref = page.locator('.doc-content table:has(td code:text-is("data-menu-context"))');
  await expect(ref.locator('tr:has(code:text-is("data-menu-close")) td.desc')).toContainText('closes the menu once the change is reported');
  await expect(ref.locator('tr:has(code:text-is("data-menu-context")) td.desc')).toContainText('CSS selector');
  const row = (c) => page.locator(`tr:has(td code:text-is(".${c}"))`).first();
  await expect(row('chevron')).toContainText('Utility');
  for (const c of ['split-btn', 'menu-trigger', 'menu-hint', 'menu-list-sm']) {
    expect((await row(c).locator('td').nth(2).textContent()).trim().length).toBeGreaterThan(10);
  }
});

test('docs — mega menu: disclosure semantics, columns, hover, full width, top layer', async ({ page }) => {
  await gotoDoc(page, 'mega-menu');
  const mega = page.locator('#doc-mega-basic');
  const trigger = mega.locator('.mega-trigger');
  const panel = mega.locator('.mega-panel');
  /* a disclosure, not a menu: links stay links */
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(await panel.getAttribute('role')).toBe(null);
  expect(await mega.locator('.mega-link').first().evaluate((a) => a.tagName)).toBe('A');
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(await panel.evaluate((el) => el.matches(':popover-open'))).toBe(true);
  /* three columns of links plus a footer */
  await expect(mega.locator('.mega-col')).toHaveCount(3);
  await expect(mega.locator('.mega-footer a')).toBeVisible();
  /* Escape closes and returns focus to the trigger */
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
  /* ArrowDown opens and focuses the first link */
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => document.activeElement.tagName)).toBe('A');
  await page.keyboard.press('Escape');

  /* nav bar: hover opens, adjacent triggers switch, panel escapes the
     bar's overflow:hidden and spans the bar's width */
  const products = page.locator('#doc-mega-shop');
  const support = page.locator('#doc-mega-help');
  await products.locator('.mega-trigger').hover();
  await expect(products.locator('.mega-panel')).not.toHaveClass(/hidden/, { timeout: 3000 });
  const geo = await page.evaluate(() => {
    const bar = document.querySelector('#doc-mega-bar').getBoundingClientRect();
    const p = document.querySelector('#doc-mega-shop .mega-panel').getBoundingClientRect();
    const t = document.querySelector('#doc-mega-shop .mega-trigger').getBoundingClientRect();
    return {
      barClips: getComputedStyle(document.querySelector('#doc-mega-bar')).overflow,
      spansBar: Math.abs(p.left - bar.left) <= 2 && Math.abs(p.width - bar.width) <= 2,
      belowTrigger: p.top >= t.bottom - 1,
      escapesBar: p.bottom > bar.bottom,
    };
  });
  expect(geo.barClips).toBe('hidden');
  expect(geo.spansBar).toBe(true);
  expect(geo.belowTrigger).toBe(true);
  expect(geo.escapesBar).toBe(true);
  await support.locator('.mega-trigger').hover();
  await expect(support.locator('.mega-panel')).not.toHaveClass(/hidden/, { timeout: 3000 });
  await expect(products.locator('.mega-panel')).toHaveClass(/hidden/);
});

test('docs — combobox: groups, descriptions, disabled, select-backed, strict, create, async', async ({ page }) => {
  await gotoDoc(page, 'autocomplete');
  /* match highlighting on the basic demo */
  const basic = page.locator('#doc-combo');
  await basic.click();
  await basic.pressSequentially('br');
  await expect(page.locator('#doc-combo').locator('xpath=../..').locator('.dropdown-item mark').first()).toHaveText('Br');
  await page.keyboard.press('Escape');

  /* rich options: grouped, described, disabled skipped by the keyboard */
  const rich = page.locator('#doc-combo-rich-root');
  await page.locator('#doc-combo-rich').click();
  await page.locator('#doc-combo-rich').pressSequentially('e');
  const groups = rich.locator('.dropdown-group');
  expect(await groups.count()).toBeGreaterThan(1);
  await expect(groups.first()).toHaveAttribute('role', 'group');
  const groupLabel = await groups.first().getAttribute('aria-labelledby');
  expect(await page.locator(`#${groupLabel}`).textContent()).toBe('Plans');
  await expect(rich.locator('.dropdown-item-description').first()).toBeVisible();
  const disabled = rich.locator('.dropdown-item.is-disabled');
  await expect(disabled).toHaveAttribute('aria-disabled', 'true');
  /* arrow through every option: the disabled one is never active */
  const enabled = await rich.locator('.dropdown-item:not(.is-disabled)').count();
  for (let i = 0; i < enabled + 1; i++) await page.keyboard.press('ArrowDown');
  expect(await disabled.getAttribute('aria-selected')).toBe('false');
  await page.keyboard.press('Escape');

  /* select-backed: options come from the <select>, value writes back */
  const native = page.locator('#doc-combo-native');
  expect(await native.evaluate((s) => s.hidden)).toBe(true);
  await page.locator('#doc-combo-select').click();
  await page.locator('#doc-combo-select').pressSequentially('sacra');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#doc-combo-select')).toHaveValue('Sacramento');
  expect(await native.inputValue()).toBe('sacramento');
  /* strict mode reverts unmatched text on blur */
  await page.locator('#doc-combo-select').fill('Nowhere warehouse');
  await page.locator('#doc-combo').click();
  await expect(page.locator('#doc-combo-select')).toHaveValue('Sacramento', { timeout: 3000 });
  await page.keyboard.press('Escape');

  /* create: unmatched text offers an Add row and fires the event */
  const created = page.evaluate(() => new Promise((r) => document.addEventListener(
    'webzicon:autocomplete-create', (e) => r(e.detail.value), { once: true })));
  await page.locator('#doc-combo-create').click();
  await page.locator('#doc-combo-create').pressSequentially('Gift sets');
  const createRow = page.locator('.dropdown-item-create');
  await expect(createRow).toBeVisible();
  await createRow.click();
  expect(await created).toBe('Gift sets');
  await expect(page.locator('#doc-combo-create')).toHaveValue('Gift sets');

  /* async: min chars gate, loading row, then results */
  const asyncInput = page.locator('#doc-combo-async');
  await asyncInput.click();
  await asyncInput.pressSequentially('a');
  await expect(page.locator('#doc-combo-async-root .dropdown-menu')).toHaveClass(/hidden/);
  await asyncInput.pressSequentially('l');
  await expect(page.locator('#doc-combo-async-root .dropdown-empty')).toHaveText('Loading…');
  await expect(page.locator('#doc-combo-async-root .dropdown-item').first()).toContainText('Alex Morgan', { timeout: 5000 });

  /* clear button empties the field */
  await page.locator('#doc-combo-create').click();
  const clear = page.locator('#doc-combo-create').locator('xpath=..').locator('.autocomplete-clear');
  await clear.click();
  await expect(page.locator('#doc-combo-create')).toHaveValue('');
});

test('docs — combobox trigger button and textarea completion', async ({ page }) => {
  await gotoDoc(page, 'autocomplete');
  /* trigger button shows the whole list without typing, and toggles */
  const root = page.locator('#doc-combo-trigger').locator('xpath=..');
  const toggle = root.locator('.autocomplete-toggle');
  await expect(toggle).toHaveAttribute('aria-label', 'Show options');
  expect(await toggle.getAttribute('tabindex')).toBe('-1'); /* APG: not in the tab order */
  await toggle.click();
  await expect(root.locator('.dropdown-item')).toHaveCount(4);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(root.locator('.dropdown-menu')).toHaveClass(/hidden/);
  /* clear button coexists with the trigger */
  await page.locator('#doc-combo-trigger').fill('Kim Lee');
  await expect(root.locator('.autocomplete-clear')).toBeVisible();

  /* textarea: Ctrl+Space completes the token at the caret, per line */
  const area = page.locator('#doc-combo-emails');
  const areaRoot = area.locator('xpath=..');
  await expect(area).toHaveAttribute('aria-controls', /wz-autocomplete-list/);
  await expect(area).toHaveAttribute('aria-haspopup', 'listbox');
  expect(await area.getAttribute('role')).toBe(null); /* keeps textarea semantics */
  expect(await area.getAttribute('aria-expanded')).toBe(null); /* not valid on textbox */
  await area.click();
  await area.pressSequentially('ma');
  await expect(areaRoot.locator('.dropdown-menu')).toHaveClass(/hidden/); /* manual mode */
  await page.keyboard.press('Control+ ');
  await expect(areaRoot.locator('.dropdown-item').first()).toContainText('maria.alvarez');
  /* the list is anchored near the caret, not the whole field */
  const anchored = await areaRoot.evaluate((r) => {
    const field = r.querySelector('textarea').getBoundingClientRect();
    const menu = r.querySelector('.dropdown-menu').getBoundingClientRect();
    return menu.left >= field.left - 2 && menu.left < field.right && menu.width < field.width;
  });
  expect(anchored).toBe(true);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(area).toHaveValue('maria.alvarez@example.com\n');
  /* a second line completes independently of the first */
  await area.pressSequentially('pr');
  await page.keyboard.press('Control+ ');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(area).toHaveValue('maria.alvarez@example.com\npriya.shah@example.com\n');
});

test('docs — combobox highlights the current value on open and the first match while typing', async ({ page }) => {
  await gotoDoc(page, 'autocomplete');
  /* strict combobox: pick a value, reopen, the cursor sits on it */
  const field = page.locator('#doc-combo-select');
  const root = field.locator('xpath=..');
  await field.click();
  await field.pressSequentially('den');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('Denver');
  await root.locator('.autocomplete-clear').waitFor();
  await page.keyboard.press('ArrowDown'); /* reopen on the committed value */
  const onOpen = await root.evaluate((r) => {
    const active = r.querySelector('.dropdown-item.is-active');
    const selected = r.querySelector('.dropdown-item[aria-selected="true"]');
    return {
      activeLabel: active && active.textContent.trim(),
      selectedLabel: selected && selected.textContent.trim(),
      ariaSelected: selected && selected.getAttribute('aria-selected'),
      activedescendant: r.querySelector('input').getAttribute('aria-activedescendant') === (active && active.id),
    };
  });
  expect(onOpen).toEqual({
    activeLabel: 'Denver', selectedLabel: 'Denver', ariaSelected: 'true', activedescendant: true,
  });
  await page.keyboard.press('Escape');

  /* strict implies auto-highlight: typing makes the first match active, so
     Enter takes it without arrowing */
  await field.fill('');
  await field.pressSequentially('bo');
  await expect(root.locator('.dropdown-item.is-active')).toHaveText(/Boston/);
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('Boston');

  /* a free-text combobox does not auto-highlight: Enter keeps what you typed */
  const free = page.locator('#doc-combo');
  await free.click();
  await free.pressSequentially('br');
  await expect(free.locator('xpath=../..').locator('.dropdown-item.is-active')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(free).toHaveValue('br');
});

test('docs — toggle button, statistic, info tip, hover card, gauge', async ({ page }) => {
  /* toggle button: aria-pressed managed, event fired, disabled ignored */
  await gotoDoc(page, 'buttons');
  const bold = page.locator('#doc-btn-format').getByRole('button', { name: 'Bold' });
  const italic = page.locator('#doc-btn-format').getByRole('button', { name: 'Italic' });
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  await expect(italic).toHaveAttribute('aria-pressed', 'true'); /* honors markup */
  const pressed = page.evaluate(() => new Promise((r) => document.addEventListener(
    'webzicon:toggle-change', (e) => r(e.detail.pressed), { once: true })));
  await bold.click();
  expect(await pressed).toBe(true);
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await bold.click();
  await expect(bold).toHaveAttribute('aria-pressed', 'false');

  /* statistic: count-up lands on the authored value; sparkline is labelled */
  await gotoDoc(page, 'cards');
  const value = page.locator('.stat-value[data-count-up]').first();
  await expect(value).toHaveText('1,284', { timeout: 4000 });
  const spark = page.locator('#doc-stat-spark svg');
  await expect(spark).toHaveAttribute('role', 'img');
  await expect(spark).toHaveAttribute('aria-label', /trend/);
  await expect(page.locator('.stat-change.flat')).toBeVisible();

  /* info tip: a button wrapped into a popover, opening on click */
  await gotoDoc(page, 'popover');
  const tip = page.locator('.info-tip').first();
  await expect(tip).toHaveAttribute('aria-label', 'About the restocking fee');
  await expect(tip).toHaveAttribute('aria-expanded', 'false');
  await tip.click();
  await expect(tip).toHaveAttribute('aria-expanded', 'true');
  const tipPanel = page.locator('.info-tip-wrap .popover-panel');
  await expect(tipPanel.first()).toContainText('opened item');
  expect(await tipPanel.first().evaluate((el) => el.matches(':popover-open'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(tip).toHaveAttribute('aria-expanded', 'false');

  /* hover card: opens on pointer intent, closes on the way out */
  const card = page.locator('#doc-pv-person');
  await card.locator('.popover-trigger').hover();
  await expect(card.locator('.popover-panel')).not.toHaveClass(/hidden/, { timeout: 3000 });
  await expect(card.locator('.popover-panel')).toContainText('Catalog manager');
  await page.mouse.move(5, 5);
  await expect(card.locator('.popover-panel')).toHaveClass(/hidden/, { timeout: 3000 });

  /* gauge: a meter carrying the value, with threshold colouring */
  await gotoDoc(page, 'charts');
  const gauge = page.locator('#doc-gauge-1');
  await expect(gauge).toHaveAttribute('role', 'meter');
  await expect(gauge).toHaveAttribute('aria-valuenow', '68');
  await expect(gauge).toHaveAttribute('aria-valuemax', '100');
  await expect(gauge.locator('.gauge-value')).toHaveText('68%');
  await expect(gauge.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  /* the 92% gauge crosses both thresholds, so it takes the danger colour —
     and that custom property must actually resolve, or the arc paints
     nothing at all */
  const danger = await page.locator('#doc-gauge-2 .gauge-fill').evaluate((el) => ({
    attr: el.style.stroke,
    resolved: getComputedStyle(el).stroke,
  }));
  expect(danger.attr).toContain('danger');
  expect(danger.resolved).toMatch(/^rgb/);
  /* the default arc resolves too */
  const base = await page.locator('#doc-gauge-1 .gauge-fill').evaluate((el) => getComputedStyle(el).stroke);
  expect(base).toMatch(/^rgb/);
  /* the needle variant draws a pointer */
  await expect(page.locator('#doc-gauge-3 svg line')).toHaveCount(1);
});

test('docs — color picker: swatch trigger, area, sliders, hex, presets, alpha', async ({ page }) => {
  await gotoDoc(page, 'color-picker');
  const root = page.locator('#doc-color-basic').locator('xpath=..');
  const field = page.locator('#doc-color-basic');
  const trigger = root.locator('.color-swatch-btn');
  /* the trigger reports the current value; the input still holds it */
  await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(trigger).toHaveAttribute('aria-label', /#2563eb/);
  await expect(field).toHaveValue('#2563eb');
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const panel = root.locator('.color-panel');
  await expect(panel).toHaveAttribute('role', 'dialog');
  /* opening focuses the area, and arrows move saturation/brightness */
  await expect(root.locator('.color-area')).toBeFocused();
  const before = await field.inputValue();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowDown');
  expect(await field.inputValue()).not.toBe(before);
  /* hue and opacity are real range inputs, labelled */
  await expect(root.locator('.color-hue')).toHaveAttribute('type', 'range');
  await expect(root.locator('.color-hue')).toHaveAttribute('aria-label', 'Hue');
  /* typing a hex updates the field and the trigger */
  await root.locator('.color-hex').fill('#16a34a');
  await expect(field).toHaveValue('#16a34a');
  await expect(trigger).toHaveAttribute('aria-label', /#16a34a/);
  /* shorthand and rgb() notation parse too */
  await root.locator('.color-hex').fill('#f00');
  await expect(field).toHaveValue('#ff0000');
  await root.locator('.color-hex').fill('rgb(0, 0, 255)');
  await expect(field).toHaveValue('#0000ff');
  /* Escape closes and returns focus to the swatch */
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();

  /* alpha picker: eight-digit hex, preset swatches, change event */
  const alphaRoot = page.locator('#doc-color-alpha-root');
  await expect(page.locator('#doc-color-alpha')).toHaveValue('#7c3aedcc');
  await alphaRoot.locator('.color-swatch-btn').click();
  await expect(alphaRoot.locator('.color-alpha')).toHaveAttribute('aria-label', 'Opacity');
  await expect(alphaRoot.locator('.color-swatch')).toHaveCount(6);
  const changed = page.evaluate(() => new Promise((r) => document.addEventListener(
    'webzicon:color-change', (e) => r(e.detail.value), { once: true })));
  await alphaRoot.locator('.color-swatch').first().click();
  const value = await changed;
  expect(value.toLowerCase()).toContain('2563eb'); /* keeps the current opacity */
  await expect(page.locator('#doc-color-out')).toHaveText('Value: ' + value);
  await page.keyboard.press('Escape');
});

test('docs — rating: radio group, fill, preview, read-only display', async ({ page }) => {
  await gotoDoc(page, 'rating');
  const group = page.locator('#doc-rating-basic');
  /* real radios do the work; the container only tracks the value for the fill */
  await expect(group).toHaveAttribute('data-value', '3');
  await expect(group.locator('input[type="radio"]')).toHaveCount(5);
  const fillOf = (n) => group.locator('.rating-star').nth(n - 1).evaluate(
    (el) => getComputedStyle(el, '::before').backgroundColor);
  const three = await fillOf(3);
  const four = await fillOf(4);
  expect(three).not.toBe(four); /* filled and empty are different colours */
  /* the fill is animated, so poll rather than reading mid-transition */
  const settledFill = (n) => expect.poll(() => fillOf(n));
  /* choosing reports through the event and moves the fill */
  const chosen = page.evaluate(() => new Promise((r) => document.addEventListener(
    'webzicon:rating-change', (e) => r(e.detail.value), { once: true })));
  await group.locator('input[value="5"]').check();
  expect(await chosen).toBe(5);
  await expect(group).toHaveAttribute('data-value', '5');
  await expect(page.locator('#doc-rating-out')).toHaveText('You chose 5 of 5.');
  await settledFill(4).toBe(three);
  /* focus previews without committing, and clears on blur */
  await group.locator('input[value="2"]').focus();
  await expect(group).toHaveAttribute('data-hover', '2');
  await expect(group).toHaveAttribute('data-value', '5');
  await page.locator('h2.doc-section-title').first().click();
  await expect(group).not.toHaveAttribute('data-hover', /.*/);
  /* the read-only variant states the score in words, not colour alone */
  const readonly = page.locator('#rating-readonly .rating-readonly').first();
  await expect(readonly).toHaveAttribute('role', 'img');
  await expect(readonly).toHaveAttribute('aria-label', 'Rated 4.5 out of 5');
});

test('docs — pin input: boxes, advance, backspace, paste, completion', async ({ page }) => {
  await gotoDoc(page, 'pin-input');
  const pin = page.locator('#doc-pin-basic');
  const boxes = pin.locator('.pin-box');
  await expect(boxes).toHaveCount(6);
  await expect(pin).toHaveAttribute('role', 'group');
  await expect(pin).toHaveAttribute('aria-labelledby', 'doc-pin-label');
  /* the SMS autofill hint sits on the first box only, and each box says where it is */
  await expect(boxes.nth(0)).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(boxes.nth(1)).toHaveAttribute('autocomplete', 'off');
  await expect(boxes.nth(2)).toHaveAttribute('aria-label', 'Character 3 of 6');
  await expect(boxes.nth(0)).toHaveAttribute('inputmode', 'numeric');
  /* typing advances; the hidden field carries the whole value for the form */
  await boxes.nth(0).click();
  await page.keyboard.type('123');
  await expect(boxes.nth(3)).toBeFocused();
  await expect(page.locator('#doc-pin-out')).toHaveText('123');
  expect(await pin.locator('input[type="hidden"]').inputValue()).toBe('123');
  /* backspace in an empty box clears the one before and steps back */
  await page.keyboard.press('Backspace');
  await expect(boxes.nth(2)).toBeFocused();
  await expect(page.locator('#doc-pin-out')).toHaveText('12');
  /* letters are refused in a numeric pin */
  await page.keyboard.type('x');
  await expect(page.locator('#doc-pin-out')).toHaveText('12');
  /* a pasted code spreads across the remaining boxes */
  const spread = await pin.evaluate((root) => {
    const box = root.querySelectorAll('.pin-box')[0];
    box.focus();
    const dt = new DataTransfer();
    dt.setData('text', '456789');
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    /* Firefox replaces the constructor's clipboardData with an empty one (a
       real paste carries the data); attach ours so the synthetic event
       matches a real one in every engine */
    Object.defineProperty(ev, 'clipboardData', { value: dt });
    box.dispatchEvent(ev);
    return root.wzPin.get();
  });
  expect(spread).toBe('456789');
  await expect(pin).toHaveAttribute('data-complete', 'true');
  /* the completion event fires once the last box fills */
  const auto = page.locator('#doc-pin-auto');
  const done = page.evaluate(() => new Promise((r) => document.addEventListener(
    'webzicon:pin-complete', (e) => r(e.detail.value), { once: true })));
  await auto.locator('.pin-box').first().click();
  await page.keyboard.type('2468');
  expect(await done).toBe('2468');
  await expect(page.locator('#doc-pin-status')).toContainText('2468');
  /* the script API clears and refocuses */
  await auto.evaluate((el) => el.wzPin.clear());
  await expect(auto.locator('.pin-box').first()).toBeFocused();
  await expect(auto).toHaveAttribute('data-complete', 'false');
});

test('docs — toolbar: one tab stop, roving focus, text-field exemption, vertical', async ({ page }) => {
  await gotoDoc(page, 'toolbar');
  const bar = page.locator('#toolbar-basic .toolbar');
  await expect(bar).toHaveAttribute('role', 'toolbar');
  await expect(bar).toHaveAttribute('aria-label', 'Note formatting');
  await expect(bar.locator('.toolbar-separator').first()).toHaveAttribute('role', 'separator');
  /* exactly one control is in the tab order */
  const tabbable = await bar.locator('button, select').evaluateAll(
    (els) => els.filter((el) => el.tabIndex === 0).length);
  expect(tabbable).toBe(1);
  /* arrows walk the strip and wrap; Home and End jump to the ends */
  const buttons = bar.locator('button');
  await buttons.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(buttons.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(buttons.nth(0)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#doc-tb-size')).toBeFocused(); /* wraps to the last control */
  await page.keyboard.press('Home');
  await expect(buttons.nth(0)).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('#doc-tb-size')).toBeFocused();
  /* the roving tab stop follows focus */
  expect(await page.locator('#doc-tb-size').evaluate((el) => el.tabIndex)).toBe(0);
  expect(await buttons.nth(0).evaluate((el) => el.tabIndex)).toBe(-1);
  /* a text field keeps its own arrow keys */
  const find = page.locator('#doc-tb-find');
  await find.click();
  await find.fill('abc');
  await page.keyboard.press('ArrowLeft');
  await expect(find).toBeFocused();
  /* vertical toolbars report their axis and swap the arrow keys */
  const vertical = page.locator('#toolbar-vertical .toolbar');
  await expect(vertical).toHaveAttribute('aria-orientation', 'vertical');
  const vButtons = vertical.locator('button');
  await vButtons.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(vButtons.nth(1)).toBeFocused();
});

test('docs — flip card: turn button, inert hidden face, event', async ({ page }) => {
  await gotoDoc(page, 'cards');
  const card = page.locator('#flip-basic .flip-card').first();
  const toggle = card.locator('.flip-card-toggle');
  const back = card.locator('.flip-card-back');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveAttribute('aria-label', 'Show the definition');
  /* the faces are moved into the wrapper that actually rotates, and the
     button is left outside it so it does not turn with the card */
  const inner = card.locator('.flip-card-inner');
  await expect(inner.locator('.flip-card-face')).toHaveCount(2);
  expect(await inner.locator('.flip-card-toggle').count()).toBe(0);
  /* the turn is a real half-second transition, not an instant swap — an
     undefined duration variable would silently make this 0s */
  expect(await inner.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.5s');
  /* both faces share one grid cell, so the taller one sizes the card */
  const cells = await card.locator('.flip-card-face').evaluateAll(
    (els) => els.map((el) => getComputedStyle(el).gridArea));
  expect(new Set(cells).size).toBe(1);
  /* the face turned away is out of reach for keyboard and screen readers */
  await expect(back).toHaveAttribute('aria-hidden', 'true');
  expect(await back.evaluate((el) => el.inert)).toBe(true);
  const flipped = page.evaluate(() => new Promise((r) => document.addEventListener(
    'webzicon:flip-change', (e) => r(e.detail.flipped), { once: true })));
  await toggle.click();
  expect(await flipped).toBe(true);
  await expect(card).toHaveClass(/is-flipped/);
  /* the wrapper is what turns, and it interpolates rather than jumping —
     headless renders no frames, so seek the transition by hand */
  const midTurn = await inner.evaluate((el) => {
    const anim = el.getAnimations()[0];
    if (!anim) return null;
    anim.pause();
    anim.currentTime = 250;
    return getComputedStyle(el).transform;
  });
  expect(midTurn).toMatch(/^matrix3d/);
  expect(midTurn).not.toBe('matrix3d(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1)');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(back).toHaveAttribute('aria-hidden', 'false');
  expect(await back.evaluate((el) => el.inert)).toBe(false);
  expect(await card.locator('.flip-card-front').evaluate((el) => el.inert)).toBe(true);
  /* the script API turns it back */
  await card.evaluate((el) => el.wzFlip.flip());
  expect(await card.evaluate((el) => el.wzFlip.isFlipped())).toBe(false);
  await expect(card).not.toHaveClass(/is-flipped/);
});

test('docs — flip card: turn, fade and swap motions', async ({ page }) => {
  await gotoDoc(page, 'cards');
  const cards = page.locator('#flip-motion .flip-card');
  const read = (n) => cards.nth(n).evaluate((el) => {
    const inner = el.querySelector('.flip-card-inner');
    const back = el.querySelector('.flip-card-back');
    return {
      inner: getComputedStyle(inner).transitionDuration,
      transform: getComputedStyle(inner).transform,
      faceTransition: getComputedStyle(back).transitionDuration,
      backOpacity: getComputedStyle(back).opacity,
    };
  });
  /* turn: the wrapper rotates over half a second */
  const turn = await read(0);
  expect(turn.inner).toBe('0.5s');
  /* fade: no rotation at all, the faces cross-fade instead */
  const fade = await read(1);
  expect(fade.transform).toBe('none');
  expect(fade.faceTransition).toBe('0.5s');
  expect(fade.backOpacity).toBe('0');
  await cards.nth(1).locator('.flip-card-toggle').click();
  await expect.poll(() => cards.nth(1).locator('.flip-card-back')
    .evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  /* swap: the original behaviour — one face replaces the other instantly */
  const swap = await read(2);
  expect(swap.inner).toBe('0s');
  expect(swap.faceTransition).toBe('0s');
  await cards.nth(2).locator('.flip-card-toggle').click();
  await expect(cards.nth(2)).toHaveClass(/is-flipped/);
  expect((await read(2)).transform).toMatch(/^matrix3d/); /* already at the end */
});

test('docs — flip card: turn direction', async ({ page }) => {
  await gotoDoc(page, 'cards');
  const cards = page.locator('#flip-direction .flip-card');
  const axisOf = async (n) => {
    const card = cards.nth(n);
    await card.evaluate((el) => el.classList.add('is-flipped'));
    return card.locator('.flip-card-inner').evaluate((el) => {
      const anim = el.getAnimations()[0];
      if (anim) { anim.pause(); anim.currentTime = 250; }
      return getComputedStyle(el).transform;
    });
  };
  /* a matrix3d rotating about Y leaves the second row as the identity's;
     rotating about X leaves the first row instead */
  const rowsOf = (m) => m.replace(/^matrix3d\(|\)$/g, '').split(',').map(Number);
  const right = rowsOf(await axisOf(0));
  const left = rowsOf(await axisOf(1));
  const up = rowsOf(await axisOf(2));
  const down = rowsOf(await axisOf(3));
  /* Y axis: m11 changes, m22 stays 1 */
  expect(right[5]).toBeCloseTo(1, 3);
  expect(right[0]).toBeLessThan(1);
  /* left turns the opposite way: the off-axis term has the opposite sign */
  expect(Math.sign(right[2])).toBe(-Math.sign(left[2]));
  /* X axis: m11 stays 1, m22 changes */
  expect(up[0]).toBeCloseTo(1, 3);
  expect(up[5]).toBeLessThan(1);
  expect(Math.sign(up[6])).toBe(-Math.sign(down[6]));
  /* the back face is pre-turned on the same axis it will arrive on */
  const backs = await cards.locator('.flip-card-back').evaluateAll(
    (els) => els.map((el) => getComputedStyle(el).transform));
  backs.forEach((m) => expect(m).toMatch(/^matrix3d/));
});

test('dividers: spacing classes, a labeled divider and a vertical one', async ({ page }) => {
  await gotoDoc(page, 'dividers');
  const gaps = await page.locator('#divider-spacing hr').evaluateAll((hrs) => hrs.map((hr) => getComputedStyle(hr).marginTop));
  const space = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.marginTop = 'var(--space-4)';
    probe.style.marginBottom = 'var(--space-2)';
    document.body.append(probe);
    const cs = getComputedStyle(probe);
    const out = [cs.marginTop, cs.marginBottom];
    probe.remove();
    return out;
  });
  expect(gaps).toEqual([space[0], space[1], '0px']);
  /* the word in a labeled divider is plain text, read out, with a line either side */
  const label = page.locator('#divider-label .divider-label');
  await expect(label).toHaveText('or');
  expect(await label.getAttribute('role')).toBeNull();
  const lines = await label.evaluate((el) => ['::before', '::after'].map((p) => parseFloat(getComputedStyle(el, p).width)));
  lines.forEach((w) => expect(w).toBeGreaterThan(40));
  /* a vertical divider is a visible upright line, hidden from assistive technology */
  const v = page.locator('#divider-vertical .divider-vertical').first();
  await expect(v).toHaveAttribute('aria-hidden', 'true');
  const box = await v.boundingBox();
  expect(box.height).toBeGreaterThan(box.width * 8);
});

test('divider beam: sweeps, spreads, glows and holds still, and reduced motion stills it', async ({ page }) => {
  await gotoDoc(page, 'dividers');
  const read = () => page.locator('#divider-beam .divider-beam').evaluateAll((hrs) => hrs.map((hr) => {
    const light = getComputedStyle(hr, '::after');
    const glow = getComputedStyle(hr, '::before');
    return { name: light.animationName, image: light.backgroundImage !== 'none', transform: light.transform, glow: glow.filter };
  }));
  const [sweep, spread, glowing, still] = await read();
  expect(sweep.name).toBe('divider-beam-sweep');
  expect(sweep.image).toBe(true);
  expect(spread.name).toBe('divider-beam-spread');
  expect(glowing.glow).toMatch(/blur/);
  expect(still.name).toBe('none');
  expect(still.transform).toBe('none');

  /* the light moves by transform alone, so it never shifts the layout */
  const before = await page.locator('#divider-beam .divider-beam').first().boundingBox();
  await page.waitForTimeout(400);
  expect(await page.locator('#divider-beam .divider-beam').first().boundingBox()).toEqual(before);

  /* reduced motion from the switch: every beam is still */
  await page.evaluate(() => document.documentElement.setAttribute('data-motion', 'reduced'));
  /* a beam caught mid-sweep eases to rest, so wait for every beam to settle
     (the following beam may rest at the identity matrix) */
  await expect.poll(async () => (await read()).map((b) =>
    b.name === 'none' && ['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(b.transform))).not.toContain(false);
  /* and from the system, unless the switch says Full */
  await page.evaluate(() => document.documentElement.removeAttribute('data-motion'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await read())[0].name).toBe('none');
  await page.evaluate(() => document.documentElement.setAttribute('data-motion', 'full'));
  expect((await read())[0].name).toBe('divider-beam-sweep');
});

test('divider beam: data-beam-follow moves the light under the pointer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoDoc(page, 'dividers');
  const hr = page.locator('#divider-beam hr[data-beam-follow]');
  await hr.scrollIntoViewIfNeeded();
  const box = await hr.boundingBox();
  await page.mouse.move(box.x + box.width * 0.25, box.y - 20);
  /* within a hundredth: the line can start on a fraction of a pixel */
  await expect.poll(async () => Math.abs(parseFloat(await hr.evaluate((el) => el.style.getPropertyValue('--beam-x'))) - 0.25)).toBeLessThan(0.01);
  await page.waitForTimeout(700);
  const at = await hr.evaluate((el) => {
    const m = new DOMMatrix(getComputedStyle(el, '::after').transform);
    return { shift: m.m41, near: parseFloat(el.style.getPropertyValue('--beam-near')), width: el.getBoundingClientRect().width };
  });
  /* the spot sits a quarter of the way along: a quarter of the width left of center */
  expect(Math.abs(at.shift + at.width * 0.25)).toBeLessThan(at.width * 0.01 + 1);
  expect(at.near).toBeGreaterThan(0.8);
  /* far away it dims */
  await page.mouse.move(box.x + box.width * 0.25, box.y + 600);
  await expect.poll(() => hr.evaluate((el) => parseFloat(el.style.getPropertyValue('--beam-near')))).toBeLessThan(0.1);
});

test('footer: fills its width, brand first and wider, columns named by their headings', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoDoc(page, 'footer');
  const f = page.locator('#ft-basic .footer');
  /* no fixed cap: the columns and legal line span the footer's content box */
  const fill = await f.evaluate((el) => {
    const cs = getComputedStyle(el);
    const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return [el.querySelector('.footer-columns'), el.querySelector('.footer-legal')]
      .map((c) => [getComputedStyle(c).maxWidth, Math.abs(c.getBoundingClientRect().width - inner) < 1]);
  });
  expect(fill).toEqual([['none', true], ['none', true]]);
  /* the brand and three columns share one row, the brand the widest */
  const boxes = await f.locator('.footer-brand, .footer-col').evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return { top: Math.round(r.top), width: r.width };
  }));
  expect(new Set(boxes.map((b) => b.top)).size).toBe(1);
  expect(boxes[0].width).toBeGreaterThan(boxes[1].width);
  /* each nav takes its name from its real heading */
  for (const name of ['Orders', 'Help', 'Company']) {
    await expect(f.getByRole('navigation', { name })).toBeVisible();
    await expect(f.getByRole('heading', { name, level: 2 })).toBeVisible();
  }
  /* the split legal line: copyright at the start, links at the end */
  const legal = await f.locator('.footer-legal').evaluate((el) => {
    const r = el.getBoundingClientRect();
    const links = el.querySelector('.footer-legal-links').getBoundingClientRect();
    const first = el.firstElementChild.getBoundingClientRect();
    return [Math.abs(first.left - r.left) < 1, Math.abs(links.right - r.right) < 1];
  });
  expect(legal).toEqual([true, true]);
  /* --footer-max-width centers the content at that width */
  const capped = await f.evaluate((el) => {
    el.style.setProperty('--footer-max-width', '30rem');
    const c = el.querySelector('.footer-columns').getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const out = [Math.round(c.width), Math.round(c.left - r.left) === Math.round(r.right - c.right)];
    el.style.removeProperty('--footer-max-width');
    return out;
  });
  expect(capped).toEqual([480, true]);
});

test('footer: two columns side by side on a phone, and a legal line alone drops its rule', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await gotoDoc(page, 'footer');
  const f = page.locator('#ft-basic .footer');
  const tops = await f.locator('.footer-col').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops[0]).toBe(tops[1]);
  expect(tops[2]).toBeGreaterThan(tops[0]);
  /* the brand takes a row of its own */
  const brand = await f.evaluate((el) => {
    const b = el.querySelector('.footer-brand').getBoundingClientRect();
    const c = el.querySelector('.footer-columns').getBoundingClientRect();
    return Math.abs(b.width - c.width) < 1;
  });
  expect(brand).toBe(true);
  const alone = page.locator('#ft-legal .footer-legal');
  await expect(alone).toHaveCSS('border-top-width', '0px');
  await expect(alone).toHaveCSS('padding-top', '0px');
  await expect(alone).toHaveCSS('margin-top', '0px');
  const pad = await page.locator('#ft-legal .footer').evaluate((el) => [getComputedStyle(el).paddingTop, getComputedStyle(el).paddingBottom]);
  expect(pad[0]).toBe(pad[1]);
});

test('footer: a quiet footer has no band, a line inset from the edges and a centered legal line', async ({ page }) => {
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await gotoDoc(page, 'footer');
    const quiet = page.locator('#ft-quiet .footer').first();
    const box = await quiet.evaluate((el) => {
      const cs = getComputedStyle(el);
      const legal = el.querySelector('.footer-legal').getBoundingClientRect();
      const parts = [...el.querySelectorAll('.footer-legal > span, .footer-legal-links > *')].map((e) => e.getBoundingClientRect());
      const rows = new Map();
      for (const r of parts) {
        const key = Math.round(r.top);
        const row = rows.get(key) || { left: Infinity, right: -Infinity };
        rows.set(key, { left: Math.min(row.left, r.left), right: Math.max(row.right, r.right) });
      }
      return {
        bg: cs.backgroundColor, line: cs.borderTopWidth,
        ml: parseFloat(cs.marginLeft), mr: parseFloat(cs.marginRight),
        /* every row of the legal line has equal space on each side */
        off: Math.max(...[...rows.values()].map((r) => Math.abs((r.left - legal.left) - (legal.right - r.right)))),
        rows: rows.size,
      };
    });
    expect(box.bg).toBe('rgba(0, 0, 0, 0)');
    expect(box.line).toBe('1px');
    expect(box.ml).toBeGreaterThanOrEqual(16);
    expect(box.ml).toBe(box.mr);
    expect(box.off).toBeLessThan(2);
    /* one row on a wide screen; on a phone the copyright and the links wrap
       onto rows of their own, each still centered */
    if (width === 1440) expect(box.rows).toBe(1);
    else expect(box.rows).toBeGreaterThan(1);
    await expect(page.locator('#ft-quiet .footer-borderless')).toHaveCSS('border-top-width', '0px');
  }
});

test('page header: a wrapped meta line starts with a fact, and every dot sits in a gap', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await gotoDoc(page, 'page-header');
  const r = await page.locator('#ph-meta-line').evaluate((meta) => {
    const m = meta.getBoundingClientRect();
    const items = [...meta.children];
    const out = { clip: getComputedStyle(meta).overflowX, starts: 0, outside: [], gaps: [] };
    items.forEach((el, i) => {
      const before = getComputedStyle(el, '::before');
      if (!before.content.includes('·')) return;
      const box = el.getBoundingClientRect();
      /* the dot is centered in a box as wide as the gap, just before the item */
      const center = box.left - parseFloat(before.width) / 2;
      const prev = items[i - 1].getBoundingClientRect();
      if (Math.round(prev.top) !== Math.round(box.top)) {
        out.starts++;
        if (!(center + 2 < m.left)) out.outside.push(el.textContent);
      } else if (!(center > prev.right && center < box.left)) out.gaps.push(el.textContent);
    });
    return out;
  });
  expect(r.clip).toBe('clip');
  expect(r.starts).toBeGreaterThan(0);
  expect(r.outside, 'dots left visible at the start of a line').toEqual([]);
  expect(r.gaps, 'dots outside the gap before their fact').toEqual([]);
});

test('page header: the title scales with its width, and a knob fixes it', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await gotoDoc(page, 'page-header');
  const sizes = await page.evaluate(() => {
    const px = (el) => parseFloat(getComputedStyle(el).fontSize);
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const wide = document.querySelector('#ph-actions .stack-lg > .page-header .page-header-title');
    const narrow = document.querySelector('#ph-phone .page-header-title');
    const before = { wide: px(wide), narrow: px(narrow) };
    narrow.style.setProperty('--page-header-title-size', '2rem');
    return { ...before, fixed: px(narrow), xl: root * 1.25, xxxl: root * 1.875 };
  });
  expect(Math.abs(sizes.narrow - sizes.xl)).toBeLessThan(0.5);
  expect(sizes.wide).toBeGreaterThan(sizes.narrow + 2);
  expect(sizes.wide).toBeLessThanOrEqual(sizes.xxxl + 0.5);
  expect(sizes.fixed).toBeCloseTo(sizes.xl / 1.25 * 2, 0);
});

test('page header: the page is CSS only and leaves the menu reference to Action Menu', async ({ page }) => {
  await gotoDoc(page, 'page-header');
  await expect(page.locator('.doc-requires .badge')).toHaveText('CSS only');
  await expect(page.locator('[id^="page-header-js"]')).toHaveCount(0);
  await expect(page.locator('.doc-package')).toContainText('In core.');
  await expect(page.locator('.doc-package')).not.toContainText('Some variants');
});

test('docs: a flush preview rounds its demo into the bottom corners of the card', async ({ page }) => {
  await gotoDoc(page, 'footer');
  const r = await page.locator('#ft-basic .doc-preview-flush > :last-child').evaluate((el) => {
    const card = parseFloat(getComputedStyle(el.closest('.doc-example')).borderBottomLeftRadius);
    const cs = getComputedStyle(el);
    return { card, left: parseFloat(cs.borderBottomLeftRadius), right: parseFloat(cs.borderBottomRightRadius), top: parseFloat(cs.borderTopLeftRadius) };
  });
  expect(r.card).toBeGreaterThan(0);
  expect(r.left).toBe(r.card - 1);
  expect(r.right).toBe(r.card - 1);
  expect(r.top).toBe(0);
});

test('docs — border beam paints a ring behind the box and never blocks clicks', async ({ page }) => {
  await gotoDoc(page, 'border-beam');
  const beam = page.locator('#beam-basic .beam');
  const style = await beam.evaluate((el) => {
    const cs = getComputedStyle(el, '::before');
    return { bg: cs.backgroundImage, pointer: cs.pointerEvents, z: cs.zIndex };
  });
  expect(style.bg).toContain('conic-gradient');
  expect(style.pointer).toBe('none'); /* decoration must not swallow a click */
  expect(style.z).toBe('-1');
  /* the tuning custom properties reach the gradient */
  const tuned = await page.locator('#beam-tuning .beam').first().evaluate(
    (el) => getComputedStyle(el, '::before').animationDuration);
  expect(tuned).toBe('2.5s');
});

test('docs — border beam: two-color gradient and the full ring', async ({ page }) => {
  await gotoDoc(page, 'border-beam');
  const bg = (sel) => page.locator(sel).first().evaluate(
    (el) => getComputedStyle(el, '::before').backgroundImage);
  /* one color: the beam fades up out of nothing and stays that color, so
     the two solid stops are the same */
  const plain = await bg('#beam-basic .beam');
  const plainStops = plain.match(/rgba?\([^)]*\)/g).filter((c) => !/, ?0\)$/.test(c));
  expect(new Set(plainStops).size).toBe(1);
  /* two colors: --beam-color-end gives the light a gradient along its length */
  const grad = await bg('#beam-gradient .beam');
  const gradStops = grad.match(/rgba?\([^)]*\)/g).filter((c) => !/, ?0\)$/.test(c));
  expect(new Set(gradStops).size).toBe(2);
  /* the ring drops the transparent gap entirely and returns to its first
     color, so the seam is invisible */
  const ring = await bg('#beam-ring .beam-ring');
  expect(ring).toContain('conic-gradient');
  expect(ring).not.toContain('transparent');
  expect(ring).not.toMatch(/, ?0\)/);
  const ringStops = ring.match(/rgba?\([^)]*\)/g);
  expect(ringStops.length).toBe(3);
  expect(ringStops[0]).toBe(ringStops[2]);
});

test('docs — border beam: reduced motion holds it still, from the system or the motion switch, and Full keeps it moving', async ({ page }) => {
  await gotoDoc(page, 'border-beam');
  const look = () => page.locator('#beam-basic .beam').evaluate((el) => {
    const cs = getComputedStyle(el, '::before');
    return { name: cs.animationName, light: cs.backgroundImage.split('(')[0] };
  });
  expect(await look()).toEqual({ name: 'beam-spin', light: 'conic-gradient' });
  /* the switch's Reduced: a soft still edge, not a comet frozen mid-lap */
  await page.evaluate(() => document.documentElement.setAttribute('data-motion', 'reduced'));
  expect(await look()).toEqual({ name: 'none', light: 'linear-gradient' });
  /* the system asks for less motion, but the person chose Full */
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => document.documentElement.setAttribute('data-motion', 'full'));
  expect(await look()).toEqual({ name: 'beam-spin', light: 'conic-gradient' });
  await page.evaluate(() => document.documentElement.removeAttribute('data-motion'));
  expect(await look()).toEqual({ name: 'none', light: 'linear-gradient' });
});

test('docs — border beam: .beam-static holds still, .beam-glow blooms outside the box only, and a reviewed panel settles', async ({ page }) => {
  await gotoDoc(page, 'border-beam');
  const still = await page.locator('#beam-static .beam-static').first().evaluate((el) => getComputedStyle(el, '::before').animationName);
  expect(still).toBe('none');
  const glow = await page.locator('#beam-glow .beam-glow').first().evaluate((el) => {
    const after = getComputedStyle(el, '::after');
    const before = getComputedStyle(el, '::before');
    return { filter: after.filter, z: after.zIndex, pointer: after.pointerEvents, fill: before.backgroundImage.startsWith('linear-gradient'), clip: before.backgroundClip };
  });
  /* a blurred copy behind the edge; the edge fills the inside so the bloom shows only outside */
  expect(glow).toEqual({ filter: 'blur(12px)', z: '-2', pointer: 'none', fill: true, clip: 'padding-box, border-box' });
  const box = page.locator('#beam-settle');
  await page.locator('#beam-settle-btn').click();
  await expect(box).toHaveClass(/beam-static/);
  await expect(page.locator('#beam-settle-btn')).toHaveAttribute('aria-pressed', 'true');
});

test('docs — border beam: the variants hold still until pointed at, so one beam moves at a time', async ({ page }) => {
  await gotoDoc(page, 'border-beam');
  const card = page.locator('#beam-tuning .beam').first();
  const state = () => card.evaluate((el) => getComputedStyle(el, '::before').animationPlayState);
  expect(await state()).toBe('paused');
  await card.hover();
  expect(await state()).toBe('running');
});

test('docs — border beam: data-beam-follow turns the light toward the pointer and glows as it nears', async ({ page }) => {
  await gotoDoc(page, 'border-beam');
  const card = page.locator('#beam-follow [data-beam-follow]').first();
  await card.scrollIntoViewIfNeeded();
  const r = await card.boundingBox();
  /* within two degrees: a box's center and the pointer can sit on fractions
     of a pixel, which moves the angle by a degree or so in WebKit and Firefox */
  const read = () => card.evaluate((el) => ({
    aim: Math.round(parseFloat(el.style.getPropertyValue('--beam-aim'))),
    near: Math.round(parseFloat(el.style.getPropertyValue('--beam-near')) * 100) / 100,
  }));
  /* to the right of the box: 90 degrees, and close */
  await page.mouse.move(r.x + r.width + 40, r.y + r.height / 2, { steps: 4 });
  await expect.poll(async () => Math.abs((await read()).aim - 90)).toBeLessThanOrEqual(2);
  expect((await read()).near).toBeCloseTo(0.75, 1);
  /* below it: the light takes the short way round, to 180 */
  await page.mouse.move(r.x + r.width / 2, r.y + r.height + 20, { steps: 4 });
  await expect.poll(async () => Math.abs((await read()).aim - 180)).toBeLessThanOrEqual(2);
  /* far away: dim, and the glow gone */
  await page.mouse.move(r.x + r.width / 2, r.y - 400, { steps: 4 });
  await expect.poll(async () => (await read()).near).toBe(0);
  await expect.poll(() => card.evaluate((el) => getComputedStyle(el, '::after').opacity)).toBe('0');
});

test('docs — generated JavaScript reference: coverage, content, highlighting', async ({ page }) => {
  /* the reference is read out of webzicon-ui.js at build time, so these
     assertions are really about the generator not silently emptying out */
  await gotoDoc(page, 'pin-input');
  const section = page.locator('#pin-input-js-api');
  await expect(section).toBeVisible();
  await expect(section.locator('.doc-subsection-title')).toHaveText('WebziconUI.pinInput');
  const sample = section.locator('pre').first();
  await expect(sample).toContainText("document.querySelector('[data-pin]')");
  await expect(sample).toContainText('WebziconUI.pinInput.init(el)');
  await expect(sample).toContainText('el.wzPin.set(text)');       /* instance methods keep their parameters */
  await expect(sample).toContainText('webzicon:pin-complete');
  await expect(sample).toContainText('event.detail.complete');
  /* the sample is highlighted as JavaScript, not markup */
  await expect(sample).toHaveAttribute('data-code-language', 'javascript');
  expect(await sample.locator('.hl-keyword').count()).toBeGreaterThan(0);
  /* attributes are split into options and library-written state, and every
     row carries a description rather than a bare name */
  const rows = section.locator('.doc-prop-table').first().locator('tbody tr');
  await expect(rows.filter({ hasText: 'data-pin-type' })).toContainText('letters');
  await expect(rows.filter({ hasText: 'data-complete' })).toContainText('State');
  expect(await section.locator('.doc-api-todo').count()).toBe(0);
  /* events table names the payload */
  const events = section.locator('.doc-prop-table').nth(1).locator('tbody tr');
  await expect(events.filter({ hasText: 'webzicon:pin-change' })).toContainText('value');

  /* a page whose API was previously invisible now documents it */
  await gotoDoc(page, 'tabs');
  await expect(page.locator('#tabs-js-api pre').filter({ hasText: 'WebziconUI.tabs.activate(btn)' })).toHaveCount(1);

  /* a component with no namespace of its own still gets an entry */
  await gotoDoc(page, 'tables');
  const tableApi = page.locator('#tables-js-api');
  const titles = await tableApi.locator('.doc-subsection-title').allTextContents();
  expect(titles).toContain('WebziconUI.table');
  expect(titles).toContain('data-row-nav');
  await expect(tableApi).toContainText('webzicon:row-activate');

  /* the reference joins the page TOC like any other section */
  await gotoDoc(page, 'pin-input');
  await expect(page.locator('.doc-toc a', { hasText: 'JavaScript reference' })).toHaveCount(1);
});

test('docs — example views: Preview / HTML / JS track tabs, each view at its own height, copy follows', async ({ page }) => {
  await gotoDoc(page, 'rating');
  const example = page.locator('.doc-example').first();
  const view = example.locator('.doc-example-view');
  const option = (label) => view.locator('.tab-btn', { hasText: label });
  const radio = (value) => view.locator(`.tab-btn[data-view="${value}"]`);
  const preview = example.locator('.doc-example-preview');
  const htmlPane = example.locator('pre[data-panel="html"]');
  const jsPane = example.locator('pre[data-panel="js"]');
  const code = example.locator('.doc-example-code');

  /* a tab list of three track tabs, starting on the preview; each tab
     names the panel it shows, and each panel is named by its tab */
  await expect(view).toHaveAttribute('role', 'tablist');
  await expect(view).toHaveClass(/tab-nav-track/);
  await expect(view.locator('[role="tab"]')).toHaveCount(3);
  await expect(radio('preview')).toHaveAttribute('aria-selected', 'true');
  for (const v of ['preview', 'html', 'js']) {
    const tab = radio(v);
    const panel = page.locator('#' + (await tab.getAttribute('aria-controls')));
    await expect(panel).toHaveAttribute('role', 'tabpanel');
    await expect(panel).toHaveAttribute('aria-labelledby', await tab.getAttribute('id'));
  }
  await expect(preview).toBeVisible();
  await expect(code).toBeHidden();
  const startHeight = await preview.evaluate((el) => el.offsetHeight);

  /* HTML replaces the preview with the markup */
  await option('HTML').click();
  await expect(radio('html')).toHaveAttribute('aria-selected', 'true');
  await expect(preview).toBeHidden();
  await expect(htmlPane).toBeVisible();
  await expect(jsPane).toBeHidden();

  /* the arrow keys move along the strip and show each panel, as in any tabs;
     the strip is one tab stop */
  await radio('html').press('ArrowRight');
  await expect(radio('js')).toHaveAttribute('aria-selected', 'true');
  await expect(radio('js')).toBeFocused();
  expect(await view.locator('[role="tab"]').evaluateAll((ts) => ts.map((t) => t.tabIndex))).toEqual([-1, -1, 0]);
  await expect(jsPane).toBeVisible();
  await expect(htmlPane).toBeHidden();

  /* the JS panel carries the page's real wiring, highlighted as JavaScript */
  await expect(jsPane).toHaveAttribute('data-code-language', 'javascript');
  await expect(jsPane).toContainText("addEventListener('webzicon:rating-change'");
  expect(await jsPane.locator('.hl-keyword').count()).toBeGreaterThan(0);

  /* copy targets whatever is on screen, not always the markup */
  const copy = code.locator('.copy-btn');
  expect(await copy.getAttribute('data-copy-target')).toBe('#' + (await jsPane.getAttribute('id')));
  await option('HTML').click();
  expect(await copy.getAttribute('data-copy-target')).toBe('#' + (await htmlPane.getAttribute('id')));

  /* back on the preview, the card takes the preview's own height again */
  await option('Preview').click();
  await expect(preview).toBeVisible();
  const backHeight = await preview.evaluate((el) => el.offsetHeight);
  expect(Math.abs(backHeight - startHeight)).toBeLessThanOrEqual(1);

  /* a page whose demo is driven entirely from script still gets its real
     code, not a generated approximation */
  await gotoDoc(page, 'charts');
  const chartJs = page.locator('.doc-example pre[data-panel="js"]').first();
  await expect(chartJs).toContainText('WebziconUI.chart.donut(');
  await expect(chartJs).toContainText('centerText');

  /* a CSS-only page offers no JS view at all, and a code-only block has no
     switch but still its copy button */
  await gotoDoc(page, 'breadcrumb');
  expect(await page.locator('.doc-example-view [data-view="js"]').count()).toBe(0);
  await gotoDoc(page, 'install');
  const codeOnly = page.locator('.doc-example:not(:has(.doc-example-preview))').first();
  await expect(codeOnly.locator('.doc-example-view')).toHaveCount(0);
  await expect(codeOnly.locator('.doc-copy')).toBeVisible();
});

test('docs — generated anatomy: structure, counts, descriptions', async ({ page }) => {
  await gotoDoc(page, 'cards');
  const anatomy = page.locator('#cards-anatomy');
  await expect(anatomy).toBeVisible();
  /* the tree is read out of the example on the page, so it nests the way
     the component does */
  const root = anatomy.locator('.anatomy-tree > li').first();
  await expect(root.locator('> .anatomy-part code')).toHaveText('<div class="card">');
  await expect(root.locator('.anatomy-tree .anatomy-part code').first()).toHaveText('<div class="card-header">');
  /* every part carries a description rather than a bare class name */
  expect(await anatomy.locator('.doc-api-todo').count()).toBe(0);
  const rows = anatomy.locator('.anatomy-part');
  expect(await rows.count()).toBeGreaterThan(4);
  await expect(rows.first().locator('.anatomy-role')).toContainText('card container');

  /* it is a reference, not a control: nothing in it is focusable, so it
     adds no tab stops to a page that already has plenty */
  expect(await anatomy.locator('button, a, [tabindex]').count()).toBe(0);

  /* a repeated part is collapsed with a count rather than listed five times */
  await gotoDoc(page, 'rating');
  const star = page.locator('#rating-anatomy .anatomy-part', { hasText: 'rating-star' }).first();
  await expect(star.locator('.anatomy-count')).toHaveText('×5');
  /* the native control the library builds on is part of the anatomy */
  await expect(page.locator('#rating-anatomy')).toContainText('type="radio"');

  /* layout helpers are scaffolding, not component structure */
  await expect(page.locator('#rating-anatomy')).not.toContainText('class="stack"');

  /* it joins the page TOC like any other section */
  await expect(page.locator('.doc-toc a', { hasText: 'Anatomy' })).toHaveCount(1);
});

test('docs — the shell contains its own scrolling; the document never scrolls', async ({ page }) => {
  /* A scroll container that is not a containing block lets absolutely
     positioned descendants resolve against the page instead. One .sr-only
     label far down the Inputs page grew the document itself, and focusing
     the page heading after an SPA navigation then scrolled the whole shell
     up behind its own fixed header. */
  for (const slug of ['inputs', 'cards', 'tables', 'accordion', 'toolbar']) {
    await gotoDoc(page, slug);
    const metrics = await page.evaluate(() => ({
      overflow: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      scrolled: window.scrollY,
      headerTop: document.querySelector('.shell-header').getBoundingClientRect().top,
    }));
    expect(metrics.overflow, `${slug} grew the document`).toBeLessThanOrEqual(0);
    expect(metrics.scrolled, `${slug} scrolled the document`).toBe(0);
    expect(metrics.headerTop, `${slug} moved the shell header`).toBe(0);
  }
  /* the workspace is where the scrolling belongs, and it is a containing
     block so nothing inside can escape it */
  const shell = await page.evaluate(() => {
    const pick = (sel) => {
      const cs = getComputedStyle(document.querySelector(sel));
      return { position: cs.position, overflowY: cs.overflowY };
    };
    return { workspace: pick('.shell-workspace'), left: pick('.shell-left') };
  });
  expect(shell.workspace.overflowY).toBe('auto');
  expect(shell.workspace.position).toBe('relative');
  expect(shell.left.position).toBe('relative');
});

test('docs — every select is themed by default, .form-select-native opts out, and it degrades to the native control', async ({ page }) => {
  await gotoDoc(page, 'select');
  const plain = page.locator('#doc-sel-plain');
  const rich = page.locator('#doc-sel-rich');
  /* both are real selects with the same options — the class only changes
     who draws the list */
  await expect(plain).toHaveJSProperty('tagName', 'SELECT');
  await expect(rich).toHaveJSProperty('tagName', 'SELECT');
  expect(await rich.evaluate((el) => el.options.length)).toBe(4);
  expect(await rich.inputValue()).toBe('Harrisburg');

  const supported = await page.evaluate(() => CSS.supports('appearance', 'base-select'));
  const styles = await page.evaluate(() => {
    const cs = (id, pe) => getComputedStyle(document.getElementById(id), pe);
    return {
      plainAppearance: cs('doc-sel-plain').appearance,
      richAppearance: cs('doc-sel-rich').appearance,
      picker: cs('doc-sel-rich', '::picker(select)').backgroundColor,
      optionTransform: getComputedStyle(document.querySelector('#doc-sel-rich option')).textTransform,
    };
  });
  /* the one marked .form-select-native keeps the operating system's list
     either way; since 11/30/2026 every other .form-select is themed */
  expect(styles.plainAppearance).not.toBe('base-select');
  if (supported) {
    expect(styles.richAppearance).toBe('base-select');
    expect(styles.picker).toMatch(/^rgb/);
    /* options are children of optgroup; they must not inherit its uppercase
       group-label styling */
    expect(styles.optionTransform).toBe('none');
  }

  if (supported) {
    /* the control must lay out as a row: the shared form rule makes a select
       display:block, which left the value and the picker icon stacked */
    const layout = await page.evaluate(() => {
      const b = (id) => document.getElementById(id).getBoundingClientRect();
      const rich = document.getElementById('doc-sel-rich');
      const cs = getComputedStyle(rich);
      const px = (v) => parseFloat(v) || 0;
      return {
        display: cs.display,
        richH: Math.round(b('doc-sel-rich').height),
        /* what one line of text in this box should measure */
        oneLine: Math.round(px(cs.borderTopWidth) + px(cs.paddingTop) + px(cs.lineHeight)
          + px(cs.paddingBottom) + px(cs.borderBottomWidth)),
        nativeW: Math.round(b('doc-sel-plain').width),
        richW: Math.round(b('doc-sel-rich').width),
        icon: getComputedStyle(rich, '::picker-icon').maskImage,
      };
    });
    expect(layout.display).toBe('flex');
    /* Exactly one line tall. Compared against its own box rather than
       against the native select: a native one computes line-height `normal`,
       which the UA resolves from the platform's font metrics, so the two are
       43px each on Windows and 40 against 43 on Linux. Ours is the
       deterministic one. When this regressed the value and the icon stacked,
       which measured 59px against 43. */
    expect(layout.richH).toBe(layout.oneLine);
    expect(layout.richW).toBe(layout.nativeW); /* the demo compares like with like */
    /* the UA disclosure triangle is replaced by the library's own chevron */
    expect(layout.icon).toContain('svg');
  }

  /* the combobox page points at it, since it is now the simpler answer for
     a list that only needed to match the page */
  await gotoDoc(page, 'autocomplete');
  await expect(page.locator('.doc-callout', { hasText: "draws the library's own themed list" })).toHaveCount(1);
});


/* ----------  Accent contrast  ---------- */
/* Accents are generated from tokens/accents.json, so the ratios they produce
   are a consequence of the step map rather than of anything anybody looked
   at. These assert the pairs that carry a requirement, for every accent in
   every theme, resolving the values from the real stylesheet rather than
   recomputing them -- which is what makes a bad step map fail here instead
   of shipping. axe cannot cover this: it only sees the accent the page
   happens to be wearing. */

const accentConfig = JSON.parse(readFileSync(new URL('../tokens/accents.json', import.meta.url), 'utf8'));
const accentNames = Object.keys(accentConfig.accents);

function relativeLuminance([r, g, b]) {
  const c = [r, g, b].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

for (const theme of ['light', 'dark', 'high-contrast']) {
  for (const accent of accentNames) {
    test(`accent ${accent} — ${theme} — contrast`, async ({ page }) => {
      await gotoDoc(page, 'themes');
      await page.evaluate(([t, a]) => {
        window.WebziconTheme.set(t);
        window.WebziconTheme.setAccent(a);
      }, [theme, accent]);

      /* Paint the tokens onto real elements and read back what the browser
         computed, so color-mix() and var() indirection are resolved the same
         way they will be on a consumer's page. */
      const samples = await page.evaluate(() => {
        const probe = (bg, fg) => {
          const outer = document.createElement('div');
          outer.style.background = bg;
          const inner = document.createElement('span');
          inner.style.color = fg;
          inner.textContent = 'x';
          outer.appendChild(inner);
          document.body.appendChild(outer);
          const read = [getComputedStyle(outer).backgroundColor, getComputedStyle(inner).color];
          outer.remove();
          return read;
        };
        const surface = probe('var(--surface)', 'var(--text)')[0];
        return {
          surface,
          pairs: {
            onPrimary: probe('var(--color-primary)', 'var(--color-primary-contrast)'),
            primaryText: probe('var(--surface)', 'var(--color-primary-text)'),
            soft: probe('var(--color-primary-soft)', 'var(--color-primary-soft-text)'),
          },
        };
      });

      /* rgb()/rgba() -> [r, g, b, a]; alpha defaults to 1 when absent. */
      const parse = (css) => {
        const n = css.match(/[\d.]+/g).map(Number);
        return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
      };

      /* The soft tint is translucent in dark mode, so composite it over the
         surface before measuring: the ratio the eye actually gets, not the
         flattering one the color value on its own would claim. */
      const surface = parse(samples.surface);
      const flatten = (c) => (c[3] === 1 ? c : [0, 1, 2].map((i) => c[i] * c[3] + surface[i] * (1 - c[3])));
      const target = theme === 'high-contrast' ? 7 : 4.5;

      for (const [name, [bg, fg]] of Object.entries(samples.pairs)) {
        const ratio = contrastRatio(flatten(parse(bg)), flatten(parse(fg)));
        expect(ratio, `${accent}/${theme} ${name} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(target);
      }
    });
  }
}

test('accents are orthogonal to themes', async ({ page }) => {
  await gotoDoc(page, 'themes');
  /* The light accent block and the dark theme block have equal specificity
     and the accents come last in the file, so without the :where() guard the
     light accent would win inside the dark theme. indigo separates them:
     its hover is one step darker in light and one step lighter in dark. */
  const read = async (theme, accent) => page.evaluate(([t, a]) => {
    window.WebziconTheme.set(t);
    window.WebziconTheme.setAccent(a);
    const el = document.createElement('div');
    el.style.color = 'var(--color-primary-hover)';
    document.body.appendChild(el);
    const v = getComputedStyle(el).color;
    el.remove();
    return v;
  }, [theme, accent]);

  const lightHover = await read('light', 'indigo');
  const darkHover = await read('dark', 'indigo');
  expect(lightHover).not.toBe(darkHover);

  /* And the accent survives a theme change, because they are stored apart. */
  await page.evaluate(() => window.WebziconTheme.set('high-contrast'));
  expect(await page.evaluate(() => window.WebziconTheme.currentAccent())).toBe('indigo');
});

test('the theme generator only emits blocks that pass', async ({ page }) => {
  await gotoDoc(page, 'theme-generator');
  const root = page.locator('[data-theme-generator]');
  await root.waitFor();

  /* A colour that already conforms is emitted unchanged and raises no
     warning; a very light one is darkened until it does, and says so. */
  const check = async (hex) => {
    await page.evaluate((c) => {
      const input = document.querySelector('[data-gen-color]');
      input.value = c;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, hex);
    return page.evaluate(() => ({
      warned: getComputedStyle(document.querySelector('[data-gen-warning]')).display !== 'none',
      fails: document.querySelector('[data-gen-checks]').textContent.includes('fails'),
      primary: (document.querySelector('[data-gen-output]').textContent
        .match(/--color-primary:\s*(#[0-9a-f]{6})/) || [])[1],
    }));
  };

  const conforming = await check('#7c3aed');
  expect(conforming.fails).toBe(false);
  expect(conforming.warned).toBe(false);
  expect(conforming.primary).toBe('#7c3aed');

  const tooLight = await check('#ffff00');
  expect(tooLight.fails).toBe(false);
  expect(tooLight.warned).toBe(true);
  expect(tooLight.primary).not.toBe('#ffff00');

  /* The output scrolls horizontally -- the generated selector is long -- so
     it has to be reachable by keyboard. Asserted directly rather than left to
     axe, which only flags it on platforms whose font metrics make the text
     actually overflow: it passed locally and failed on Linux CI. */
  const out = page.locator('[data-gen-output]');
  await expect(out).toHaveAttribute('tabindex', '0');
  await expect(out).toHaveAccessibleName('The CSS, for all three themes');
});


/* ----------  Theming pages  ---------- */

test('a theme works on a container, and the comparison follows the accent', async ({ page }) => {
  await gotoDoc(page, 'themes');
  await page.evaluate(() => { window.WebziconTheme.set('dark'); window.WebziconTheme.setAccent('blue'); });
  /* a light box inside the dark page paints the light surface and reads light text */
  const light = page.locator('#doc-theme-compare [data-theme="light"]');
  const colors = await light.evaluate((box) => {
    const cs = getComputedStyle(box);
    return { bg: cs.backgroundColor, text: cs.color, scheme: cs.colorScheme };
  });
  expect(colors.bg).toBe('rgb(255, 255, 255)');
  expect(colors.scheme).toBe('light');
  const pageBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(pageBg).not.toBe('rgb(255, 255, 255)');
  /* the boxes take the page's accent, the light one included */
  await page.locator('#th-accents [data-doc-accent="teal"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'teal');
  /* read the token, not the button's fill, which is still fading when the accent changes */
  const fills = await page.locator('#doc-theme-compare [data-theme]').evaluateAll((boxes) =>
    boxes.map((b) => b.getAttribute('data-accent') + ' ' + getComputedStyle(b).getPropertyValue('--color-primary').trim()));
  expect(fills[0]).toBe('teal #0f766e');
  expect(fills.every((f) => f.startsWith('teal'))).toBe(true);
  /* the in-page swatches carry no inline handlers */
  expect(await page.locator('#th-accents [onclick]').count()).toBe(0);
  await page.evaluate(() => { window.WebziconTheme.setAccent('blue'); window.WebziconTheme.set('system'); });
});

test('the theme picker offers System and follows other controls', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoDoc(page, 'themes');
  await page.evaluate(() => window.WebziconTheme.set('system'));
  const picker = page.locator('#doc-themepick');
  await expect(picker).toHaveValue('system');
  await page.locator('#th-switch [data-theme-switch]').getByRole('radio', { name: 'Dark' }).check();
  await expect(picker).toHaveValue('dark');
  await picker.selectOption('system');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light'); /* theme.js writes light too */
  expect(await page.evaluate(() => window.WebziconTheme.preference())).toBe('system');
});

test('the staggered entry replays', async ({ page }) => {
  await gotoDoc(page, 'themes');
  const cards = page.locator('#doc-enter-list .card');
  await expect(cards).toHaveCount(3);
  await page.locator('#doc-enter-replay').click();
  await expect(cards.first()).toHaveClass(/\benter\b/);
  const delays = await cards.evaluateAll((c) => c.map((x) => getComputedStyle(x).getPropertyValue('--enter-delay').trim()));
  expect(delays).toEqual(['0ms', '60ms', '120ms']);
});

test('the theme generator checks its fields and previews in the real theme', async ({ page }) => {
  await gotoDoc(page, 'theme-generator');
  const out = page.locator('#tg-output');
  /* it opens on the Iris quick pick, color and name alike */
  await expect(page.locator('#tg-color')).toHaveValue(await page.locator('[data-gen-name="iris"]').getAttribute('data-gen-pick'));
  await expect(page.locator('#tg-name')).toHaveValue('iris');
  await expect(out).toContainText('[data-accent="iris"]');
  /* a name that would break the selector is refused, and the last good one kept */
  await page.locator('#tg-name').fill('My Brand"]');
  await expect(page.locator('#tg-name')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#tg-name-error')).not.toBeEmpty();
  await expect(out).toContainText('[data-accent="iris"]');
  await expect(out).not.toContainText('My Brand');
  /* a built-in accent name is accepted with a warning, not an error */
  await page.locator('#tg-name').fill('teal');
  await expect(page.locator('#tg-name-warning')).toContainText('teal is a built-in accent');
  await expect(page.locator('#tg-name')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(out).toContainText('[data-accent="teal"]');
  await page.locator('#tg-name').fill('harbor');
  await expect(out).toContainText('[data-accent="harbor"]');
  await expect(page.locator('#tg-name-warning')).toBeEmpty();
  /* no quick pick uses a built-in accent's name */
  const builtIns = await page.evaluate(() => window.WebziconTheme.accents);
  const pickNames = await page.locator('[data-gen-pick]').evaluateAll((p) => p.map((x) => x.dataset.genName));
  expect(pickNames).toContain('iris');
  for (const name of pickNames) expect(builtIns).not.toContain(name);
  /* a half-typed hex says so and keeps the last color */
  await page.locator('#tg-color').fill('#12');
  await expect(page.locator('#tg-color-error')).not.toBeEmpty();
  await expect(out).toContainText('--color-primary:');
  /* a quick pick sets both fields, and Sunflower has to drift */
  await page.locator('[data-gen-pick="#facc15"]').click();
  await expect(page.locator('#tg-color')).toHaveValue('#facc15');
  await expect(page.locator('#tg-name')).toHaveValue('sunflower');
  await expect(page.locator('#tg-color-error')).toBeEmpty();
  await expect(page.locator('[data-gen-warning]')).toBeVisible();
  /* the preview is the theme itself on a container */
  await page.locator('label', { has: page.locator('input[name="tg-mode"][value="dark"]') }).click();
  const preview = page.locator('[data-gen-preview]');
  await expect(preview).toHaveAttribute('data-theme', 'dark');
  expect(await preview.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(31, 41, 55)');
  /* the light block answers to a light container too */
  await expect(out).toContainText('[data-theme="light"]');
  await expect(page.locator('[data-copy-target="#tg-output"]')).toBeVisible();
});

test('the styles page compares the four and its corner picker labels each class', async ({ page }) => {
  await gotoDoc(page, 'styles');
  await page.locator('[data-doc-style="soft"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-style', 'soft');
  await expect(page.locator('[data-doc-style="soft"] input')).toBeChecked();
  /* each comparison box keeps its own style whatever the page is set to */
  const radii = await page.locator('.doc-style-compare .card').evaluateAll((c) => c.map((x) => getComputedStyle(x).borderRadius));
  expect(new Set(radii).size).toBe(4);
  expect(radii[3]).toBe('0px');
  await page.locator('[data-doc-style="default"]').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-style', /./);
  /* the corner picker puts one class on four components and names it under each */
  await page.locator('label', { has: page.locator('input[name="doc-corner"][value="corner-full"]') }).click();
  await expect(page.locator('[data-corner-tag]').first()).toHaveText('btn btn-primary corner-full');
  await expect(page.locator('[data-corner-tag]').last()).toHaveText('card corner-full');
  await expect(page.locator('#doc-corner-meaning')).toContainText('corner-full');
  /* the generated anatomy is off: the page has no component of its own */
  await expect(page.locator('#styles-anatomy')).toHaveCount(0);
});

test('design tokens: swatches per theme, full ramps, drawn scales and a knob filter', async ({ page }) => {
  await gotoDoc(page, 'design-tokens');
  /* three themed cells on every semantic row */
  const rows = page.locator('.doc-sem-table tbody tr');
  expect(await rows.count()).toBeGreaterThan(8);
  await expect(rows.first().locator('[data-theme]')).toHaveCount(3);
  const surfaces = await rows.first().locator('[data-theme] .doc-sem-swatch:first-child .doc-sem-face')
    .evaluateAll((f) => f.map((x) => getComputedStyle(x).backgroundColor));
  expect(new Set(surfaces).size).toBeGreaterThan(1);
  await expect(rows.first().locator('.doc-sem-swatch').first()).toHaveAttribute('data-copy', 'var(--surface)');
  /* every ramp, eleven steps each */
  expect(await page.locator('.doc-ramp').count()).toBe(21);
  await expect(page.locator('.doc-ramp').first().locator('.doc-ramp-swatch')).toHaveCount(11);
  /* the durations play */
  await page.locator('#doc-scale-play').click();
  await expect(page.locator('[data-scale-duration]').first()).toHaveClass(/is-at-end/);
  /* the knob list starts closed and filters */
  expect(await page.locator('.doc-knob-group[open]').count()).toBe(0);
  await page.locator('#doc-knob-filter').fill('--rating');
  await expect(page.locator('#doc-knob-status')).toContainText('match');
  const shown = page.locator('.doc-knob-group:not([hidden])');
  await expect(shown).toHaveCount(1);
  await expect(shown).toHaveAttribute('data-component', 'Rating');
  await expect(shown).toHaveJSProperty('open', true);
  await page.locator('#doc-knob-filter').fill('');
  expect(await page.locator('.doc-knob-group[hidden]').count()).toBe(0);
  /* a family is one row */
  await expect(page.locator('tr[data-knob] .doc-knob-family code', { hasText: '--btn-*' })).toHaveCount(1);
  /* the page is no longer the 32,000px wall of rows it was */
  const height = await page.evaluate(() => document.querySelector('main.shell-workspace').scrollHeight);
  expect(height).toBeLessThan(16000);
});

/* ----------  Size scale  ---------- */
/* A filter bar is a button, a field and a select in a row, so the three have
   to be the same height. They are built to be equal by arithmetic -- same
   font size, line height, vertical padding and border -- which is what makes
   this safe to assert: every side is styled by us. A plain <select> is
   deliberately excluded, because the browser resolves its line height from
   platform font metrics and asserting on that is how the themed-select test
   failed on Linux CI while passing locally. */

/* Measure an element the page never shows, so the assertion does not depend
   on a demo staying where it is. */
async function boxHeight(page, tag, className) {
  return page.evaluate(([t, c]) => {
    const wrap = document.createElement('div');
    const el = document.createElement(t);
    el.className = c;
    if (t === 'button') el.textContent = 'X';
    if (t === 'input') el.value = 'X';
    if (t === 'select') {
      const opt = document.createElement('option');
      opt.textContent = 'X';
      el.appendChild(opt);
    }
    wrap.appendChild(el);
    document.body.appendChild(wrap);
    const h = el.getBoundingClientRect().height;
    wrap.remove();
    return h;
  }, [tag, className]);
}

for (const [size, suffix] of [['small', '-sm'], ['large', '-lg']]) {
  test(`sized controls line up with the matching button — ${size}`, async ({ page }) => {
    await gotoDoc(page, 'sizing');
    const button = await boxHeight(page, 'button', `btn btn${suffix}`);
    const input = await boxHeight(page, 'input', `form-input form-input${suffix}`);
    const themedSelect = await boxHeight(page, 'select', `form-select form-select${suffix}`);

    expect(button, `btn${suffix} should have a height at all`).toBeGreaterThan(0);
    expect(input, `form-input${suffix} is ${input}px against btn${suffix} at ${button}px`).toBe(button);
    /* the themed select is only exact where appearance: base-select exists
       (Chromium); elsewhere it is a native select, whose line box the
       browser resolves itself, so it is close but not asserted */
    const themed = await page.evaluate(() => CSS.supports('appearance', 'base-select'));
    if (themed) expect(themedSelect, `form-select${suffix} is ${themedSelect}px against btn${suffix} at ${button}px`).toBe(button);
    else expect(Math.abs(themedSelect - button), `form-select${suffix} is ${themedSelect}px against btn${suffix} at ${button}px`).toBeLessThanOrEqual(2);
  });
}

test('density adjusts the default size and leaves an explicit one alone', async ({ page }) => {
  await gotoDoc(page, 'sizing');

  const inCompact = (tag, className) => page.evaluate(([t, c]) => {
    const wrap = document.createElement('div');
    wrap.setAttribute('data-density', 'compact');
    const el = document.createElement(t);
    el.className = c;
    if (t === 'button') el.textContent = 'X';
    if (t === 'input') el.value = 'X';
    wrap.appendChild(el);
    document.body.appendChild(wrap);
    const h = el.getBoundingClientRect().height;
    wrap.remove();
    return h;
  }, [tag, className]);

  /* The default is what density is for, so it must still shrink. */
  const base = await boxHeight(page, 'button', 'btn');
  expect(await inCompact('button', 'btn')).toBeLessThan(base);

  /* An explicit size is a decision about that element and survives. The
     density rules are more specific than the size modifiers, so before the
     :not() guards .btn-lg collapsed to the compact default and .btn-xs came
     out LARGER in compact than in comfortable. */
  for (const cls of ['btn btn-xs', 'btn btn-sm', 'btn btn-lg']) {
    const comfortable = await boxHeight(page, 'button', cls);
    expect(await inCompact('button', cls), `${cls} changed height under compact density`).toBe(comfortable);
  }

  const inputLg = await boxHeight(page, 'input', 'form-input form-input-lg');
  expect(await inCompact('input', 'form-input form-input-lg')).toBe(inputLg);
  expect(await inCompact('input', 'form-input')).toBeLessThan(await boxHeight(page, 'input', 'form-input'));
});

test('the size table is generated from the stylesheet', async ({ page }) => {
  await gotoDoc(page, 'sizing');
  const table = page.locator('.doc-size-table');
  await expect(table).toBeVisible();

  /* Every modifier the stylesheet defines has a cell, and every cell names a
     class that exists -- the build gate enforces the notes file, this checks
     the rendered result actually carries them. */
  const css = readFileSync(new URL('../src/components.css', import.meta.url), 'utf8');
  const { modifierNames } = await import('../build/sizes.mjs');
  const expected = modifierNames(css);
  expect(expected.length).toBeGreaterThan(20);

  const rendered = await table.locator('code').allTextContents();
  const set = new Set(rendered.map((t) => t.replace(/^\./, '')));
  for (const name of expected) {
    expect(set.has(name), `${name} is missing from the size table`).toBe(true);
  }

  /* one row per component (sizes, then what they mean), read in groups */
  const rows = await table.locator('tbody tr:not(.doc-size-group)').count();
  expect(await table.locator('tbody tr:not(.doc-size-group) td').count()).toBe(rows * 2);
  await expect(table.locator('.doc-size-group')).toHaveCount(4);
});


/* ----------  Token tiers as a public API  ---------- */
/* The Design Tokens page makes a promise: these named properties are yours to
   set, those ones are not. A promise nobody checks is just prose, so this
   asserts the documented knobs actually take effect, and that the table
   accounts for every component-level property the stylesheet carries. */

const readRepo = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

async function tokenTiers() {
  const { classifyTokens } = await import('../build/tokens.mjs');
  return classifyTokens({
    light: readRepo('../build/out/tokens-light.css'),
    dark: readRepo('../build/out/tokens-dark.css'),
    hc: readRepo('../build/out/tokens-hc.css'),
    components: readRepo('../src/components.css'),
  });
}

test('the documented token tiers cover every component-level property', async ({ page }) => {
  await gotoDoc(page, 'design-tokens');

  const tiers = await tokenTiers();
  const notes = JSON.parse(readRepo('../docs/src/token-notes.json'));

  expect(tiers.semantic.size).toBeGreaterThan(80);
  expect(tiers.component.size).toBeGreaterThan(20);

  /* A note may be an individual entry or a declared family (a key ending in
     "-*"), which is how 47 button recipe knobs are documented by one rule
     instead of 47 near-identical lines. Either way every property must be
     covered by something. */
  const families = Object.keys(notes).filter((k) => k.endsWith('-*')).map((k) => k.slice(0, -1));
  const covered = (prop) => Boolean(notes[prop]) || families.some((f) => prop.startsWith(f));

  /* grouped by component in closed <details>; every property is still in a
     <code>, a family's members listed in its one row */
  await expect(page.locator('#token-knobs .doc-knob-group').first()).toBeVisible();
  const listed = new Set((await page.locator('#token-knobs td code').allTextContents()).map((t) => t.trim()));
  for (const prop of tiers.component) {
    expect(listed.has(prop), `${prop} is missing from the component token table`).toBe(true);
    expect(covered(prop), `${prop} has no entry or family in token-notes.json`).toBe(true);
  }

  /* The tier overview must report real counts, not placeholders. */
  expect(await page.locator('#token-api table tbody tr').count()).toBe(4);
  const overview = await page.locator('#token-api table tbody').textContent();
  expect(overview).toContain(String(tiers.semantic.size));
  expect(overview).toContain(String(tiers.primitive.size));
});

test('a documented knob actually changes what it says it changes', async ({ page }) => {
  await gotoDoc(page, 'design-tokens');

  /* Build the component inside a container carrying the knob, then read back
     what the browser computed. If a knob is renamed out from under the docs,
     the default comes through instead and this fails. */
  const measure = (knob, value, tag, className, kids, cssProp) =>
    page.evaluate(([k, v, t, cls, n, prop]) => {
      const wrap = document.createElement('div');
      if (k) wrap.style.setProperty(k, v);
      const target = document.createElement(t);
      target.className = cls;
      for (let i = 0; i < n; i += 1) target.appendChild(document.createElement('i'));
      wrap.appendChild(target);
      document.body.appendChild(wrap);
      const got = getComputedStyle(target).getPropertyValue(prop);
      wrap.remove();
      return got;
    }, [knob, value, tag, className, kids, cssProp]);

  /* Set an absolute value and expect it back exactly. The default is 16rem,
     and asserting its pixel width would depend on the environment's root font
     size -- which is what broke this on the first run, reading 272px because
     the docs shell resolves 1rem to 17px. */
  const shellDefault = await measure(null, null, 'aside', 'shell-left', 0, 'width');
  const shellSet = await measure('--shell-left-width', '300px', 'aside', 'shell-left', 0, 'width');
  expect(shellSet, 'setting --shell-left-width had no effect').toBe('300px');
  expect(shellDefault, 'the default should not already be the test value').not.toBe('300px');
  expect(parseFloat(shellDefault)).toBeGreaterThan(0);

  const megaDefault = await measure(null, null, 'div', 'mega-columns', 4, 'grid-template-columns');
  const megaSet = await measure('--mega-columns', '4', 'div', 'mega-columns', 4, 'grid-template-columns');
  expect(megaDefault.split(' ').length, 'the documented default of 3 columns').toBe(3);
  expect(megaSet.split(' ').length, 'setting --mega-columns had no effect').toBe(4);
});

test('the classifier sees definitions wherever they are written', async ({ page }) => {
  await gotoDoc(page, 'design-tokens');
  /* Guards the classifier itself. A definition inside a single-line rule or a
     keyframe is still a definition; anchoring the scan to the start of a line
     silently missed three, one of which (--beam-angle, registered with
     @property) was escaping classification altogether. */
  const tiers = await tokenTiers();
  const notes = JSON.parse(readRepo('../docs/src/token-notes.json'));

  expect(tiers.component.has('--beam-angle'), 'an @property registration is a definition too').toBe(true);
  expect(notes['--beam-angle'].tier).toBe('internal');

  for (const prop of Object.keys(notes)) {
    if (prop.startsWith('$')) continue;
    if (prop.endsWith('-*')) {
      /* a family matching nothing is as stale as a dead individual entry */
      const prefix = prop.slice(0, -1);
      expect([...tiers.component].some((c) => c.startsWith(prefix)),
        `the family ${prop} matches no property`).toBe(true);
      continue;
    }
    expect(tiers.component.has(prop), `${prop} is described but not in the stylesheet`).toBe(true);
  }
});


/* ----------  Landing page  ---------- */
/* The site's front door. The install snippet is the single most copied thing
   on it, so the version in that URL is generated from package.json rather
   than typed -- and asserted here, because a stale install line is worse than
   no example at all. */

test('the landing page is a working front door', async ({ page }) => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  await page.goto('/index.html');

  /* The CDN URL and the version badge both track the release. */
  const snippet = await page.locator('#lp-install').textContent();
  expect(snippet, 'the install snippet should name the current version').toContain(`@v${pkg.version}`);
  expect(snippet).toContain('webzicon-ui.css');
  await expect(page.locator('.lp-hero .badge').first()).toContainText(pkg.version);

  /* A visitor has to be able to reach the documentation -- the previous root
     page was the showcase and linked to the docs nowhere at all. */
  expect(await page.locator('a[href^="docs/"]').count()).toBeGreaterThan(2);
  await expect(page.locator('a[href="showcase.html"]').first()).toBeVisible();

  /* The download link points at a file that is actually served. */
  const css = await page.request.get('/webzicon-ui.css');
  expect(css.status()).toBe(200);

  /* Assets referenced in the head have to exist. A browser requests
     /favicon.ico by convention whatever the markup says, and a social card
     that 404s is the one thing every shared link would show. */
  for (const asset of ['/favicon.ico', '/favicon.svg', '/social-preview.png']) {
    const res = await page.request.get(asset);
    expect(res.status(), `${asset} should be served`).toBe(200);
  }

  /* og:image and og:url must be absolute -- a relative one is dropped by
     every social platform, which looks fine in the markup and works nowhere. */
  for (const prop of ['og:image', 'og:url']) {
    const value = await page.locator(`meta[property="${prop}"]`).getAttribute('content');
    expect(value, `${prop} must be an absolute URL`).toMatch(/^https?:\/\//);
  }
  const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(ogImage, 'social platforms ignore an SVG og:image').toMatch(/\.png$/);
});

test('the install page pins the current version', async ({ page }) => {
  /* Same reasoning as the landing page: the CDN line is the most copied thing
     on the page, so the version in it is substituted at build time rather
     than typed. A stale install line is worse than no example. */
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  await gotoDoc(page, 'install');
  const body = await page.locator('#install').textContent();
  expect(body, 'the CDN URL should name the current version').toContain(`@v${pkg.version}`);
  expect(body).not.toContain('{{VERSION}}');
});

test('the landing page demo drives the real theme API', async ({ page }) => {
  await page.goto('/index.html');
  const primary = () => page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim());

  /* Scoped to the demo: the navbar carries a second picker for the same
     accents, and site.js keeps both in step. */
  const demo = page.locator('.lp-demo');
  await demo.locator('[data-set-accent="blue"]').click();
  const blue = await primary();
  await demo.locator('[data-set-accent="teal"]').click();
  const teal = await primary();
  expect(teal, 'choosing an accent should change the primary colour').not.toBe(blue);
  await expect(demo.locator('[data-set-accent="teal"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(demo.locator('[data-set-accent="blue"]')).toHaveAttribute('aria-pressed', 'false');

  /* and the navbar picker, which site.js generated, agrees */
  await expect(page.locator('.navbar [data-set-accent="teal"]')).toHaveAttribute('aria-checked', 'true');

  await page.locator('.lp-demo [data-theme-switch] label:has(input[value="dark"])').click();
  /* a click cross-fades, so the theme lands a frame or two later */
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  /* the demo is the library's own theme switch, so it marks the choice */
  await expect(demo.locator('[data-theme-switch] input[value="dark"]')).toBeChecked();
  /* the accent survives the theme change, because they are separate axes */
  expect(await page.evaluate(() => window.WebziconTheme.currentAccent())).toBe('teal');
});


/* ----------  Documentation search  ---------- */

test('search finds content the title filter cannot', async ({ page }) => {
  await gotoDoc(page, 'index');
  const input = page.locator('#doc-nav-filter');
  const results = page.locator('.doc-search-results');

  /* None of these is the name of a component, which is the whole point:
     filtering titles would return nothing for any of them. */
  for (const query of ['focus ring', 'aria-live', 'contrast']) {
    await input.fill(query);
    await expect(results, `"${query}" should return something`).toBeVisible();
    await expect(results.locator('.doc-search-group')).not.toHaveCount(0);
    /* a result links into the section that matched, not just the page top */
    const href = await results.locator('.doc-search-section').first().getAttribute('href');
    expect(href, 'section results should carry an anchor').toMatch(/\?page=[\w-]+#[\w-]+/);
  }

  /* Nothing found says so rather than looking broken. */
  await input.fill('zzzznotathing');
  await expect(results).toContainText('Nothing found');

  /* Escape clears the query and the results. */
  await input.press('Escape');
  await expect(results).toBeHidden();
});

/* An example the reader has to scroll through is an example they cannot use.
   The HTML and Copy buttons sit in the header, so once a preview runs past the
   fold, opening the source pushes the control that closes it off the screen and
   the reader has to scroll back up to reach it. That was not hypothetical: the
   four card recipes stacked vertically came to 978px of preview with a 577px
   code panel underneath, and the buttons page was worse.

   The cap is on the preview rather than the whole example, because a long code
   sample is the reader's own choice to open. 900px against a tallest real
   preview of 695px leaves room for the taller font metrics on Linux CI, which
   is where a tight threshold on rendered text has caught us before.

   A live tool is exempt. Its header carries data-no-source because its markup
   is generated and would not run if pasted, and something that is not source
   to copy is not something a copy button needs to stay next to. */
test('no example preview is taller than a screen', async ({ page }) => {
  /* visits every documentation page in turn, so the default 30 s limit
     shrinks with each page added and runs out on a busy machine */
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const MAX = 900;
  const tall = [];

  for (const slug of docSlugs) {
    await gotoDoc(page, slug);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('.doc-example')]
        .filter((e) => !e.querySelector('.doc-example-header[data-no-source]'))
        .map((e) => ({
          title: (e.querySelector('.doc-example-title')?.textContent || '').trim(),
          height: Math.round(e.querySelector('.doc-example-preview')?.getBoundingClientRect().height || 0),
        })));
    for (const r of rows) if (r.height > MAX) tall.push(`${slug} - ${r.title} (${r.height}px)`);
  }

  expect(tall, `examples too tall to use:\n  ${tall.join('\n  ')}`).toEqual([]);
});

test('the search index covers every documented page', async ({ page }) => {
  const res = await page.request.get('/docs/search-index.json');
  expect(res.status()).toBe(200);
  const index = await res.json();
  const slugs = new Set(index.map((p) => p.slug));
  for (const slug of docSlugs) {
    expect(slugs.has(slug), `${slug} is missing from the search index`).toBe(true);
  }
  /* Section-level, not page-level -- that is what makes a result useful. */
  expect(index.reduce((n, p) => n + p.sections.length, 0)).toBeGreaterThan(200);
});


/* ----------  Previous / next  ---------- */

test('every page has a pager, in sidebar order, and the ends are handled', async ({ page }) => {
  /* Reading order is the sidebar's Grouped view: the reading groups in
     manifest order and each component group alphabetized, so the pager and
     the navigation cannot disagree about what comes next. */
  const READING = ['Getting Started', 'Theming & Customization', 'Guides'];
  const docSlugs = manifest.groups.flatMap((g) => (READING.includes(g.title)
    ? g.pages : [...g.pages].sort((a, b) => a.title.localeCompare(b.title))).map((p) => p.slug));
  const first = docSlugs[0];
  const last = docSlugs[docSlugs.length - 1];

  /* Board sits between App Shell and Border Beam, as the sidebar lists Layout */
  await gotoDoc(page, 'board');
  await expect(page.locator('.doc-pager-prev')).toHaveAttribute('href', '?page=app-shell');
  await expect(page.locator('.doc-pager-next')).toHaveAttribute('href', '?page=border-beam');
  const sidebar = await page.locator('.doc-nav-view[data-view="grouped"] a.doc-nav-link').evaluateAll(
    (links) => links.map((a) => a.getAttribute('data-slug')));
  expect(sidebar).toEqual(docSlugs);

  await gotoDoc(page, first);
  await expect(page.locator('.doc-pager')).toBeVisible();
  expect(await page.locator('.doc-pager-prev').count(), 'the first page has no previous').toBe(0);
  await expect(page.locator('.doc-pager-next')).toHaveAttribute('href', `?page=${docSlugs[1]}`);

  await gotoDoc(page, last);
  expect(await page.locator('.doc-pager-next').count(), 'the last page has no next').toBe(0);
  await expect(page.locator('.doc-pager-prev')).toHaveAttribute(
    'href', `?page=${docSlugs[docSlugs.length - 2]}`);

  /* A middle page links both ways, and the links actually navigate. */
  const middle = Math.floor(docSlugs.length / 2);
  await gotoDoc(page, docSlugs[middle]);
  await expect(page.locator('.doc-pager-prev')).toHaveAttribute('href', `?page=${docSlugs[middle - 1]}`);
  await expect(page.locator('.doc-pager-next')).toHaveAttribute('href', `?page=${docSlugs[middle + 1]}`);
  await page.locator('.doc-pager-next').click();
  await page.locator(`body[data-page="${docSlugs[middle + 1]}"]`).waitFor();

  /* "Next" repeated on ninety-three pages is useless to somebody listening to
     a list of links, so the link's own text carries the destination. It has
     no aria-label, so its name is that visible text (WCAG 2.5.3). */
  const next = page.locator('.doc-pager-next');
  await expect(next).not.toHaveAttribute('aria-label', /.*/);
  await expect(next).toHaveAccessibleName(/^Next .+/);
  expect((await next.textContent()).replace(/\s+/g, ' ').trim()).toMatch(/^Next .+/);
});

test('the sitemap covers the site and is well formed', async ({ page }) => {
  const res = await page.request.get('/sitemap.xml');
  expect(res.status()).toBe(200);
  const xml = await res.text();

  expect(xml.startsWith('<?xml')).toBe(true);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const { TEMPLATES } = await import('../build/templates.mjs');
  /* every docs page, plus /, /showcase, each template and the gallery (not the starter,
     a file to copy), at the clean addresses Cloudflare Pages serves (no .html) */
  expect(locs.length).toBe(docSlugs.length + 2 + TEMPLATES.length + 1);
  for (const t of TEMPLATES) {
    expect(xml.includes(`/templates/${t.slug}</loc>`), `${t.slug} missing from sitemap`).toBe(true);
  }
  expect(new Set(locs).size, 'no duplicate URLs').toBe(locs.length);

  /* Absolute, or a crawler cannot resolve them. */
  for (const loc of locs) expect(loc).toMatch(/^https:\/\//);
  expect(locs.some((l) => l.endsWith('.html')), 'no .html addresses').toBe(false);
  expect(xml.includes('/templates/starter'), 'the starter is a file to copy, not a page to find').toBe(false);
  /* Bare ampersands are invalid XML; the query strings have to be escaped. */
  expect(/&(?!amp;|lt;|gt;|quot;|apos;)/.test(xml), 'unescaped ampersand').toBe(false);

  for (const slug of docSlugs) {
    const expected = slug === 'index' ? '/docs/</loc>' : `/docs/${slug}</loc>`;
    expect(xml.includes(expected), `${slug} is missing from the sitemap`).toBe(true);
  }

  const robots = await page.request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain('sitemap.xml');
});


/* ----------  Changelog page  ---------- */

test('the changelog page is rendered from changelog.md and roadmap.md', async ({ page }) => {
  /* The point of generating it is that the history in the docs cannot drift
     from the history in the repository, so the test compares the two rather
     than checking the page merely looks like a changelog. */
  const { parseChangelog } = await import('../build/changelog.mjs');
  const { releases } = parseChangelog(readFileSync(new URL('../changelog.md', import.meta.url), 'utf8'));
  const roadmap = readFileSync(new URL('../roadmap.md', import.meta.url), 'utf8');
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

  await gotoDoc(page, 'changelog');
  const body = await page.locator('#changelog').textContent();

  /* The page reads in the order a reader asks: latest, since then, planned,
     requested, earlier, and how versions work last. */
  const order = await page.locator('#changelog > .doc-subsection').evaluateAll((els) => els.map((e) => e.id));
  expect(order.slice(0, 4)).toEqual(['cl-latest', 'cl-progress', 'cl-planned', 'cl-requested']);
  expect(order.at(-1)).toBe('cl-versions');
  if (releases.length > 1) expect(order.at(-2)).toBe('cl-earlier');

  /* The current release is the latest one, under its own heading. */
  expect(releases[0].version, 'the newest release in changelog.md').toBe(pkg.version);
  await expect(page.locator('#cl-latest .doc-changelog-release')).toHaveText(`${pkg.version}, released ${releases[0].date}`);

  /* Every roadmap section is on the page. */
  for (const [, heading] of roadmap.matchAll(/^## (.+)$/gm)) {
    await expect(page.locator('#changelog > .doc-subsection > h2', { hasText: heading })).toHaveCount(1);
  }

  /* The ten most recent in full, and a pointer to the rest rather than silence. */
  const full = releases.slice(0, 10);
  await expect(page.locator('#changelog .doc-changelog-release')).toHaveCount(full.length);
  for (const r of full) {
    await expect(page.locator(`#cl-${r.version.replace(/\./g, '-')}`)).toHaveText(`${r.version}, released ${r.date}`);
  }
  if (releases.length > 10) {
    await expect(page.locator('#cl-earlier a[href$="changelog.md"]').last()).toBeVisible();
  }

  /* Markdown must be rendered, not printed. Code spans show what they hold,
     asterisks included, so only the text outside them is checked. */
  const prose = await page.locator('#changelog').evaluate((el) => {
    const copy = el.cloneNode(true);
    copy.querySelectorAll('code').forEach((c) => c.remove());
    return copy.textContent;
  });
  expect(prose).not.toContain('**');
  expect(body).not.toMatch(/\]\(https?:/);
  await expect(page.locator('#changelog code').first()).toBeVisible();
});


/* ----------  Styles  ---------- */
/* The third axis: appearance without behaviour. The claim that makes it cheap
   is that a style never touches colour, which is what keeps it out of the
   contrast matrix -- so that claim is the thing worth testing hardest. */

const styleConfig = JSON.parse(readFileSync(new URL('../tokens/styles.json', import.meta.url), 'utf8'));
const styleNames = Object.keys(styleConfig.styles).filter((n) => !styleConfig.styles[n].default);

test('a style changes shape and never colour', async ({ page }) => {
  await gotoDoc(page, 'styles');

  const snapshot = () => page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const read = (names) => Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(n).trim()]));
    return {
      colour: read(['--color-primary', '--surface', '--text', '--border',
        '--color-primary-hover', '--status-danger-solid-bg', '--focus-ring']),
      shape: read(['--radius-sm', '--radius-md', '--radius-lg', '--radius-xl',
        '--leading-tight', '--leading-normal']),
    };
  });

  await page.evaluate(() => window.WebziconTheme.setStyle('default'));
  const base = await snapshot();

  for (const name of styleNames) {
    await page.evaluate((n) => window.WebziconTheme.setStyle(n), name);
    const now = await snapshot();

    /* Not one colour may move. This is the guarantee the whole axis rests on. */
    expect(now.colour, `style "${name}" changed a colour token`).toEqual(base.colour);
    /* And it has to actually do something, or it is not a style. */
    expect(now.shape, `style "${name}" changed nothing`).not.toEqual(base.shape);
  }

  await page.evaluate(() => window.WebziconTheme.setStyle('default'));
});

test('styles compose with every theme and accent', async ({ page }) => {
  await gotoDoc(page, 'styles');

  /* Three independent axes: setting one must not disturb the others. */
  await page.evaluate(() => {
    window.WebziconTheme.set('dark');
    window.WebziconTheme.setAccent('teal');
    window.WebziconTheme.setStyle('square');
  });

  const state = await page.evaluate(() => ({
    theme: window.WebziconTheme.current(),
    accent: window.WebziconTheme.currentAccent(),
    style: window.WebziconTheme.currentStyle(),
    radius: getComputedStyle(document.documentElement).getPropertyValue('--radius-lg').trim(),
  }));
  expect(state).toEqual({ theme: 'dark', accent: 'teal', style: 'square', radius: '0' });

  /* Changing the theme leaves the style alone, and the reverse. */
  await page.evaluate(() => window.WebziconTheme.set('high-contrast'));
  expect(await page.evaluate(() => window.WebziconTheme.currentStyle())).toBe('square');
  await page.evaluate(() => window.WebziconTheme.setStyle('soft'));
  expect(await page.evaluate(() => window.WebziconTheme.currentAccent())).toBe('teal');

  await page.evaluate(() => {
    window.WebziconTheme.set('light');
    window.WebziconTheme.setAccent('blue');
    window.WebziconTheme.setStyle('default');
  });
});

test('the styles page lists exactly what ships', async ({ page }) => {
  await gotoDoc(page, 'styles');
  const css = readFileSync(new URL('../webzicon-ui.css', import.meta.url), 'utf8');

  for (const name of styleNames) {
    expect(css.includes(`[data-style="${name}"]`), `${name} missing from the stylesheet`).toBe(true);
    await expect(page.locator(`[data-doc-style="${name}"]`)).toBeVisible();
  }
  /* The default is the baseline and must emit no block of its own. */
  expect(css.includes('[data-style="default"]'), 'the default style should emit no CSS').toBe(false);

  const rows = await page.locator('#style-builtin tbody tr').count();
  expect(rows).toBe(Object.keys(styleConfig.styles).length);
});


/* ----------  Button recipe knobs  ---------- */
/* The seam that lets a project change how buttons are built -- fill, border,
   hover, weight, casing, shadow -- without overriding component rules, which
   is the thing that breaks when the library is refactored. */

const BTN_VARIANTS = ['btn-primary', 'btn-secondary', 'btn-danger', 'btn-success',
  'btn-warning', 'btn-outline', 'btn-outline-primary', 'btn-ghost'];

/* Paint a button inside a container carrying whatever knobs are passed. */
const paintButton = (page, variant, knobs) => page.evaluate(([v, k]) => {
  const wrap = document.createElement('div');
  for (const [prop, value] of Object.entries(k)) wrap.style.setProperty(prop, value);
  const btn = document.createElement('button');
  btn.className = 'btn ' + v;
  btn.textContent = 'X';
  wrap.appendChild(btn);
  document.body.appendChild(wrap);
  const c = getComputedStyle(btn);
  const read = {
    bg: c.backgroundColor, image: c.backgroundImage, text: c.color,
    border: c.borderColor, width: c.borderWidth, radius: c.borderRadius,
    weight: c.fontWeight, transform: c.textTransform, shadow: c.boxShadow,
  };
  wrap.remove();
  return read;
}, [variant, knobs]);

test('setting no recipe knob changes nothing', async ({ page }) => {
  /* The whole layer is opt-in. Every knob falls back to the value the library
     already used, so a project that ignores this feature sees no difference --
     which is the only acceptable way to add a seam to shipped components. */
  await gotoDoc(page, 'buttons');
  for (const variant of BTN_VARIANTS) {
    const painted = await paintButton(page, variant, {});
    expect(painted.image, `${variant} should have no background image by default`).toBe('none');
    expect(painted.width, `${variant} border width`).toBe('1px');
    expect(painted.shadow, `${variant} should have no resting shadow`).toBe('none');
    expect(painted.transform, `${variant} casing`).toBe('none');
    expect(painted.weight, `${variant} weight`).toBe('600');
  }
  /* And the colours are still the semantic ones, not something derived. */
  const primary = await paintButton(page, 'btn-primary', {});
  const token = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim());
  expect(primary.bg).toBe(await page.evaluate((hex) => {
    const d = document.createElement('div');
    d.style.color = hex; document.body.appendChild(d);
    const v = getComputedStyle(d).color; d.remove(); return v;
  }, token));
});

test('a recipe can rebuild a button without touching component rules', async ({ page }) => {
  await gotoDoc(page, 'buttons');

  /* A gradient fill is the case that matters most, and the one that caught a
     real bug: a gradient is a background-image, so assigning it through
     background-color makes the declaration invalid and the button renders
     transparent with its label invisible. The fills use the shorthand. */
  const raised = await paintButton(page, 'btn-primary', {
    '--btn-primary-bg': 'linear-gradient(180deg, var(--blue-500), var(--blue-700))',
    '--btn-primary-border': 'var(--blue-800)',
    '--btn-shadow': 'inset 0 1px 0 rgb(255 255 255 / 0.25)',
    '--btn-text-transform': 'uppercase',
    '--btn-radius': '2px',
    '--btn-border-width': '2px',
    '--btn-font-weight': '700',
  });
  expect(raised.image, 'a gradient fill must survive').toContain('linear-gradient');
  expect(raised.border).not.toBe('rgba(0, 0, 0, 0)');
  expect(raised.shadow).not.toBe('none');
  expect(raised.transform).toBe('uppercase');
  expect(raised.radius).toBe('2px');
  expect(raised.width).toBe('2px');
  expect(raised.weight).toBe('700');

  /* A tinted recipe: light fill, coloured text, coloured border. */
  const tinted = await paintButton(page, 'btn-primary', {
    '--btn-primary-bg': 'var(--color-primary-soft)',
    '--btn-primary-text': 'var(--color-primary-soft-text)',
    '--btn-primary-border': 'var(--color-primary)',
  });
  expect(tinted.image).toBe('none');
  expect(tinted.bg).not.toBe(raised.bg);
  expect(tinted.text).not.toBe('rgb(255, 255, 255)');
  expect(tinted.border).not.toBe('rgba(0, 0, 0, 0)');
});

test('every button variant exposes the same four recipe knobs', async ({ page }) => {
  await gotoDoc(page, 'buttons');
  const css = readFileSync(new URL('../webzicon-ui.css', import.meta.url), 'utf8');
  for (const variant of BTN_VARIANTS) {
    const name = variant.replace(/^btn-/, '');
    for (const part of ['bg', 'text', 'border', 'bg-hover']) {
      expect(css.includes(`--btn-${name}-${part}`),
        `--btn-${name}-${part} is missing, so the recipe surface is uneven`).toBe(true);
    }
  }
});


/* ----------  Shipped recipes  ---------- */
/* The recipes the library ships are contrast-checked, unlike ones a consumer
   writes. They are meant to be safe by construction -- a coloured gradient
   starts from the flat colour and shades away from its label, a tint reuses
   an already-asserted pair -- and
   this asserts that claim rather than trusting it, across every theme and
   accent. */

const recipeConfig = JSON.parse(readFileSync(new URL('../tokens/recipes.json', import.meta.url), 'utf8'));
const shippedRecipes = Object.keys(recipeConfig.recipes).filter((r) => !recipeConfig.recipes[r].default);

for (const theme of ['light', 'dark', 'high-contrast']) {
  test(`shipped recipes keep their labels legible — ${theme}`, async ({ page }) => {
    await gotoDoc(page, 'buttons');

    for (const recipe of shippedRecipes) {
      for (const accent of accentNames) {
        const sample = await page.evaluate(([t, a, r]) => {
          window.WebziconTheme.set(t);
          window.WebziconTheme.setAccent(a);
          window.WebziconTheme.setRecipe(r);
          const wrap = document.createElement('div');
          const btn = document.createElement('button');
          btn.className = 'btn btn-primary';
          btn.textContent = 'Save';
          wrap.appendChild(btn);
          document.body.appendChild(wrap);
          const c = getComputedStyle(btn);
          const out = { text: c.color, bg: c.backgroundColor, image: c.backgroundImage };
          wrap.remove();
          return out;
        }, [theme, accent, recipe]);

        /* A gradient has no single background colour, so every stop is
           measured and the worst one has to pass. Do NOT assume the first
           stop is the lightest: an earlier version did, and it silently
           measured the wrong end. color-mix() computes to color(srgb r g b)
           with 0-1 channels rather than rgb(), so both forms are parsed --
           matching only rgb() is what made that earlier version pass a
           gradient that should have failed. */
        const stops = [];
        for (const m of sample.image.matchAll(/rgba?\(([^)]+)\)/g)) {
          stops.push(m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number));
        }
        for (const m of sample.image.matchAll(/color\(srgb([^)]+)\)/g)) {
          stops.push(m[1].trim().split(/[\s/]+/).filter(Boolean).slice(0, 3)
            .map((v) => Number(v) * 255));
        }
        if (!stops.length) {
          stops.push(sample.bg.match(/[\d.]+/g).slice(0, 3).map(Number));
        }

        const lum = (rgb) => {
          const c = rgb.map((v) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        };
        const textLum = lum(sample.text.match(/[\d.]+/g).slice(0, 3).map(Number));
        const ratioOf = (rgb) => {
          const l = lum(rgb);
          return (Math.max(textLum, l) + 0.05) / (Math.min(textLum, l) + 0.05);
        };

        const worst = Math.min(...stops.map(ratioOf));
        const target = theme === 'high-contrast' ? 7 : 4.5;

        expect(worst, `recipe "${recipe}" with accent ${accent} in ${theme}: worst stop is `
          + `${worst.toFixed(2)}:1 against ${sample.text} (${stops.length} stop(s))`)
          .toBeGreaterThanOrEqual(target);
      }
    }

    await page.evaluate(() => {
      window.WebziconTheme.set('light');
      window.WebziconTheme.setAccent('blue');
      window.WebziconTheme.setRecipe('flat');
    });
  });
}

/* Every gradient a shipped recipe paints runs from lighter at the top to
   darker at the bottom, so a button reads as raised (convex) rather than
   sunken. The neutral buttons once ran from --surface-raised to
   --surface-muted, which is light to dark in the light theme but dark to
   light in the dark one, where the raised surface is the darker of the
   two, so secondary and outline buttons looked pressed in. Every variant
   is checked, in every theme, and each stop has to keep its label legible. */
for (const theme of ['light', 'dark', 'high-contrast']) {
  test(`shipped recipes light every button from above — ${theme}`, async ({ page }) => {
    await gotoDoc(page, 'buttons');
    const variants = ['primary', 'secondary', 'outline', 'danger', 'success', 'warning'];
    const lum = (rgb) => {
      const c = rgb.map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    /* stops in the order they are painted, from rgb() and color(srgb) alike */
    const stopsOf = (image) => [...image.matchAll(/rgba?\(([^)]+)\)|color\(srgb([^)]+)\)/g)].map((m) => (m[1]
      ? m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number)
      : m[2].trim().split(/[\s/]+/).filter(Boolean).slice(0, 3).map((v) => Number(v) * 255)));

    for (const recipe of shippedRecipes) {
      const rows = await page.evaluate(([t, r, vs]) => {
        window.WebziconTheme.set(t);
        window.WebziconTheme.setRecipe(r);
        return vs.map((v) => {
          const btn = document.createElement('button');
          btn.className = `btn btn-${v}`;
          btn.textContent = 'Save';
          document.body.appendChild(btn);
          const c = getComputedStyle(btn);
          const out = { v, image: c.backgroundImage, text: c.color };
          btn.remove();
          return out;
        });
      }, [theme, recipe, variants]);

      for (const row of rows) {
        if (!row.image.startsWith('linear-gradient')) continue;
        const stops = stopsOf(row.image);
        const top = lum(stops[0]);
        const bottom = lum(stops[stops.length - 1]);
        expect(top, `btn-${row.v} under "${recipe}" in ${theme} is darker on top (${row.image})`)
          .toBeGreaterThanOrEqual(bottom);

        const textLum = lum(row.text.match(/[\d.]+/g).slice(0, 3).map(Number));
        const worst = Math.min(...stops.map((rgb) => {
          const l = lum(rgb);
          return (Math.max(textLum, l) + 0.05) / (Math.min(textLum, l) + 0.05);
        }));
        expect(worst, `btn-${row.v} under "${recipe}" in ${theme}: worst stop ${worst.toFixed(2)}:1`)
          .toBeGreaterThanOrEqual(theme === 'high-contrast' ? 7 : 4.5);
      }
    }

    await page.evaluate(() => {
      window.WebziconTheme.set('light');
      window.WebziconTheme.setRecipe('flat');
    });
  });
}

test('high contrast flattens every recipe', async ({ page }) => {
  /* Gradients and inner highlights work against the separation the theme
     exists to provide, which is why it drops soft tints too. */
  await gotoDoc(page, 'buttons');
  const shadow = (theme, recipe) => page.evaluate(([t, r]) => {
    window.WebziconTheme.set(t);
    window.WebziconTheme.setRecipe(r);
    return getComputedStyle(document.documentElement).getPropertyValue('--btn-shadow').trim();
  }, [theme, recipe]);

  expect(await shadow('light', 'raised'), 'raised should have a shadow in light').not.toBe('none');
  expect(await shadow('high-contrast', 'raised'), 'raised must flatten in high contrast').toBe('none');

  await page.evaluate(() => {
    window.WebziconTheme.set('light');
    window.WebziconTheme.setRecipe('flat');
  });
});


test('a recipe is a complete statement, not a patch', async ({ page }) => {
  /* Custom properties inherit, so a recipe applied to part of a page whose
     <html> carries a different one keeps whichever knobs it does not set
     itself. That shipped once: a raised button inside a page set to tinted
     inherited the tinted text colour and rendered its label in blue on a blue
     gradient -- invisible, and the contrast test missed it because it never
     nested one recipe inside another. */
  await gotoDoc(page, 'buttons');

  const nested = (outer, inner) => page.evaluate(([o, i]) => {
    window.WebziconTheme.setRecipe(o);
    const wrap = document.createElement('div');
    wrap.setAttribute('data-recipe', i);
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    btn.textContent = 'Save';
    wrap.appendChild(btn);
    document.body.appendChild(wrap);
    const c = getComputedStyle(btn);
    const out = { color: c.color, bg: c.backgroundColor, image: c.backgroundImage };
    wrap.remove();
    return out;
  }, [outer, inner]);

  /* A recipe must render the same whatever it is nested inside. */
  for (const inner of ['flat', 'raised', 'bevel', 'tinted']) {
    const alone = await nested('flat', inner);
    for (const outer of ['raised', 'bevel', 'tinted']) {
      const within = await nested(outer, inner);
      expect(within, `"${inner}" rendered differently inside "${outer}"`).toEqual(alone);
    }
  }

  await page.evaluate(() => window.WebziconTheme.setRecipe('flat'));
});


/* ----------  Badge and alert recipe knobs  ---------- */

const paintPiece = (page, tag, className, knobs) => page.evaluate(([t, c, k]) => {
  const wrap = document.createElement('div');
  for (const [prop, value] of Object.entries(k)) wrap.style.setProperty(prop, value);
  const el = document.createElement(t);
  el.className = c;
  el.textContent = 'X';
  wrap.appendChild(el);
  document.body.appendChild(wrap);
  const s = getComputedStyle(el);
  const read = {
    bg: s.backgroundColor, text: s.color, border: s.borderColor,
    width: s.borderWidth, leftWidth: s.borderLeftWidth,
    radius: s.borderRadius, weight: s.fontWeight,
    transform: s.textTransform, shadow: s.boxShadow,
  };
  wrap.remove();
  return read;
}, [tag, className, knobs]);

test('badge and alert defaults are unchanged by their knob layer', async ({ page }) => {
  await gotoDoc(page, 'badges');
  for (const colour of ['gray', 'slate', 'zinc', 'stone', 'red', 'rose', 'pink', 'fuchsia', 'purple', 'violet',
    'indigo', 'blue', 'sky', 'cyan', 'teal', 'emerald', 'green', 'lime', 'yellow', 'amber', 'orange']) {
    const b = await paintPiece(page, 'span', `badge badge-${colour}`, {});
    /* 1px and transparent, with the padding compensated, so an outlined
       badge is exactly the size of a filled one. The border is a colour-mix
       at 0%, which serializes as color(srgb … / 0), so read the alpha. */
    expect(b.width, `badge-${colour} border width`).toBe('1px');
    const alpha = Number((b.border.match(/[\d.]+/g) || []).slice(-1)[0]);
    expect(b.border.includes('/') || b.border.startsWith('rgba'), `badge-${colour} border carries an alpha: ${b.border}`).toBe(true);
    expect(alpha, `badge-${colour} border should be invisible by default`).toBe(0);
    expect(b.shadow, `badge-${colour} shadow`).toBe('none');
    expect(b.transform, `badge-${colour} casing`).toBe('none');
  }
  for (const variant of ['info', 'success', 'warning', 'danger']) {
    const a = await paintPiece(page, 'div', `alert alert-${variant}`, {});
    expect(a.width, `alert-${variant} border width`).toBe('1px');
    expect(a.leftWidth, `alert-${variant} leading edge`).toBe('1px');
    expect(a.shadow, `alert-${variant} shadow`).toBe('none');
  }
});

test('badge and alert knobs take effect', async ({ page }) => {
  await gotoDoc(page, 'badges');

  const badge = await paintPiece(page, 'span', 'badge badge-blue', {
    '--badge-radius': '2px',
    '--badge-border-width': '1px',
    '--badge-border': 'rgb(1, 2, 3)',
    '--badge-text-transform': 'uppercase',
    '--badge-shadow': 'inset 0 -1px 0 rgb(0 0 0 / 0.1)',
  });
  expect(badge.radius).toBe('2px');
  expect(badge.width).toBe('1px');
  expect(badge.border).toBe('rgb(1, 2, 3)');
  expect(badge.transform).toBe('uppercase');
  expect(badge.shadow).not.toBe('none');

  /* The leading edge is separately settable, which is the whole reason it has
     its own knob: emphasising one side is not the same as boxing an alert in. */
  const alert = await paintPiece(page, 'div', 'alert alert-danger', {
    '--alert-border-width': '0',
    '--alert-accent-width': '4px',
  });
  expect(alert.leftWidth).toBe('4px');
  expect(alert.width).toBe('0px 0px 0px 4px');
});

test('every badge stays legible under every recipe and theme', async ({ page }) => {
  /* The tinted recipe drops a badge's fill, so its text sits on the page
     surface rather than on its own tint. That is a colour change and it has
     to be measured -- an earlier version of this test asserted the recipes
     never touched badge colour at all, which was true only because the
     variations were too timid to be worth having. */
  await gotoDoc(page, 'badges');
  const colours = ['gray', 'blue', 'green', 'red', 'amber', 'indigo', 'violet'];

  for (const theme of ['light', 'dark', 'high-contrast']) {
    for (const recipe of ['flat', 'raised', 'bevel', 'tinted']) {
      for (const colour of colours) {
        const sample = await page.evaluate(([t, r, c]) => {
          window.WebziconTheme.set(t);
          window.WebziconTheme.setRecipe(r);
          const wrap = document.createElement('div');
          wrap.style.background = 'var(--surface)';
          const el = document.createElement('span');
          el.className = `badge badge-${c}`;
          el.textContent = 'Status';
          wrap.appendChild(el);
          document.body.appendChild(wrap);
          const bs = getComputedStyle(el);
          const out = { text: bs.color, bg: bs.backgroundColor, behind: getComputedStyle(wrap).backgroundColor };
          wrap.remove();
          return out;
        }, [theme, recipe, colour]);

        const parse = (css) => {
          const n = css.match(/[\d.]+/g).map(Number);
          return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
        };
        /* A transparent fill means the text is really sitting on whatever is
           behind it, so that is what the ratio has to be measured against. */
        const behind = parse(sample.behind);
        const fill = parse(sample.bg);
        const effective = fill[3] === 0
          ? behind
          : [0, 1, 2].map((i) => fill[i] * fill[3] + behind[i] * (1 - fill[3]));

        const lum = (rgb) => {
          const ch = rgb.slice(0, 3).map((v) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
        };
        const la = lum(parse(sample.text));
        const lb = lum(effective);
        const ratio = (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
        const target = theme === 'high-contrast' ? 7 : 4.5;

        expect(ratio, `badge-${colour} under "${recipe}" in ${theme}: ${ratio.toFixed(2)}:1`)
          .toBeGreaterThanOrEqual(target);
      }
    }
  }

  await page.evaluate(() => {
    window.WebziconTheme.set('light');
    window.WebziconTheme.setRecipe('flat');
  });
});

test('adding a border to a badge does not move it', async ({ page }) => {
  /* The border is drawn transparent by default with the padding compensated,
     so an outlined badge is exactly the size of a filled one. Without that, a
     column mixing the two would sit unevenly. */
  await gotoDoc(page, 'badges');
  const box = (cls) => page.evaluate((c) => {
    const wrap = document.createElement('div');
    const el = document.createElement('span');
    el.className = c;
    el.textContent = 'Approved';
    wrap.appendChild(el);
    document.body.appendChild(wrap);
    const r = el.getBoundingClientRect();
    const out = { h: Math.round(r.height * 100) / 100, w: Math.round(r.width * 100) / 100 };
    wrap.remove();
    return out;
  }, cls);

  const filled = await box('badge badge-blue');
  const outlined = await box('badge badge-blue badge-outline');
  expect(outlined, 'an outlined badge must be the same size as a filled one').toEqual(filled);
  /* and the box is what it was before the border was introduced */
  expect(filled.h).toBe(22);
});


/* ----------  Input and card recipe knobs  ---------- */

test('input and card defaults are unchanged by their knob layer', async ({ page }) => {
  await gotoDoc(page, 'inputs');
  const probe = await page.evaluate(() => {
    const out = {};
    const mk = (tag, cls) => {
      const w = document.createElement('div');
      const el = document.createElement(tag);
      el.className = cls;
      w.appendChild(el);
      document.body.appendChild(w);
      const s = getComputedStyle(el);
      const r = { bg: s.backgroundColor, border: s.borderColor, width: s.borderWidth,
        bottom: s.borderBottomWidth, radius: s.borderRadius, shadow: s.boxShadow };
      w.remove();
      return r;
    };
    out.input = mk('input', 'form-input');
    out.card = mk('div', 'card');
    return out;
  });
  expect(probe.input.width).toBe('1px');
  expect(probe.input.bottom, 'the underline defaults to the border width').toBe('1px');
  /* since 11/30/2026 a light field is set into its card by a faint inner
     shadow (--surface-field-inset); dark and high contrast have none */
  expect(probe.input.shadow).toMatch(/inset/);
  const dark = await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    const el = document.createElement('input');
    el.className = 'form-input';
    document.body.appendChild(el);
    const shadow = getComputedStyle(el).boxShadow;
    el.remove();
    return shadow;
  });
  expect(dark).toMatch(/none|rgba\(0, 0, 0, 0\)/);
  expect(probe.card.width).toBe('1px');
  expect(probe.card.shadow, 'a card ships with a shadow').not.toBe('none');
});

test('the filled-and-underlined field is reachable, and legible', async ({ page }) => {
  /* The treatment that motivated splitting --input-underline-width out of
     --input-border-width: keep the bottom edge, drop the other three. */
  await gotoDoc(page, 'inputs');
  const field = await page.evaluate(() => {
    const w = document.createElement('div');
    w.style.setProperty('--input-border-width', '0');
    w.style.setProperty('--input-underline-width', '2px');
    w.style.setProperty('--input-bg', 'var(--surface-muted)');
    const el = document.createElement('input');
    el.className = 'form-input';
    w.appendChild(el);
    document.body.appendChild(w);
    const s = getComputedStyle(el);
    const r = { width: s.borderWidth, bg: s.backgroundColor, text: s.color };
    w.remove();
    return r;
  });
  expect(field.width, 'only the bottom edge should be drawn').toBe('0px 0px 2px');

  const parse = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const lum = (rgb) => {
    const ch = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const la = lum(parse(field.text));
  const lb = lum(parse(field.bg));
  const ratio = (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  expect(ratio, `a filled field's value is ${ratio.toFixed(2)}:1 against its fill`)
    .toBeGreaterThanOrEqual(4.5);
});

test('no recipe leaves a focused field without a visible focus state', async ({ page }) => {
  /* The one thing a restyled form must not lose. A field with no visible
     focus state fails WCAG 2.4.7 and is unusable by keyboard, and it is the
     easiest thing to remove by accident when replacing the ring. */
  await gotoDoc(page, 'inputs');

  for (const theme of ['light', 'dark', 'high-contrast']) {
    for (const recipe of ['flat', 'raised', 'bevel', 'tinted']) {
      const state = await page.evaluate(([t, r]) => {
        window.WebziconTheme.set(t);
        window.WebziconTheme.setRecipe(r);
        const wrap = document.createElement('div');
        const el = document.createElement('input');
        el.className = 'form-input';
        wrap.appendChild(el);
        document.body.appendChild(wrap);
        const cs = getComputedStyle(el);
        const resting = { outline: cs.outlineStyle, border: cs.borderColor };
        el.focus();
        const focused = { outline: cs.outlineStyle, width: parseFloat(cs.outlineWidth), border: cs.borderColor };
        wrap.remove();
        return { resting, focused };
      }, [theme, recipe]);

      const changed = state.resting.outline !== state.focused.outline
        || state.resting.border !== state.focused.border;
      expect(changed, `"${recipe}" in ${theme} leaves focus indistinguishable from rest`).toBe(true);
      /* an outline, not a box-shadow: forced-colors mode removes shadows */
      expect(state.focused.outline, `"${recipe}" in ${theme} has no focus outline`).toBe('solid');
      expect(state.focused.width, `"${recipe}" in ${theme} focus outline is too thin`).toBeGreaterThanOrEqual(2);
    }
  }

  await page.evaluate(() => {
    window.WebziconTheme.set('light');
    window.WebziconTheme.setRecipe('flat');
  });
});


/* Corner classes are shared across components rather than written per
   component, and their values are absolute rather than derived from
   --radius-*. Both halves are load bearing, and these are the tests that say
   so.

   The card-only classes this replaces were var(--radius-sm) and
   calc(var(--radius-xl) * 1.75) -- written in terms of the very tokens the
   style axis redefines. Under data-style="square" all four card corner
   options therefore computed to 0px, and a card asking for generous rounding
   rendered exactly like one asking for none. An override the ambient setting
   can close is not an override. */
const CORNERS = { 'corner-square': '0px', 'corner-sharp': '3px', 'corner-soft': '16px', 'corner-full': '9999px' };

/* tag + classes rather than markup, so each probe is one element with nothing
   inside it to influence the value being read */
const CORNER_HOSTS = {
  btn: ['button', 'btn btn-primary'],
  card: ['div', 'card'],
  'stat-card': ['div', 'stat-card'],
  badge: ['span', 'badge badge-blue'],
  alert: ['div', 'alert alert-info'],
  'form-input': ['input', 'form-input'],
  'form-select': ['select', 'form-select'],
  'form-textarea': ['textarea', 'form-textarea'],
};

test('a corner class beats every component default, under every style', async ({ page }) => {
  await gotoDoc(page, 'cards');

  const measured = await page.evaluate(([hosts, styles, classes]) => {
    const out = {};
    const box = document.createElement('div');
    document.body.appendChild(box);
    for (const style of styles) {
      if (style === 'default') document.documentElement.removeAttribute('data-style');
      else document.documentElement.setAttribute('data-style', style);
      out[style] = {};
      for (const [name, [tag, base]] of Object.entries(hosts)) {
        out[style][name] = {};
        for (const cls of ['', ...classes]) {
          const el = document.createElement(tag);
          el.className = cls ? `${base} ${cls}` : base;
          box.appendChild(el);
          out[style][name][cls || 'none'] = getComputedStyle(el).borderRadius;
          el.remove();
        }
      }
    }
    document.documentElement.removeAttribute('data-style');
    box.remove();
    return out;
  }, [CORNER_HOSTS, ['default', 'sharp', 'soft', 'square'], Object.keys(CORNERS)]);

  for (const [style, comps] of Object.entries(measured)) {
    for (const [name, vals] of Object.entries(comps)) {
      for (const [cls, want] of Object.entries(CORNERS)) {
        expect(vals[cls], `${name}.${cls} under data-style="${style}"`).toBe(want);
      }
      /* three options have to give three answers -- a family whose members all
         land on the same value is the bug this replaced, not a corner scale */
      const distinct = new Set([vals['corner-square'], vals['corner-sharp'], vals['corner-soft']]);
      expect(distinct.size, `${name} corner options collapse under data-style="${style}"`).toBe(3);
    }
  }
});

test('a corner class does not leak into the components inside it', async ({ page }) => {
  /* Applied to the element, not inherited. A rounded card must not round the
     buttons inside it -- that is what data-style on a container is for, and
     conflating the two would make the class unusable on anything with
     children. */
  await gotoDoc(page, 'cards');
  const inner = await page.evaluate(() => {
    const card = document.createElement('div');
    card.className = 'card corner-full';
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    card.appendChild(btn);
    document.body.appendChild(card);
    const r = getComputedStyle(btn).borderRadius;
    card.remove();
    return r;
  });
  expect(inner).not.toBe('9999px');
});

test('a corner class reaches a flip card, whose corners are drawn on its faces', async ({ page }) => {
  /* The class goes on .flip-card but the radius lives on .flip-card-face, so
     without an explicit rule the class would apply cleanly and change nothing
     -- the same silent failure the card-only classes had. */
  await gotoDoc(page, 'cards');
  const card = page.locator('.flip-card').first();
  await card.evaluate((el) => el.classList.add('corner-square'));
  const face = await card.locator('.flip-card-face').first()
    .evaluate((el) => getComputedStyle(el).borderRadius);
  await card.evaluate((el) => el.classList.remove('corner-square'));
  expect(face).toBe('0px');
});

test('corner classes stay out of the generated size scale', async ({ page }) => {
  /* Named for shape rather than -sm/-lg on purpose: those suffixes mean a
     smaller or larger component everywhere else, and the size scale is
     generated from them. A corner class must never appear in that table. */
  await gotoDoc(page, 'cards');
  const { sizeModifiers } = await import('../build/sizes.mjs');
  const mods = sizeModifiers(readFileSync(new URL('../src/components.css', import.meta.url), 'utf8'));
  expect(mods.has('card'), 'cards must not acquire a size scale by accident').toBe(false);
  expect(mods.has('corner')).toBe(false);
});


test('flip cards in one row match heights without --flip-height', async ({ page }) => {
  /* The card is a grid, so its inner wrapper stretches to the row's height
     and the faces fill it: a row of cards matches on its own. */
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoDoc(page, 'cards');
  const heights = await page.locator('#flip-basic .flip-card').evaluateAll((cards) => {
    const grid = cards[0].parentElement;
    grid.style.setProperty('--flip-height', '0px');
    cards[1].querySelector('.flip-card-back').append(Object.assign(document.createElement('p'),
      { textContent: 'A much longer back face, with a second paragraph that makes it taller than its neighbor.' }));
    return cards.map((c) => [c, ...c.querySelectorAll('.flip-card-face')]
      .map((el) => Math.round(el.getBoundingClientRect().height)));
  });
  expect(heights[0][0]).toBe(heights[1][0]);
  /* every face fills its card, so the border is drawn at the card's edge */
  for (const [card, ...faces] of heights) faces.forEach((h) => expect(h).toBe(card));
});

test('a shade steps a card away from the surface it sits on, in both themes', async ({ page }) => {
  await gotoDoc(page, 'cards');
  const read = () => page.evaluate(() => {
    /* a color-mix() computes to color(srgb 0-1 ...), a plain color to rgb(0-255 ...) */
    const parse = (c) => { const n = c.match(/[\d.]+/g).slice(0, 3).map(Number); return c.startsWith('color(') ? n.map((v) => v * 255) : n; };
    const rgb = (el) => parse(getComputedStyle(el).backgroundColor);
    const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
      .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const cards = [...document.querySelectorAll('#cards-shades .doc-card-grid-wide > .card')];
    const panel = rgb(cards[0]);
    const sub = (c) => parse(getComputedStyle(c.querySelector('.card-subtitle')).color);
    const nested = document.querySelector('#cards-shades .card-shade > .card');
    const nestedPanel = rgb(nested.parentElement.closest('.card'));
    return {
      steps: cards.map((c) => ratio(rgb(c), panel)),
      text: cards.map((c) => ratio(sub(c), rgb(c))),
      nested: ratio(rgb(nested), nestedPanel),
    };
  });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    const { steps, text, nested } = await read();
    const [, soft, shade, strong, sunken] = steps;
    /* each shade differs from the panel, and the steps grow in order */
    expect(soft, theme).toBeGreaterThan(1.02);
    expect(shade, theme).toBeGreaterThan(soft);
    expect(strong, theme).toBeGreaterThan(shade);
    expect(sunken, theme).toBeGreaterThan(1.02);
    /* a class on a container shades the cards inside it */
    expect(nested, theme).toBeGreaterThan(1.05);
    /* the subtitle keeps AA contrast on every shade */
    text.forEach((r, i) => expect(r, `${theme} shade ${i}`).toBeGreaterThanOrEqual(4.5));
  }
});

test('a shade, a recipe and the card radius reach a flip card', async ({ page }) => {
  await gotoDoc(page, 'cards');
  const face = await page.locator('#flip-basic .flip-card').first().evaluate(async (card) => {
    const before = getComputedStyle(card.querySelector('.flip-card-face')).backgroundColor;
    card.classList.add('card-shade');
    card.style.setProperty('--card-radius', '3px');
    /* the turn button eases its fill, so let that finish first */
    await new Promise((r) => setTimeout(r, 400));
    const f = getComputedStyle(card.querySelector('.flip-card-face'));
    const toggle = getComputedStyle(card.querySelector('.flip-card-toggle')).backgroundColor;
    return { before, after: f.backgroundColor, radius: f.borderRadius, toggle };
  });
  expect(face.after).not.toBe(face.before);
  expect(face.toggle).toBe(face.after);
  expect(face.radius).toBe('3px');
});

test('flip cards shown side by side are the same height', async ({ page }) => {
  /* A row of cards matches on its own (the test above). Once the grid wraps,
     each card sits alone and takes the height of its own content, so two
     cards with different amounts of text differ in height and the turn
     button sits at a different level on each -- which is what --flip-height
     is for, and every demo on this page sets it.

     The width matters, and this test did not catch the bug until it did.
     A grid row stretches its items to match, so at a desktop width the four
     direction cards share one row and come out equal whatever their content
     -- the assertion passed against a page that was visibly wrong. The
     mismatch only shows once the grid wraps and each card is alone in its own
     row with nothing to stretch against, so the narrow pass is the one that
     does the work here and the wide pass is kept only because a regression
     could land at either width. */
  await gotoDoc(page, 'cards');

  /* Grouped by parent, not by section. Cards are shown side by side when they
     share a container, and a section can hold more than one example -- the
     hover section also carries the click one, and those two demos have no
     reason to match each other. */
  const measure = () => page.evaluate(() => {
    const byParent = new Map();
    for (const card of document.querySelectorAll('.flip-card')) {
      if (!byParent.has(card.parentElement)) byParent.set(card.parentElement, []);
      byParent.get(card.parentElement).push(card);
    }
    return [...byParent].map(([parent, cards]) => {
        return {
          id: parent.closest('.doc-subsection')?.id || 'unknown',
          heights: cards.map((c) => Math.round(c.getBoundingClientRect().height)),
          buttonsInside: cards.every((c) => {
            const b = c.querySelector('.flip-card-toggle');
            return !b || b.getBoundingClientRect().bottom <= c.getBoundingClientRect().bottom + 0.5;
          }),
          facesFit: cards.every((c) => [...c.querySelectorAll('.flip-card-face')]
            .every((f) => f.scrollHeight <= c.getBoundingClientRect().height + 1)),
        };
      });
  });

  for (const width of [1280, 420]) {
    await page.setViewportSize({ width, height: 900 });
    const groups = await measure();
    expect(groups.length).toBeGreaterThan(2);
    for (const g of groups) {
      expect(new Set(g.heights).size,
        `${g.id} has cards of differing heights at ${width}px: ${g.heights}`).toBe(1);
      expect(g.buttonsInside, `${g.id} has a turn button outside its card at ${width}px`).toBe(true);
      expect(g.facesFit, `${g.id} has a face taller than its card at ${width}px`).toBe(true);
    }
  }
});

test('a click-to-flip card turns on a click but leaves links and selections alone', async ({ page }) => {
  await gotoDoc(page, 'cards');
  const card = page.locator('.flip-card[data-flip="click"]').first();
  await expect(card).toHaveCount(1);

  /* clicking the face turns it, and clicking again turns it back */
  await card.locator('.flip-card-front').click();
  await expect(card).toHaveClass(/is-flipped/);
  await card.locator('.flip-card-back').click();
  await expect(card).not.toHaveClass(/is-flipped/);

  /* the turn button must not fire twice -- its own click bubbles to the card,
     so without a guard the card would turn and turn straight back */
  await card.locator('.flip-card-toggle').click();
  await expect(card).toHaveClass(/is-flipped/);

  /* a link on a face still follows rather than turning the card. The demo
     link is a real docs route (?page=cards#flip-api), which the docs router
     follows by re-rendering the page, so the card's class cannot be read
     after the click: on a slow run the fresh, unturned card is what the
     locator finds. The contract is observed through the flip event instead,
     which the card fires synchronously when it turns. The listener sits on
     the original element, so the re-rendered page's cards (which each fire
     the event once as they initialise) are not counted. */
  const linked = page.locator('.flip-card[data-flip="click"]').nth(1);
  const link = linked.locator('.flip-card-back a').first();
  await expect(link).toHaveCount(1);
  await linked.locator('.flip-card-toggle').click();
  await expect(linked).toHaveClass(/is-flipped/);
  await linked.evaluate((card) => {
    window.__wzFlips = 0;
    card.addEventListener('webzicon:flip-change', () => { window.__wzFlips += 1; });
  });
  await link.click();
  await expect(page, 'the link inside the card did not follow').toHaveURL(/#flip-api$/);
  expect(await page.evaluate(() => window.__wzFlips), 'clicking a link inside the card also turned it').toBe(0);
});


/* ----------  Section 508 findings  ---------- */

test('field and control borders meet 3:1 non-text contrast (WCAG 1.4.11)', async ({ page }) => {
  await gotoDoc(page, 'inputs');
  for (const theme of ['light', 'dark', 'high-contrast']) {
    const ratios = await page.evaluate((t) => {
      window.WebziconTheme.set(t);
      const lum = (c) => {
        const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => {
          const s = v / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const contrast = (a, b) => {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
      };
      const wrap = document.createElement('div');
      for (const [tag, cls] of [['input', 'form-input'], ['select', 'form-select'],
        ['textarea', 'form-textarea'], ['button', 'dropdown-trigger'],
        ['div', 'tag-input'], ['input', 'pin-box']]) {
        const el = document.createElement(tag);
        el.className = cls;
        wrap.appendChild(el);
      }
      document.body.appendChild(wrap);
      const pageBg = getComputedStyle(document.body).backgroundColor;
      const out = {};
      for (const el of wrap.children) {
        const c = getComputedStyle(el);
        out[el.className] = Math.min(contrast(c.borderTopColor, c.backgroundColor), contrast(c.borderTopColor, pageBg));
      }
      wrap.remove();
      return out;
    }, theme);
    for (const [cls, ratio] of Object.entries(ratios)) {
      expect(ratio, `${cls} border in ${theme} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
    }
  }
  await page.evaluate(() => window.WebziconTheme.set('light'));
});

test('field focus stays visible in Windows High Contrast (forced-colors)', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await gotoDoc(page, 'inputs');
  const focus = await page.evaluate(() => {
    const out = {};
    const wrap = document.createElement('div');
    for (const [tag, cls] of [['input', 'form-input'], ['textarea', 'form-textarea'], ['input', 'pin-box']]) {
      const el = document.createElement(tag);
      el.className = cls;
      wrap.appendChild(el);
    }
    document.body.appendChild(wrap);
    for (const el of wrap.children) {
      el.focus();
      const c = getComputedStyle(el);
      out[el.className] = { style: c.outlineStyle, width: parseFloat(c.outlineWidth) };
    }
    wrap.remove();
    return out;
  });
  for (const [cls, f] of Object.entries(focus)) {
    expect(f.style, `${cls} has no outline under forced colors`).toBe('solid');
    expect(f.width).toBeGreaterThanOrEqual(2);
  }
});

test('docs — theme switch: System, Light, Dark radio group', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoDoc(page, 'themes');
  await page.evaluate(() => window.WebziconTheme.set('system'));
  const sw = page.locator('#th-switch [data-theme-switch]').first();
  await expect(sw).toHaveAttribute('role', 'radiogroup');
  const system = sw.getByRole('radio', { name: 'System' });
  const dark = sw.getByRole('radio', { name: 'Dark' });
  const light = sw.getByRole('radio', { name: 'Light' });
  /* System is the default and is visibly marked */
  await expect(system).toBeChecked();
  /* picking Dark applies and persists it */
  await dark.check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('webzicon-ui-theme'))).toBe('dark');
  /* the keyboard model is the native radio group's: arrows move and select */
  await dark.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(light).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  /* System forgets the choice and follows the OS live */
  await system.check();
  expect(await page.evaluate(() => localStorage.getItem('webzicon-ui-theme'))).toBeNull();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(system).toBeChecked();
  /* changes made elsewhere reach the switch */
  await page.evaluate(() => window.WebziconTheme.set('light'));
  await expect(light).toBeChecked();
  /* the selected pill sits under the checked option */
  await expect.poll(() => sw.evaluate((g) => {
    const pill = getComputedStyle(g, '::before');
    const m = new DOMMatrix(pill.transform);
    const checked = g.querySelector('input:checked').closest('.theme-switch-option');
    const pillLeft = g.getBoundingClientRect().left + g.clientLeft + parseFloat(pill.left) + m.m41;
    return Math.abs(pillLeft - checked.getBoundingClientRect().left);
  })).toBeLessThanOrEqual(2);
  await page.evaluate(() => window.WebziconTheme.set('system'));
});

test('docs — theme cycle: one button steps through the themes and wraps', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoDoc(page, 'themes');
  await page.evaluate(() => window.WebziconTheme.set('system'));
  const html = page.locator('html');
  const btn = page.locator('#th-cycle [data-theme-cycle]');
  const shown = (b) => b.evaluate((el) => [...el.querySelectorAll('.theme-cycle-state')]
    .filter((st) => st.getAttribute('aria-hidden') === 'false').map((st) => st.dataset.value));

  /* named for its current theme, with the next one in its tooltip */
  await expect(btn).toHaveAttribute('aria-label', 'Theme: System');
  await expect(btn).toHaveAttribute('data-tooltip', 'Next: Light');
  expect(await shown(btn)).toEqual(['system']);
  const width = await btn.evaluate((b) => b.getBoundingClientRect().width);

  /* a press moves on in markup order, applies and remembers the theme */
  await btn.click();
  await expect(btn).toHaveAttribute('aria-label', 'Theme: Light');
  expect(await page.evaluate(() => localStorage.getItem('webzicon-ui-theme'))).toBe('light');
  await btn.press('Enter');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(btn).toHaveAttribute('aria-label', 'Theme: Dark');
  expect(await shown(btn)).toEqual(['dark']);
  /* the change is spoken, since a new name on a focused button often is not */
  await expect(page.locator('.sr-only[role="status"]', { hasText: 'Theme: Dark' })).toHaveCount(1);
  /* the hidden states fade out and take no part in the layout's size */
  await expect.poll(() => btn.evaluate((b) => [...b.querySelectorAll('.theme-cycle-state')]
    .map((st) => getComputedStyle(st).visibility).join(' '))).toBe('hidden hidden visible');
  expect(await btn.evaluate((b) => b.getBoundingClientRect().width)).toBeCloseTo(width, 1);

  /* and it wraps back to System, which forgets the choice */
  await btn.press('Space');
  await expect(btn).toHaveAttribute('aria-label', 'Theme: System');
  expect(await page.evaluate(() => localStorage.getItem('webzicon-ui-theme'))).toBeNull();

  /* the icon-only light and dark toggle shows where a press goes
     (data-theme-cycle-show="next"): the moon while the page is light, named
     for that action, with the current theme in its tooltip; it follows a
     change made anywhere else */
  const icon = page.locator('#th-cycle-icon [data-theme-cycle]');
  await expect(icon).toHaveAttribute('aria-label', 'Theme: switch to Dark');
  await expect(icon).toHaveAttribute('data-tooltip-title', 'Switch to Dark');
  await expect(icon).toHaveAttribute('data-tooltip', 'Now: Light');
  expect(await shown(icon)).toEqual(['dark']);
  await page.evaluate(() => window.WebziconTheme.set('dark'));
  await expect(icon).toHaveAttribute('aria-label', 'Theme: switch to Light');
  expect(await shown(icon)).toEqual(['light']);
  await expect(btn).toHaveAttribute('aria-label', 'Theme: Dark');
  await icon.click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(icon).toHaveAttribute('aria-label', 'Theme: switch to Dark');
  await expect(page.locator('.sr-only[role="status"]', { hasText: 'Theme: Light' })).toHaveCount(1);
  await page.evaluate(() => window.WebziconTheme.set('system'));
});

test('motion tokens are zeroed under reduced motion, and data-motion overrides', async ({ page }) => {
  await gotoDoc(page, 'themes');
  const read = () => page.evaluate(() => {
    const c = getComputedStyle(document.documentElement);
    return ['--duration-fast', '--duration-base', '--duration-slow', '--duration-page']
      .map((p) => c.getPropertyValue(p).trim());
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await read()).toEqual(['150ms', '200ms', '300ms', '400ms']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await read()).toEqual(['0ms', '0ms', '0ms', '0ms']);
  /* Full opts back in even though the OS asks for reduced motion */
  await page.evaluate(() => window.WebziconTheme.setMotion('full'));
  expect(await read()).toEqual(['150ms', '200ms', '300ms', '400ms']);
  /* Reduced applies without the OS setting */
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => window.WebziconTheme.setMotion('reduced'));
  expect(await read()).toEqual(['0ms', '0ms', '0ms', '0ms']);
  await expect(page.locator('#th-motion [data-motion-switch]').getByRole('radio', { name: 'Reduced' })).toBeChecked();
  await page.evaluate(() => window.WebziconTheme.setMotion('system'));
  await expect(page.locator('html')).not.toHaveAttribute('data-motion', /./);
});

test('tabs and segmented groups slide one indicator to the active item', async ({ page }) => {
  await gotoDoc(page, 'button-group');
  const seg = page.locator('#bg-segmented .btn-group[data-segmented]').first();
  await expect(seg).toHaveClass(/has-indicator/);
  await seg.locator('.btn', { hasText: 'Compact' }).click();
  const segFit = await seg.evaluate((g) => {
    const a = g.querySelector('.btn[aria-pressed="true"]');
    return {
      x: parseFloat(g.style.getPropertyValue('--indicator-x')) - a.offsetLeft,
      w: parseFloat(g.style.getPropertyValue('--indicator-w')) - a.offsetWidth,
    };
  });
  expect(segFit).toEqual({ x: 0, w: 0 });

  await gotoDoc(page, 'tabs');
  const nav = page.locator('.doc-example-preview .tab-nav.has-indicator').first();
  await expect(nav).toBeVisible();
  await nav.locator('.tab-btn').nth(1).click();
  const tabFit = await nav.evaluate((n) => {
    const a = n.querySelector('.tab-btn[aria-selected="true"]');
    return parseFloat(n.style.getPropertyValue('--indicator-x')) - a.offsetLeft;
  });
  expect(tabFit).toBe(0);
});

test('layout utilities: the containers differ only in width, and settings cards flow down shared columns', async ({ page }) => {
  for (const width of [375, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await gotoDoc(page, 'layout-utilities');
    const bands = await page.locator('#lu-containers .doc-lu-band').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
    if (width === 375) {
      /* on a phone all three are the same width */
      expect(new Set(bands).size).toBe(1);
    } else {
      const [narrow, contained, fluid] = bands;
      expect(narrow).toBeLessThan(contained);
      expect(contained).toBeLessThan(fluid);
    }
    /* four columns at most, so eight cards always share them and run down each */
    const lefts = await page.locator('#lu-large .auto-columns > .card').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
    const columns = new Set(lefts).size;
    expect(columns).toBeLessThanOrEqual(4);
    if (width === 2560) expect(columns).toBe(4);
    for (let i = 1; i < lefts.length; i++) expect(lefts[i]).toBeGreaterThanOrEqual(lefts[i - 1]);
  }
  /* the demo shows the primitive's own spacing, not the docs prose margin */
  const notes = page.locator('#lu-patterns .stack-sm > p');
  await expect(notes.first()).toHaveCSS('margin-top', '0px');
  await expect(notes.first()).toHaveCSS('margin-bottom', '0px');
});

test('fluid layout utilities have no fixed maximum width', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  await gotoDoc(page, 'layout-utilities');
  const widths = await page.evaluate(() => {
    const host = document.createElement('div');
    host.style.width = '2400px';
    const fluid = document.createElement('div');
    fluid.className = 'container-fluid';
    const grid = document.createElement('div');
    grid.className = 'auto-grid auto-grid-sm';
    for (let i = 0; i < 6; i++) grid.appendChild(document.createElement('div'));
    host.append(fluid, grid);
    document.body.appendChild(host);
    const w = fluid.getBoundingClientRect().width;
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    host.remove();
    return { fluid: w, cols };
  });
  expect(widths.fluid).toBe(2400);
  expect(widths.cols).toBeGreaterThanOrEqual(8);
});

test('every release opens with a one-line summary, and the page lists the earlier ones in a table', async ({ page }) => {
  /* The entries are a full work log; the summary is what somebody deciding
     whether to upgrade reads. The build refuses a release without one, a
     summary over 200 characters, or one naming another app's request number. */
  const { parseChangelog } = await import('../build/changelog.mjs');
  const { releases } = parseChangelog(readFileSync(new URL('../changelog.md', import.meta.url), 'utf8'));
  expect(releases.every((r) => r.summary)).toBe(true);

  await gotoDoc(page, 'changelog');
  await expect(page.locator('#cl-latest .doc-changelog-summary')).toHaveText(releases[0].summary.replace(/`/g, ''));

  const rows = page.locator('#cl-earlier tbody tr');
  await expect(rows).toHaveCount(releases.length - 1);
  if (releases.length > 1) {
    await expect(rows.first().locator('td').first()).toHaveText(releases[1].version);
    await expect(rows.first().locator('td').nth(1)).toHaveText(releases[1].date);
    /* a release shown in full on the page links to its heading */
    await expect(rows.first().locator('a')).toHaveAttribute('href', /^#cl-/);
  }
});

test('the build refuses a release summary that is missing, too long, or names a request number', async () => {
  const { releaseSummaryProblems } = await import('../build/changelog.mjs');
  const ok = { heading: '1.0.0, released 01/01/2027', summary: 'A plain line.' };
  expect(releaseSummaryProblems([{ heading: 'In progress', summary: '' }, ok])).toEqual([]);
  expect(releaseSummaryProblems([{ ...ok, summary: '' }])).toHaveLength(1);
  expect(releaseSummaryProblems([{ ...ok, summary: 'x'.repeat(201) }])).toHaveLength(1);
  for (const id of ['TR-1', 'R2', 'REQ-UI-3']) {
    expect(releaseSummaryProblems([{ ...ok, summary: `Fixes ${id}.` }]), id).toHaveLength(1);
  }
});