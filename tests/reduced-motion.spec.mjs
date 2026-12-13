/*  Motion that script drives, not CSS. The stylesheet's reduced-motion rule
 *  cannot reach a scroll the script starts with behavior: 'smooth', so the
 *  In-Page Nav once scrolled smoothly for readers who asked for no motion.
 *  It now asks motionReduced(), which honors the in-app motion switch
 *  (data-motion on <html>) before the system setting, as the CSS does.
 *  Runs against the standalone In-Page Nav, which carries the same code.
 */
import { test, expect } from '@playwright/test';

test('under reduced motion, following an In-Page Nav link jumps instead of scrolling smoothly', async ({ page }) => {
  await page.goto('/tests/fixtures/standalone-toc.html');
  await page.locator('[data-toc] .toc-link').first().waitFor();
  const top = await page.evaluate(() => {
    document.documentElement.setAttribute('data-motion', 'reduced');
    const links = document.querySelectorAll('[data-toc] .toc-link');
    const last = links[links.length - 1];
    const heading = document.getElementById(last.getAttribute('data-toc-id'));
    last.click();
    /* read in the same task: an instant scroll has already happened */
    window.__wzHeading = heading;
    return heading.getBoundingClientRect().top;
  });
  /* a smooth scroll would still be moving; an instant one is already where it ends */
  await page.waitForTimeout(1000);
  const settled = await page.evaluate(() => window.__wzHeading.getBoundingClientRect().top);
  expect(Math.abs(top - settled)).toBeLessThan(1);
});

test('the system setting applies when the reader has not chosen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/tests/fixtures/standalone-toc.html');
  await page.locator('[data-toc] .toc-link').first().waitFor();
  const top = await page.evaluate(() => {
    const links = document.querySelectorAll('[data-toc] .toc-link');
    const last = links[links.length - 1];
    const heading = document.getElementById(last.getAttribute('data-toc-id'));
    last.click();
    window.__wzHeading = heading;
    return heading.getBoundingClientRect().top;
  });
  /* a smooth scroll would still be moving; an instant one is already where it ends */
  await page.waitForTimeout(1000);
  const settled = await page.evaluate(() => window.__wzHeading.getBoundingClientRect().top);
  expect(Math.abs(top - settled)).toBeLessThan(1);
});
